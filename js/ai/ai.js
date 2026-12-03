/**
 * CyberBattleBoard — Tactical AI Decision Engine
 * Evaluates territory heatmaps, Relay Nodes, Trading Posts, Midline Rows,
 * Backline Breaches, Shield reactions, and Upgrade timing based on Commander personality.
 */

import { CARD_CATEGORY, GAME_CONFIG, LANDMARK, PLACEMENT, PLAYER, opponentOf } from '../core/constants.js';
import { validateFlipPlacement } from '../engine/rules.js';
import { canForgeUpgrade, getAvailableUpgrades } from '../systems/upgrades.js';
import { AI_PERSONALITIES } from './personalities.js';

/**
 * Picks which card to discard during Rapid Uplink (discards lowest-utility card).
 */
export function aiChooseRapidUplinkDiscard(game, player) {
  const scored = player.hand.map((card) => ({
    card,
    value: scoreCardRetentionValue(game, player, card),
  }));
  scored.sort((a, b) => a.value - b.value);
  return scored[0]?.card?.uid || player.hand[0]?.uid;
}

/**
 * Decides whether the AI activates a Shield during a Shield Intercept window.
 * Returns `shieldUid` or `null` (let attack through).
 */
export function aiChooseShieldReaction(game, defender, pendingAction) {
  if (!defender.shields.length) return null;
  const persona = AI_PERSONALITIES[defender.personalityId] || AI_PERSONALITIES.vex9;
  const w = persona.weights;

  let threatScore = 0;

  if (pendingAction.type === 'tech') {
    const techThreat = {
      skip_action: 95,
      steal_card: 75,
      force_discard: 68,
      skip_draw: 60,
      shield_breaker: 55,
      reveal_hand: 25,
    };
    threatScore = techThreat[pendingAction.card.effect] || 45;
  } else if (pendingAction.type === 'flip') {
    const { card, cells } = pendingAction;
    const defHome = defender.id === PLAYER.P1 ? 'p1_home' : 'p2_home';
    const defBack = defender.id === PLAYER.P1 ? 'p1_backline' : 'p2_backline';

    let enemyOwnedHit = 0;
    let homeHits = 0;
    let midHits = 0;
    let backHits = 0;
    let relayHits = 0;

    for (const { r, c } of cells) {
      if (game.board.getOwner(r, c) === defender.id) enemyOwnedHit++;
      const z = game.board.getRowZone(r);
      if (z === defHome) homeHits++;
      if (z === 'midline') midHits++;
      if (z === defBack) backHits++;
      if (game.board.isRelayReady(r, c)) relayHits++;
    }

    threatScore =
      cells.length * 1.4 +
      enemyOwnedHit * 3.2 +
      homeHits * 2.1 +
      midHits * 3.8 +
      backHits * 5.0 +
      relayHits * 22 +
      (card.tier === 'elite' ? 28 : 0);
  }

  // Personality threshold (AEGIS shields eagerly, KRAKEN only blocks huge threats)
  const threshold = 58 - (w.shieldCaution - 0.65) * 40;
  if (threatScore < threshold) return null;

  // Pick optimal shield for this threat
  const byEffect = (eff) => defender.shields.find((s) => s.effect === eff);

  if (threatScore >= 85) {
    // Huge threat (Railgun / Carpet Bomb / System Freeze): Reflect > Cancel > Deflect > Minimize
    return (
      byEffect('reflect')?.uid ||
      byEffect('cancel')?.uid ||
      byEffect('deflect')?.uid ||
      byEffect('minimize')?.uid ||
      null
    );
  }

  if (pendingAction.type === 'flip' && pendingAction.card.pattern === 'railgun') {
    return (
      byEffect('reflect')?.uid ||
      byEffect('deflect')?.uid ||
      byEffect('cancel')?.uid ||
      byEffect('minimize')?.uid ||
      null
    );
  }

  // Moderate threat: save Cancel/Reflect if Minimize or Deflect is available
  return (
    byEffect('minimize')?.uid ||
    byEffect('deflect')?.uid ||
    byEffect('cancel')?.uid ||
    byEffect('reflect')?.uid ||
    null
  );
}

