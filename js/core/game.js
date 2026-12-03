/**
 * CyberBattleBoard — Core Headless Game State Machine & Loop Orchestrator
 * Completely decoupled from DOM/Canvas so rules can be tested & ported freely.
 */

import {
  CARD_CATEGORY,
  GAME_CONFIG,
  PHASE,
  PLAYER,
  opponentOf,
} from './constants.js';
import { createCardInstance } from './cardsData.js';
import { Board } from '../board/board.js';
import { PlayerState } from '../players/player.js';
import {
  evaluateVictoryState,
  growVirusSeeds,
  resolveFlipOnBoard,
  validateFlipPlacement,
} from '../engine/rules.js';
import {
  shouldTriggerShieldIntercept,
  transformFlipWithShield,
  transformTechWithShield,
} from '../systems/shields.js';
import { MarketSystem } from '../systems/markets.js';
import { forgeUpgrade } from '../systems/upgrades.js';
import { resolveTechEffect } from '../systems/actions.js';

export class CyberBattleGame {
  constructor({
    presetId = 'classic',
    mode = 'ai', // 'ai' | 'hotseat'
    humanSide = PLAYER.P2, // Default Teal (P2)
    humanName = 'Commander',
    opponentName = null,
    aiPersonalityId = 'vex9',
    rng = Math.random,
  } = {}) {
    this.rng = rng;
    this.mode = mode;
    this.presetId = presetId;
    this.humanSide = humanSide;
    this.aiPersonalityId = aiPersonalityId;

    this.board = new Board(presetId);
    this.markets = new MarketSystem(rng);

    const p1IsAI = mode === 'ai' && humanSide !== PLAYER.P1;
    const p2IsAI = mode === 'ai' && humanSide !== PLAYER.P2;

    this.players = {
      [PLAYER.P1]: new PlayerState(PLAYER.P1, {
        name: p1IsAI ? opponentName || 'VEX-9' : humanSide === PLAYER.P1 ? humanName : opponentName || 'Player 1',
        isAI: p1IsAI,
        personalityId: p1IsAI ? aiPersonalityId : null,
        rng,
      }),
      [PLAYER.P2]: new PlayerState(PLAYER.P2, {
        name: p2IsAI ? opponentName || 'VEX-9' : humanSide === PLAYER.P2 ? humanName : opponentName || 'Player 2',
        isAI: p2IsAI,
        personalityId: p2IsAI ? aiPersonalityId : null,
        rng,
      }),
    };

    this.players[PLAYER.P1].dealOpeningHand(rng);
    this.players[PLAYER.P2].dealOpeningHand(rng);

    // Human/Host moves first in AI and P2P modes; P1 moves first in hotseat
    this.activePlayerId = mode === 'ai' || mode === 'p2p' ? humanSide : PLAYER.P1;
    this.turnNumber = 0;
    this.phase = PHASE.ACTION;
    this.pendingAction = null;
    this.winner = PLAYER.NONE;
    this.winType = null;
    this.victory = evaluateVictoryState(this.board);
    this.log = [];
  }

  getActivePlayer() {
    return this.players[this.activePlayerId];
  }

  getOpponent(playerId = this.activePlayerId) {
    return this.players[opponentOf(playerId)];
  }

  _addLog(text, tone = 'info', playerId = this.activePlayerId) {
    const entry = {
      id: this.log.length + 1,
      turn: this.turnNumber,
      playerId,
      text,
      tone,
    };
    this.log.push(entry);
    if (this.log.length > 60) this.log.shift();
    return entry;
  }