/**
 * Main AI Turn Action Planner.
 * Evaluates:
 * 1. Free Shield Accelerator purchase (if available & beneficial)
 * 2. Best Flip Card + Board Target + Rotation
 * 3. Tech Card disruption
 * 4. Trading Post Elite Blueprint acquisition
 * 5. Permanent Upgrade forging (when holding Pistol + small/medium hand)
 * 6. Standard Shield Market purchase (when vulnerable)
 * 7. Fallback Overclock / Pass
 */
export function aiPlanAction(game, player) {
  const persona = AI_PERSONALITIES[player.personalityId] || AI_PERSONALITIES.vex9;
  const w = persona.weights;
  const board = game.board;
  const enemy = game.getOpponent(player.id);
  const myVic = game.victory.players[player.id];
  const oppVic = game.victory.players[enemy.id];

  // 0. Check Free Shield Accelerator action first!
  if (
    player.hasUpgrade('shield_accelerator') &&
    !player.usedFreeShieldThisTurn &&
    player.shields.length < GAME_CONFIG.MAX_SHIELDS &&
    player.hand.length >= 4
  ) {
    const sac = pickLowestValueCards(game, player, 2);
    const bestShield = pickBestShieldOffer(game.markets.shieldDraftOptions);
    if (sac.length === 2 && bestShield) {
      return {
        type: 'buy_shield',
        shieldUid: bestShield.uid,
        sacrificeUids: sac.map((c) => c.uid),
      };
    }
  }

  const candidates = [];

  // 1. Evaluate all Flip Cards in hand across strategic board anchors
  const flipCards = player.hand.filter((c) => c.category === CARD_CATEGORY.FLIP);
  const anchorPool = collectStrategicAnchors(board, player, enemy, myVic, oppVic);

  for (const card of flipCards) {
    const rotations = card.rotatable ? (card.pattern === 'railgun' || card.pattern === 'cross' || card.pattern === 'line7' ? [0, 1] : [0, 1, 2, 3]) : [0];
    let bestForCard = null;

    const cardAnchors =
      card.placement === PLACEMENT.ENEMY_ONLY
        ? anchorPool.enemyCells
        : card.placement === PLACEMENT.FREE
          ? anchorPool.freeTargets
          : anchorPool.adjacentTargets;

    for (const { r, c } of cardAnchors) {
      for (const rot of rotations) {
        const check = validateFlipPlacement(board, player, card, r, c, rot);
        if (!check.valid || check.cells.length === 0) continue;

        const score = scoreFlipMove(board, player, enemy, card, check.cells, myVic, oppVic, w);
        if (!bestForCard || score > bestForCard.score) {
          bestForCard = {
            type: 'flip',
            cardUid: card.uid,
            row: r,
            col: c,
            rotation: rot,
            score,
          };
        }
      }
    }

    if (bestForCard) {
      // Slightly discourage spending the ONLY Pistol on a low-value 1-tile ping when Upgrade is close
      if (card.isUpgradeKey && player.hand.filter((c) => c.isUpgradeKey).length === 1 && bestForCard.score < 28) {
        bestForCard.score -= 10;
      }
      candidates.push(bestForCard);
    }
  }

  // 2. Evaluate Tech Cards in hand (Quick-Cast freeAction cards combo BEFORE board attack!)
  const techCards = player.hand.filter((c) => c.category === CARD_CATEGORY.TECH);
  for (const card of techCards) {
    let score = 0;
    if (card.effect === 'skip_action') {
      score = enemy.freezeImmune ? 5 : 68 * w.techDesire;
    } else if (card.effect === 'steal_card') {
      score = enemy.hand.length > 0 ? 52 * w.techDesire : 2;
    } else if (card.effect === 'force_discard') {
      score = enemy.hand.length >= 2 ? 48 * w.techDesire : enemy.hand.length === 1 ? 26 : 2;
    } else if (card.effect === 'skip_draw') {
      score = 44 * w.techDesire;
    } else if (card.effect === 'shield_breaker') {
      score = enemy.shields.length > 0 ? 64 * w.techDesire : 16;
    } else if (card.effect === 'reveal_hand') {
      score = enemy.handRevealedTurns > 0 ? 12 : 34 * w.techDesire;
    }
    if (card.freeAction && !player.usedFreeTechThisTurn && score >= 28) {
      score += 55; // Fire free bonus Tech first, then still attack on the board!
    }
    candidates.push({ type: 'tech', cardUid: card.uid, score });
  }

  // 3. Evaluate Trading Post purchase
  const tradeCost = game.markets.getTradingPostCost(board, player);
  if (player.hand.length >= tradeCost + 1) {
    const bestOffer = pickBestTradingOffer(game.markets.tradingPostOffers, w);
    if (bestOffer) {
      const sac = pickLowestValueCards(game, player, tradeCost, { avoidElite: true });
      if (sac.length === tradeCost) {
        const offerBonus = bestOffer.key === 'railgun' ? 68 : bestOffer.key === 'carpet_bomb' || bestOffer.key === 'nova_grid' ? 58 : 50;
        const discountBonus = (3 - tradeCost) * 14;
        candidates.push({
          type: 'trade',
          offerUid: bestOffer.uid,
          sacrificeUids: sac.map((c) => c.uid),
          score: offerBonus + discountBonus,
        });
      }
    }
  }

  // 4. Evaluate Permanent Upgrade Forge (requires controlling Center Forge Core + 3..5 cards)
  const availUpgrades = getAvailableUpgrades(player);
  if (
    availUpgrades.length > 0 &&
    board.controlsForgeCore(player.id) &&
    player.hand.length >= GAME_CONFIG.UPGRADE_MIN_HAND &&
    player.hand.length <= 5
  ) {
    // Don't sacrifice an Elite card to forge
    const hasEliteInHand = player.hand.some((c) => c.tier === 'elite');
    if (!hasEliteInHand) {
      const preferredOrder =
        persona.id === 'aegis0'
          ? ['rapid_uplink', 'shield_accelerator', 'aegis_capacitor', 'trade_optimizer', 'attack_booster', 'neural_overclock']
          : persona.id === 'kraken'
            ? ['attack_booster', 'neural_overclock', 'trade_optimizer', 'rapid_uplink', 'shield_accelerator', 'aegis_capacitor']
            : ['rapid_uplink', 'trade_optimizer', 'attack_booster', 'shield_accelerator', 'neural_overclock', 'aegis_capacitor'];

      const pick = preferredOrder.find((k) => canForgeUpgrade(board, player, k).ok);
      if (pick) {
        const handEfficiency = (6 - player.hand.length) * 9;
        const earlyGameBonus = game.turnNumber < 18 ? 16 : 0;
        candidates.push({
          type: 'upgrade',
          upgradeKey: pick,
          score: (44 + handEfficiency + earlyGameBonus) * w.upgradeDesire,
        });
      }
    }
  }

  // 5. Evaluate Shield Market purchase (when low on shields and opponent threatens)
  if (player.shields.length < 2 && player.hand.length >= 3) {
    const sac = pickLowestValueCards(game, player, 2, { avoidElite: true });
    const bestShield = pickBestShieldOffer(game.markets.shieldDraftOptions);
    if (sac.length === 2 && bestShield) {
      const urgency =
        (player.shields.length === 0 ? 34 : 18) +
        (oppVic.cond1Met ? 22 : 0) +
        (w.shieldCaution - 0.5) * 35;
      candidates.push({
        type: 'buy_shield',
        shieldUid: bestShield.uid,
        sacrificeUids: sac.map((c) => c.uid),
        score: urgency,
      });
    }
  }

  if (candidates.length === 0) {
    return { type: 'pass' };
  }

  // Add slight jitter so AI feels organic and replayable
  for (const cand of candidates) {
    cand.score += (game.rng() - 0.5) * 4.5;
  }
  candidates.sort((a, b) => b.score - a.score);

  if (candidates[0].score < 8) {
    return { type: 'pass' };
  }

  return candidates[0];
}

/**
 * Collects a fast, high-value sample of candidate board anchors (frontier, midline,
 * relays, trading posts, enemy pockets) so 50x50 evaluation takes < 4ms!
 */
function collectStrategicAnchors(board, player, enemy, myVic, oppVic) {
  const n = board.size;
  const reach = player.hasUpgrade('neural_overclock') ? 1 + GAME_CONFIG.OVERCLOCK_REACH : 1;
  const frontierSet = new Map();
  const enemyCells = [];
  const freeSet = new Map();

  const add = (map, r, c) => {
    if (!board.inBounds(r, c)) return;
    const key = r * n + c;
    if (!map.has(key)) map.set(key, { r, c });
  };

  // Sample grid for frontier tiles adjacent to friendly territory + enemy tiles
  const step = n > 30 ? 2 : 1;
  for (let r = 0; r < n; r += step) {
    for (let c = 0; c < n; c += step) {
      const o = board.getOwner(r, c);
      if (o === player.id) {
        add(frontierSet, r, c);
        add(frontierSet, r - reach, c);
        add(frontierSet, r + reach, c);
        add(frontierSet, r, c - reach);
        add(frontierSet, r, c + reach);
        add(frontierSet, r + (player.id === PLAYER.P1 ? 2 : -2), c);
      } else if (o === enemy.id) {
        enemyCells.push({ r, c });
      }
    }
  }

  // Always include Midline rows & key home rows on frontier
  const midA = board.preset.midRows[0];
  const midB = board.preset.midRows[1];
  for (let c = 2; c < n - 1; c += Math.max(2, Math.floor(n / 12))) {
    add(freeSet, midA, c);
    add(freeSet, midB, c);
    add(frontierSet, midA, c);
    add(frontierSet, midB, c);
    // Enemy backline targets
    const enemyBack = player.id === PLAYER.P1 ? n - 1 : 0;
    add(freeSet, enemyBack, c);
  }

  // Always include all Relay Nodes, Trading Posts, & Bunkers
  for (const relay of board.relayNodes) {
    add(freeSet, relay.r, relay.c);
    add(frontierSet, relay.r, relay.c);
  }
  for (const tp of board.tradingPostCells) {
    add(freeSet, tp.r, tp.c);
    add(frontierSet, tp.r, tp.c);
  }
  for (const fc of board.forgeCoreCells) {
    add(frontierSet, fc.r, fc.c);
  }

  // Add uncompleted home rows for Condition 1 push
  const homeStart = player.id === PLAYER.P1 ? 0 : n - board.preset.homeRowCount;
  const homeEnd = player.id === PLAYER.P1 ? board.preset.homeRowCount - 1 : n - 1;
  for (let r = homeStart; r <= homeEnd; r++) {
    if (myVic.homeControlled < myVic.homeRequired) {
      for (let c = 4; c < n - 2; c += Math.max(3, Math.floor(n / 8))) {
        add(freeSet, r, c);
        add(frontierSet, r, c);
      }
    }
  }

  // Cap lists neatly for guaranteed sub-5ms response
  const adjacentTargets = Array.from(frontierSet.values()).slice(0, 140);
  const freeTargets = Array.from(freeSet.values()).slice(0, 110);
  const sampledEnemies = enemyCells.filter((_, idx) => idx % Math.max(1, Math.floor(enemyCells.length / 40)) === 0);

  return {
    adjacentTargets,
    freeTargets,
    enemyCells: sampledEnemies,
  };
}