  /**
   * Starts the current active player's turn (Draw step, Virus growth, Aegis Capacitor, Freeze check).
   * Returns `{ events, autoSkippedTurn, victory }`.
   */
  beginTurn() {
    if (this.phase === PHASE.GAME_OVER) {
      return { events: [], autoSkippedTurn: false, victory: this.victory };
    }

    const events = [];
    this.turnNumber += 1;
    const player = this.getActivePlayer();
    player.turnsTaken += 1;
    player.usedFreeShieldThisTurn = false;
    player.usedFreeTechThisTurn = false;

    // Decrement enemy's reveal-hand timer if active
    if (player.handRevealedTurns > 0) {
      player.handRevealedTurns -= 1;
    }

    // Tick board relay cooldowns on new round
    this.board.tickCooldowns();

    // 1. Living Virus Seed growth
    const grown = growVirusSeeds(this.board, player.id, this.rng);
    if (grown.length > 0) {
      events.push({ type: 'virus_growth', playerId: player.id, tiles: grown });
      this._addLog(`${player.name}'s Virus Seed expanded +${grown.length} tiles.`, 'accent', player.id);
    }

    // 2. Aegis Capacitor permanent upgrade (free Minimize shield every 3 turns)
    if (
      player.hasUpgrade('aegis_capacitor') &&
      player.turnsTaken % GAME_CONFIG.AEGIS_INTERVAL === 0 &&
      player.shields.length < GAME_CONFIG.MAX_SHIELDS
    ) {
      const shield = createCardInstance('minimize');
      player.addShield(shield);
      events.push({ type: 'aegis_proc', playerId: player.id, shield });
      this._addLog(`Aegis Capacitor fabricated a free Minimize Shield for ${player.name}.`, 'shield', player.id);
    }

    // 3. Draw Phase (skipped if jammed)
    if (player.skipDraw) {
      player.skipDraw = false;
      events.push({ type: 'draw_skipped', playerId: player.id });
      this._addLog(`${player.name}'s Draw phase was jammed!`, 'warn', player.id);
    } else if (player.hasUpgrade('rapid_uplink')) {
      const d1 = player.drawOne(this.rng);
      const d2 = player.drawOne(this.rng);
      const drawn = [d1.card, d2.card].filter(Boolean);
      events.push({ type: 'draw', playerId: player.id, cards: drawn, rapidUplink: true });
      if (drawn.length >= 2 || player.hand.length > 1) {
        this.phase = PHASE.RAPID_UPLINK_DISCARD;
      } else {
        this.phase = PHASE.ACTION;
      }
    } else {
      const d = player.drawOne(this.rng);
      events.push({
        type: 'draw',
        playerId: player.id,
        cards: d.card ? [d.card] : [],
        reshuffled: d.reshuffled,
      });
      this.phase = PHASE.ACTION;
    }

    // Re-evaluate victory in case virus growth completed conditions
    this.victory = evaluateVictoryState(this.board);
    if (this.victory.winner !== PLAYER.NONE) {
      this._finishMatch(this.victory.winner, this.victory.winType, events);
      return { events, autoSkippedTurn: false, victory: this.victory };
    }

    // 4. System Freeze check (skip action phase)
    if (player.skipAction) {
      player.skipAction = false;
      player.freezeImmune = true;
      // If Rapid Uplink drew 2, auto-trim last drawn card before skipping turn
      if (this.phase === PHASE.RAPID_UPLINK_DISCARD && player.hand.length > 0) {
        player.removeFromHand(player.hand[player.hand.length - 1].uid);
      }
      events.push({ type: 'action_skipped', playerId: player.id });
      this._addLog(`${player.name} is frozen by System Freeze — action skipped!`, 'warn', player.id);
      this._advanceTurn(events);
      return { events, autoSkippedTurn: true, victory: this.victory };
    } else {
      // Clear freeze immunity after 1 normal turn
      player.freezeImmune = false;
    }

    return { events, autoSkippedTurn: false, victory: this.victory };
  }

  /**
   * Completes Rapid Uplink's "discard 1" step.
   */
  resolveRapidUplinkDiscard(cardUid) {
    if (this.phase !== PHASE.RAPID_UPLINK_DISCARD) {
      return { ok: false, error: 'Not awaiting Rapid Uplink discard.' };
    }
    const player = this.getActivePlayer();
    const removed = player.removeFromHand(cardUid);
    if (!removed) return { ok: false, error: 'Card not found in hand.' };

    this.phase = PHASE.ACTION;
    const events = [{ type: 'rapid_uplink_discard', playerId: player.id, card: removed }];
    this._addLog(`${player.name} cycled ${removed.name} via Rapid Uplink.`, 'info', player.id);
    return { ok: true, events, victory: this.victory };
  }

  /**
   * Plays a Flip Card onto `(row, col)` with `rotation`.
   * May pause in `PHASE.SHIELD_REACTION` if opponent holds a Shield and threat criteria are met.
   */
  playFlipCard(cardUid, row, col, rotation = 0) {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot play a card right now.' };
    }
    const attacker = this.getActivePlayer();
    const defender = this.getOpponent();
    const card = attacker.findHandCard(cardUid);
    if (!card || card.category !== CARD_CATEGORY.FLIP) {
      return { ok: false, error: 'Invalid flip card.' };
    }