function scoreFlipMove(board, player, enemy, card, cells, myVic, oppVic, w) {
  const myHomeZone = player.id === PLAYER.P1 ? 'p1_home' : 'p2_home';
  const oppHomeZone = player.id === PLAYER.P1 ? 'p2_home' : 'p1_home';
  const oppBackZone = player.id === PLAYER.P1 ? 'p2_backline' : 'p1_backline';
  const myBackZone = player.id === PLAYER.P1 ? 'p1_backline' : 'p2_backline';

  let score = 0;
  let newlyClaimed = 0;
  let enemyFlipped = 0;
  const rowGains = new Map();

  for (const { r, c } of cells) {
    const owner = board.getOwner(r, c);
    if (owner === player.id) continue;

    newlyClaimed++;
    rowGains.set(r, (rowGains.get(r) || 0) + 1);
    const isEnemy = owner === enemy.id;
    if (isEnemy) enemyFlipped++;

    let tileVal = isEnemy ? 2.4 * w.aggression : 1.45;
    const zone = board.getRowZone(r);

    if (zone === myHomeZone) {
      tileVal *= myVic.cond1Met ? 0.85 : 2.1 * w.homeRowPriority;
    } else if (zone === 'midline') {
      tileVal *= myVic.cond2AMet ? 1.1 : 2.7 * w.midlinePriority;
    } else if (zone === oppBackZone) {
      tileVal *= 2.4 * w.backlinePriority;
    } else if (zone === oppHomeZone && oppVic.cond1Met) {
      // Disrupt opponent's Condition 1!
      tileVal *= 2.2 * w.aggression;
    } else if (zone === myBackZone && isEnemy) {
      // Defend own backline!
      tileVal *= 3.4;
    }

    // Landmarks
    if (board.isRelayReady(r, c)) {
      tileVal += w.relayBonus;
    } else if (board.getLandmark(r, c) === LANDMARK.TRADING_POST && !board.controlsTradingPost(player.id)) {
      tileVal += w.tradingPostBonus;
    } else if (board.getLandmark(r, c) === LANDMARK.FORGE_CORE && !board.controlsForgeCore(player.id)) {
      tileVal += 20 * w.upgradeDesire;
    }

    score += tileVal;
  }

  if (newlyClaimed === 0) return -100;

  // Reward advancing closer toward the midline from home
  const midRow = board.preset.midRows[0];
  let avgDistToMid = 0;
  for (const { r } of cells) avgDistToMid += Math.abs(r - midRow);
  avgDistToMid /= cells.length;
  score += Math.max(0, (board.size * 0.5 - avgDistToMid) * 0.35);

  // Bonus for Flip-on-Touch hitting enemy tiles
  if (card.flipOnTouch && enemyFlipped > 0) {
    score += (card.chainBonus || 2) * 3.0;
  }

  // Cantrip Drone draw bonus
  if (card.drawOnPlay) score += 11;
  // Living Virus Seed growth value
  if (card.plantsVirus) score += 12;

  // Huge bonus for completing Condition 1 or Condition 2 rows!
  const rowMin = board.preset.homeRowTileMin;
  const maj = board.preset.majorityThreshold;
  for (const [r, gain] of rowGains.entries()) {
    const st = board.getRowStats(r);
    const cur = player.id === PLAYER.P1 ? st.p1 : st.p2;
    const zone = board.getRowZone(r);
    if (zone === myHomeZone && cur < rowMin && cur + gain >= rowMin) {
      score += 24 * w.homeRowPriority;
    }
    if (zone === 'midline' && cur < maj && cur + gain >= maj) {
      score += 48 * w.midlinePriority;
    }
    if (zone === oppBackZone && cur < maj && cur + gain >= maj) {
      score += 55 * w.backlinePriority;
    }
  }

  return score;
}