    const check = validateFlipPlacement(this.board, attacker, card, row, col, rotation);
    if (!check.valid) {
      return { ok: false, error: check.reason || 'Invalid placement.' };
    }

    // Commit card from hand to discard
    attacker.removeFromHand(cardUid);

    const pending = {
      type: 'flip',
      attackerId: attacker.id,
      defenderId: defender.id,
      card,
      row,
      col,
      rotation,
      cells: check.cells,
    };

    if (shouldTriggerShieldIntercept(this.board, defender, pending)) {
      this.pendingAction = pending;
      this.phase = PHASE.SHIELD_REACTION;
      return {
        ok: true,
        pendingShield: pending,
        events: [{ type: 'shield_window_open', pending }],
        victory: this.victory,
      };
    }

    const events = [];
    this._executePendingFlip(pending, null, events);
    return { ok: true, pendingShield: null, events, victory: this.victory };
  }

  /**
   * Plays a Tech Card targeting the opponent.
   */
  playTechCard(cardUid) {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot play a card right now.' };
    }
    const caster = this.getActivePlayer();
    const target = this.getOpponent();
    const card = caster.findHandCard(cardUid);
    if (!card || card.category !== CARD_CATEGORY.TECH) {
      return { ok: false, error: 'Invalid tech card.' };
    }

    caster.removeFromHand(cardUid);

    const pending = {
      type: 'tech',
      attackerId: caster.id,
      defenderId: target.id,
      card,
    };

    if (shouldTriggerShieldIntercept(this.board, target, pending)) {
      this.pendingAction = pending;
      this.phase = PHASE.SHIELD_REACTION;
      return {
        ok: true,
        pendingShield: pending,
        events: [{ type: 'shield_window_open', pending }],
        victory: this.victory,
      };
    }

    const events = [];
    this._executePendingTech(pending, null, events);
    return { ok: true, pendingShield: null, events, victory: this.victory };
  }

  /**
   * Resolves the active Shield Intercept window (`shieldUid` or `null` to let it hit).
   */
  resolveShieldReaction(shieldUid = null) {
    if (this.phase !== PHASE.SHIELD_REACTION || !this.pendingAction) {
      return { ok: false, error: 'No pending attack to react to.' };
    }
    const pending = this.pendingAction;
    const defender = this.players[pending.defenderId];
    let shieldCard = null;

    if (shieldUid) {
      shieldCard = defender.removeShield(shieldUid);
      if (!shieldCard) {
        return { ok: false, error: 'Selected shield not found in reserve.' };
      }
    }

    this.pendingAction = null;
    const events = [];

    if (pending.type === 'flip') {
      this._executePendingFlip(pending, shieldCard, events);
    } else {
      this._executePendingTech(pending, shieldCard, events);
    }

    return { ok: true, events, victory: this.victory };
  }

  _executePendingFlip(pending, shieldCard, events) {
    const attacker = this.players[pending.attackerId];
    const defender = this.players[pending.defenderId];

    const transformed = transformFlipWithShield(this.board, pending, shieldCard, defender.id);
    if (shieldCard) {
      events.push({
        type: 'shield_triggered',
        defenderId: defender.id,
        attackerId: attacker.id,
        shield: shieldCard,
        card: pending.card,
        anchorRow: pending.row,
        anchorCol: pending.col,
        newAnchorRow: transformed.anchorRow,
        newAnchorCol: transformed.anchorCol,
        summary: transformed.summary,
      });
      this._addLog(transformed.summary, 'shield', defender.id);
    }

    if (!transformed.cancelled) {
      const result = resolveFlipOnBoard(this.board, attacker, pending.card, transformed.cells, {
        effectiveOwnerId: transformed.effectiveOwnerId,
        skipUpgrades: transformed.shieldKey === 'reflect',
        rng: this.rng,
      });

      // Drone / cantrip draw on play (only if not cancelled or reflected)
      let bonusDraw = null;
      if (pending.card.drawOnPlay && transformed.shieldKey !== 'reflect') {
        const d = attacker.drawOne(this.rng);
        bonusDraw = d.card || null;
      }

      events.push({
        type: 'flip_resolved',
        attackerId: attacker.id,
        effectiveOwnerId: result.effectiveOwnerId,
        card: pending.card,
        row: transformed.anchorRow,
        col: transformed.anchorCol,
        rotation: transformed.rotation,
        shieldKey: transformed.shieldKey,
        bonusDraw,
        ...result,
      });

      const actorName =
        result.effectiveOwnerId === attacker.id ? attacker.name : defender.name;
      const relayNote =
        result.triggeredRelays.length > 0
          ? ` ⚡ RELAY CASCADE (+${result.cascadeTiles.length})!`
          : '';
      const chainNote =
        result.chainTiles.length > 0 ? ` • Viral +${result.chainTiles.length}` : '';
      this._addLog(
        `${actorName} resolved ${pending.card.name} at R${transformed.anchorRow + 1}:C${transformed.anchorCol + 1} (${result.totalFlipped} tiles)${chainNote}${relayNote}`,
        pending.card.tier === 'elite' ? 'elite' : 'accent',
        result.effectiveOwnerId
      );
    }

    this._postActionChecks(events);
  }

  _executePendingTech(pending, shieldCard, events) {
    const attacker = this.players[pending.attackerId];
    const defender = this.players[pending.defenderId];

    const transformed = transformTechWithShield(pending.card, shieldCard);
    if (shieldCard) {
      events.push({
        type: 'shield_triggered',
        defenderId: defender.id,
        attackerId: attacker.id,
        shield: shieldCard,
        card: pending.card,
        summary: transformed.summary,
      });
      this._addLog(transformed.summary, 'shield', defender.id);
    }

    const isFreeAction = Boolean(pending.card.freeAction && !attacker.usedFreeTechThisTurn);
    if (isFreeAction) {
      attacker.usedFreeTechThisTurn = true;
    }

    if (!transformed.cancelled) {
      const actualCaster = transformed.reflected ? defender : attacker;
      const actualTarget = transformed.reflected ? attacker : defender;
      const result = resolveTechEffect(pending.card, actualCaster, actualTarget, {
        minimized: transformed.minimized,
        rng: this.rng,
      });

      events.push({
        type: 'tech_resolved',
        card: pending.card,
        reflected: transformed.reflected,
        minimized: transformed.minimized,
        freeAction: isFreeAction,
        ...result,
      });
      this._addLog(
        `${result.summary}${isFreeAction ? ' ⚡ (Bonus Action — Keep Playing!)' : ''}`,
        'tech',
        actualCaster.id
      );
    }

    if (isFreeAction) {
      // Quick-Cast Tech does NOT end turn — return cleanly to ACTION phase
      this.victory = evaluateVictoryState(this.board);
      if (this.victory.winner !== PLAYER.NONE) {
        this._finishMatch(this.victory.winner, this.victory.winType, events);
      } else {
        this.phase = PHASE.ACTION;
      }
      return;
    }

    this._postActionChecks(events);
  }

  /**
   * Trades cards at the Trading Post for an Elite Blueprint.
   */
  buyTradingPost(offerUid, sacrificeUids) {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot trade right now.' };
    }
    const player = this.getActivePlayer();
    const res = this.markets.purchaseFromTradingPost(this.board, player, offerUid, sacrificeUids);
    if (!res.ok) return res;

    const events = [
      {
        type: 'trading_post_buy',
        playerId: player.id,
        acquired: res.acquired,
        sacrificed: res.sacrificed,
        cost: res.cost,
      },
    ];
    this._addLog(
      `${player.name} traded ${res.cost} card(s) for ${res.acquired.name} at the Trading Post!`,
      'elite',
      player.id
    );
    this._postActionChecks(events);
    return { ok: true, events, victory: this.victory, acquired: res.acquired };
  }

  /**
   * Purchases a Shield card from the Shield Market.
   * Free action once per turn if player has Shield Accelerator!
   */
  buyShield(shieldUid, sacrificeUids) {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot buy shields right now.' };
    }
    const player = this.getActivePlayer();
    const res = this.markets.purchaseShield(player, shieldUid, sacrificeUids);
    if (!res.ok) return res;

    const events = [
      {
        type: 'shield_market_buy',
        playerId: player.id,
        acquired: res.acquired,
        sacrificed: res.sacrificed,
        freeAction: !res.consumesAction,
      },
    ];
    this._addLog(
      `${player.name} acquired a ${res.acquired.name} Shield${
        res.consumesAction ? '' : ' (FREE via Shield Accelerator!)'
      }.`,
      'shield',
      player.id
    );

    if (res.consumesAction) {
      this._postActionChecks(events);
    }
    return {
      ok: true,
      events,
      victory: this.victory,
      acquired: res.acquired,
      consumesAction: res.consumesAction,
    };
  }

  /**
   * Forges a permanent Upgrade using a Pistol + full hand discard.
   */
  purchaseUpgrade(upgradeKey) {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot forge upgrades right now.' };
    }
    const player = this.getActivePlayer();
    const res = forgeUpgrade(this.board, player, upgradeKey, this.rng);
    if (!res.ok) return res;

    const events = [
      {
        type: 'upgrade_forged',
        playerId: player.id,
        upgrade: res.upgrade,
        discardedCount: res.discarded.length,
        rebootCard: res.rebootCard,
      },
    ];
    this._addLog(
      `${player.name} forged permanent module: ${res.upgrade.name}!`,
      'upgrade',
      player.id
    );
    this._postActionChecks(events);
    return { ok: true, events, victory: this.victory, upgrade: res.upgrade };
  }

  /**
   * Overclock / Pass action: draws 1 card and passes turn cleanly.
   */
  passAndRecharge() {
    if (this.phase !== PHASE.ACTION) {
      return { ok: false, error: 'Cannot recharge right now.' };
    }
    const player = this.getActivePlayer();
    const d = player.drawOne(this.rng);
    const events = [
      {
        type: 'recharge_pass',
        playerId: player.id,
        card: d.card || null,
      },
    ];
    this._addLog(`${player.name} ran Signal Overclock (+1 card).`, 'info', player.id);
    this._postActionChecks(events);
    return { ok: true, events, victory: this.victory };
  }

  _postActionChecks(events) {
    this.victory = evaluateVictoryState(this.board);
    if (this.victory.winner !== PLAYER.NONE) {
      this._finishMatch(this.victory.winner, this.victory.winType, events);
      return;
    }
    this._advanceTurn(events);
  }

  _advanceTurn(events) {
    this.activePlayerId = opponentOf(this.activePlayerId);
    this.phase = PHASE.ACTION;
    events.push({ type: 'turn_changed', activePlayerId: this.activePlayerId });
  }

  _finishMatch(winnerId, winType, events) {
    this.winner = winnerId;
    this.winType = winType;
    this.phase = PHASE.GAME_OVER;
    events.push({ type: 'game_over', winnerId, winType });
    const winName = this.players[winnerId].name;
    const reason = winType === 'BACKLINE_BREACH' ? 'Home Sector + Backline Breach' : 'Home Sector + Midline Supremacy';
    this._addLog(`VICTORY: ${winName} achieved ${reason}!`, 'victory', winnerId);
  }

  /**
   * Exports a JSON-serializable authoritative snapshot for P2P WebRTC state sync.
   */
  exportSnapshot() {
    return {
      presetId: this.presetId,
      mode: this.mode,
      activePlayerId: this.activePlayerId,
      turnNumber: this.turnNumber,
      phase: this.phase,
      pendingAction: this.pendingAction,
      winner: this.winner,
      winType: this.winType,
      log: this.log,
      board: this.board.serialize(),
      markets: this.markets.serialize(),
      players: {
        [PLAYER.P1]: this.players[PLAYER.P1].serialize(),
        [PLAYER.P2]: this.players[PLAYER.P2].serialize(),
      },
    };
  }

  /**
   * Hydrates local CyberBattleGame instance from an authoritative Host snapshot.
   */
  importSnapshot(snap) {
    if (!snap) return;
    if (snap.presetId !== this.presetId) {
      this.presetId = snap.presetId;
      this.board = new Board(snap.presetId);
    }
    this.board.hydrate(snap.board);
    this.markets.hydrate(snap.markets);
    this.players[PLAYER.P1].hydrate(snap.players[PLAYER.P1]);
    this.players[PLAYER.P2].hydrate(snap.players[PLAYER.P2]);
    this.activePlayerId = snap.activePlayerId;
    this.turnNumber = snap.turnNumber;
    this.phase = snap.phase;
    this.pendingAction = snap.pendingAction || null;
    this.winner = snap.winner || PLAYER.NONE;
    this.winType = snap.winType || null;
    this.log = snap.log || [];
    this.victory = evaluateVictoryState(this.board);
  }
}