function scoreCardRetentionValue(game, player, card) {
  if (card.tier === 'elite') return 100;
  if (card.isUpgradeKey) return player.upgrades.size < 3 ? 42 : 12;
  const map = {
    grenade: 65,
    virus_seed: 62,
    crossfire: 58,
    shotgun: 56,
    emp_wave: 55,
    prism_fork: 54,
    longshot: 52,
    steal_card: 56,
    force_discard: 50,
    skip_draw: 48,
    shield_breaker: 45,
    trident: 44,
    drone: 40,
    reveal_hand: 34,
  };
  return map[card.key] || 30;
}

function pickLowestValueCards(game, player, count, { avoidElite = false } = {}) {
  const eligible = avoidElite ? player.hand.filter((c) => c.tier !== 'elite') : [...player.hand];
  eligible.sort(
    (a, b) => scoreCardRetentionValue(game, player, a) - scoreCardRetentionValue(game, player, b)
  );
  return eligible.slice(0, count);
}

function pickBestTradingOffer(offers, w) {
  if (!offers.length) return null;
  const priority =
    w.aggression > 1.2
      ? ['railgun', 'carpet_bomb', 'orbital_ion', 'spy', 'nova_grid', 'skip_action']
      : ['railgun', 'nova_grid', 'spy', 'carpet_bomb', 'orbital_ion', 'skip_action'];
  for (const key of priority) {
    const found = offers.find((o) => o.key === key);
    if (found) return found;
  }
  return offers[0];
}

function pickBestShieldOffer(offers) {
  if (!offers.length) return null;
  const priority = ['reflect', 'cancel', 'deflect', 'minimize'];
  for (const key of priority) {
    const found = offers.find((s) => s.key === key);
    if (found) return found;
  }
  return offers[0];
}
