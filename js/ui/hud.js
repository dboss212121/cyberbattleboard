/**
 * CyberBattleBoard — Floating Translucent HUD Renderer & AI Comms Typewriter
 */

import { CARD_CATEGORY, GAME_CONFIG, LANDMARK, PHASE, PLAYER, PLAYER_META } from '../core/constants.js';
import { UPGRADE_CARDS } from '../core/cardsData.js';
import { canForgeUpgrade, getAvailableUpgrades } from '../systems/upgrades.js';
import { AI_PERSONALITIES } from '../ai/personalities.js';
import { createCardElement } from './cardRenderer.js';

export class HudController {
  constructor() {
    this.el = {
      turn: document.getElementById('hud-turn'),
      p2Name: document.getElementById('hud-p2-name'),
      p2Tiles: document.getElementById('hud-p2-tiles'),
      p2Home: document.getElementById('hud-p2-home'),
      p2Mid: document.getElementById('hud-p2-mid'),
      p2Breach: document.getElementById('hud-p2-breach'),
      p1Name: document.getElementById('hud-p1-name'),
      p1Tiles: document.getElementById('hud-p1-tiles'),
      p1Home: document.getElementById('hud-p1-home'),
      p1Mid: document.getElementById('hud-p1-mid'),
      p1Breach: document.getElementById('hud-p1-breach'),
      turnOrb: document.getElementById('turn-orb'),
      turnOrbLabel: document.getElementById('turn-orb-label'),

      // Comms
      commsDock: document.getElementById('dock-comms'),
      commsToast: document.getElementById('comms-toast'),
      aiAvatarRing: document.getElementById('ai-avatar-ring'),
      aiWaveLine: document.getElementById('ai-wave-line'),
      commsName: document.getElementById('comms-name'),
      commsBadge: document.getElementById('comms-badge'),
      commsSub: document.getElementById('comms-sub'),
      commsSpeech: document.getElementById('comms-speech'),
      oppHandChip: document.getElementById('opp-hand-chip'),
      oppShieldChip: document.getElementById('opp-shield-chip'),
      oppUpgradeChip: document.getElementById('opp-upgrade-chip'),
      oppRevealedChip: document.getElementById('opp-revealed-chip'),
      revealedDrawer: document.getElementById('revealed-hand-drawer'),
      revealedList: document.getElementById('revealed-cards-list'),

      // Markets
      tabTrading: document.getElementById('tab-trading'),
      tabShields: document.getElementById('tab-shields'),
      tabUpgrades: document.getElementById('tab-upgrades'),
      tabIntel: document.getElementById('tab-intel'),
      badgeTradeCost: document.getElementById('badge-trade-cost'),
      badgeShieldCount: document.getElementById('badge-shield-count'),
      badgeUpgradeReady: document.getElementById('badge-upgrade-ready'),
      badgeMobileDeck: document.getElementById('badge-mobile-deck'),
      marketWindow: document.getElementById('market-window'),
      marketWinTitle: document.getElementById('market-win-title'),
      marketWinSub: document.getElementById('market-win-sub'),
      marketWinBody: document.getElementById('market-win-body'),

      // Camera bar
      camZoomReadout: document.getElementById('cam-zoom-readout'),

      // Bottom-left upgrades & log
      installedUpgradesRow: document.getElementById('installed-upgrades-row'),
      combatLogList: document.getElementById('combat-log-list'),

      // Bottom-right deck & scanner
      deckStack: document.getElementById('deck-stack'),
      deckCount: document.getElementById('hud-deck-count'),
      discardCount: document.getElementById('hud-discard-count'),
      scannerCoords: document.getElementById('scanner-coords'),
      scannerDetail: document.getElementById('scanner-detail'),

      // Bottom-center hand dock & touch aim bar
      handDock: document.getElementById('hand-dock'),
      touchAimBar: document.getElementById('touch-aim-bar'),
      btnAimRotate: document.getElementById('btn-aim-rotate'),
      btnAimDeploy: document.getElementById('btn-aim-deploy'),
      btnAimCancel: document.getElementById('btn-aim-cancel'),
      selfHand: document.getElementById('self-hand'),
      reserveSlots: document.getElementById('reserve-slots'),
      contextStatus: document.getElementById('context-status'),
      btnRotate: document.getElementById('btn-rotate'),
      btnConfirmAction: document.getElementById('btn-confirm-action'),
      btnCancelSelection: document.getElementById('btn-cancel-selection'),
      btnPassTurn: document.getElementById('btn-pass-turn'),

      // Intercept banner
      interceptBanner: document.getElementById('intercept-banner'),
      interceptTitle: document.getElementById('intercept-title'),
      interceptDesc: document.getElementById('intercept-desc'),
      interceptIncomingPreview: document.getElementById('intercept-incoming-preview'),
      interceptShieldsRow: document.getElementById('intercept-shields-row'),

      // Modals
      lobbyModal: document.getElementById('lobby-modal'),
      victoryModal: document.getElementById('victory-modal'),
      hotseatCurtain: document.getElementById('hotseat-curtain'),
      curtainTitle: document.getElementById('curtain-title'),
      rulesDrawer: document.getElementById('rules-drawer'),
    };

    this._typeTimer = null;
    this._waveTimer = null;
    this._toastTimer = null;
    this._bindCollapseButtons();
  }

  _bindCollapseButtons() {
    document.querySelectorAll('[data-collapse]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dock = document.getElementById(btn.dataset.collapse);
        if (!dock) return;
        const collapsed = dock.classList.toggle('is-collapsed');
        btn.textContent = collapsed ? '+' : '−';
        if (btn.dataset.collapse === 'dock-comms' && !collapsed && this.el.commsToast) {
          this.el.commsToast.classList.add('hidden');
        }
      });
    });

    const toggleHandBtn = document.getElementById('btn-toggle-hand');
    if (toggleHandBtn) {
      toggleHandBtn.addEventListener('click', () => {
        const min = this.el.handDock.classList.toggle('is-minimized');
        toggleHandBtn.textContent = min ? '▴' : '▾';
      });
    }
  }

  setCommsCollapsed(collapsed) {
    if (!this.el.commsDock) return;
    this.el.commsDock.classList.toggle('is-collapsed', collapsed);
    const btn = this.el.commsDock.querySelector('[data-collapse="dock-comms"]');
    if (btn) btn.textContent = collapsed ? '+' : '−';
  }

  updateZoomReadout(zoom, activeZone = null) {
    if (this.el.camZoomReadout) {
      this.el.camZoomReadout.textContent = `${zoom.toFixed(1)}×`;
    }
    if (activeZone) {
      document.querySelectorAll('.cam-btn[data-zone]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.zone === activeZone);
      });
    } else if (zoom <= 1.04) {
      document.querySelectorAll('.cam-btn[data-zone]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.zone === 'all');
      });
    }
  }

  /**
   * Configures AI Commander Comms nameplate (or Enemy Player nameplate in Hotseat).
   */
  configureCommanderHeader(game, perspectivePlayerId) {
    const opp = game.getOpponent(perspectivePlayerId);
    if (opp.isAI) {
      const persona = AI_PERSONALITIES[opp.personalityId] || AI_PERSONALITIES.vex9;
      this.el.commsName.textContent = persona.name;
      this.el.commsBadge.textContent = persona.badge;
      this.el.commsSub.textContent = persona.title;
      this.el.aiAvatarRing.style.color = persona.waveColor;
    } else {
      this.el.commsName.textContent = opp.name;
      this.el.commsBadge.textContent = opp.meta.colorName.toUpperCase();
      this.el.commsSub.textContent = 'Local Human Opponent';
      this.el.aiAvatarRing.style.color = opp.meta.bright;
    }
  }

  /**
   * Animates an expressive typed-out Commander banter message with live waveform wiggle!
   * Also flashes a sleek auto-fading toast if Comms is collapsed (ideal on mobile!).
   */
  speakCommander(line) {
    if (!line) return;
    clearInterval(this._typeTimer);
    clearInterval(this._waveTimer);

    this.el.aiAvatarRing.classList.add('is-speaking');
    this.el.commsSpeech.textContent = '';

    if (this.el.commsDock.classList.contains('is-collapsed') && this.el.commsToast) {
      clearTimeout(this._toastTimer);
      this.el.commsToast.textContent = `“${line}”`;
      this.el.commsToast.classList.remove('hidden');
      this._toastTimer = setTimeout(() => {
        this.el.commsToast.classList.add('hidden');
      }, 4200);
    }

    let i = 0;
    this._typeTimer = setInterval(() => {
      i += 2;
      this.el.commsSpeech.textContent = line.slice(0, i);
      if (i >= line.length) {
        clearInterval(this._typeTimer);
        setTimeout(() => {
          clearInterval(this._waveTimer);
          this.el.aiAvatarRing.classList.remove('is-speaking');
          this.el.aiWaveLine.setAttribute(
            'points',
            '2,16 12,16 18,12 24,20 30,14 36,18 42,15 48,16 58,16'
          );
        }, 420);
      }
    }, 18);

    this._waveTimer = setInterval(() => {
      const pts = [2, 10, 18, 25, 32, 39, 46, 52, 58].map((x, idx) => {
        const amp = idx === 0 || idx === 8 ? 0 : (Math.random() - 0.5) * 22;
        return `${x},${Math.round(16 + amp)}`;
      });
      this.el.aiWaveLine.setAttribute('points', pts.join(' '));
    }, 65);
  }

  /**
   * Updates all HUD telemetry, opponent intel, upgrades, log, deck counts, and market badges.
   */
  renderTelemetry(game, viewPlayerId) {
    const vic = game.victory;
    const p1V = vic.players[PLAYER.P1];
    const p2V = vic.players[PLAYER.P2];
    const p1 = game.players[PLAYER.P1];
    const p2 = game.players[PLAYER.P2];

    this.el.turn.textContent = `T${String(game.turnNumber).padStart(2, '0')}`;

    // P2 Teal meter
    this.el.p2Name.textContent = p2.name;
    this.el.p2Tiles.textContent = `${p2V.totalTiles}`;
    this.el.p2Home.textContent = `HOME ${p2V.homeControlled}/${p2V.homeRequired}`;
    this.el.p2Home.classList.toggle('is-met', p2V.cond1Met);
    const p2MidCount =
      (p2V.midRowATiles >= p2V.majorityThreshold ? 1 : 0) +
      (p2V.midRowBTiles >= p2V.majorityThreshold ? 1 : 0);
    this.el.p2Mid.textContent = `MID ${p2MidCount}/2`;
    this.el.p2Mid.classList.toggle('is-met', p2V.cond2AMet);
    const p2BreachPct = Math.min(100, Math.round((p2V.enemyBackTiles / p2V.majorityThreshold) * 100));
    this.el.p2Breach.textContent = `BREACH ${p2BreachPct}%`;
    this.el.p2Breach.classList.toggle('is-met', p2V.cond2BMet);

    // P1 Purple meter
    this.el.p1Name.textContent = p1.name;
    this.el.p1Tiles.textContent = `${p1V.totalTiles}`;
    this.el.p1Home.textContent = `HOME ${p1V.homeControlled}/${p1V.homeRequired}`;
    this.el.p1Home.classList.toggle('is-met', p1V.cond1Met);
    const p1MidCount =
      (p1V.midRowATiles >= p1V.majorityThreshold ? 1 : 0) +
      (p1V.midRowBTiles >= p1V.majorityThreshold ? 1 : 0);
    this.el.p1Mid.textContent = `MID ${p1MidCount}/2`;
    this.el.p1Mid.classList.toggle('is-met', p1V.cond2AMet);
    const p1BreachPct = Math.min(100, Math.round((p1V.enemyBackTiles / p1V.majorityThreshold) * 100));
    this.el.p1Breach.textContent = `BREACH ${p1BreachPct}%`;
    this.el.p1Breach.classList.toggle('is-met', p1V.cond2BMet);

    // Active Turn Orb
    const active = game.getActivePlayer();
    const isMine = active.id === viewPlayerId;
    this.el.turnOrb.classList.toggle('is-enemy-turn', !isMine);
    this.el.turnOrbLabel.textContent =
      game.phase === PHASE.SHIELD_REACTION
        ? 'INTERCEPT!'
        : isMine
          ? 'YOUR TURN'
          : `${active.name.toUpperCase()}`;

    // Opponent Intel Chips
    const me = game.players[viewPlayerId];
    const opp = game.getOpponent(viewPlayerId);
    this.el.oppHandChip.textContent = `🃏 ${opp.hand.length}`;
    this.el.oppShieldChip.textContent = `⛨ ${opp.shields.length}/${GAME_CONFIG.MAX_SHIELDS}`;
    this.el.oppUpgradeChip.textContent = `⚡ ${opp.upgrades.size}`;

    if (opp.handRevealedTurns > 0) {
      this.el.oppRevealedChip.classList.remove('hidden');
      this.el.oppRevealedChip.textContent = `👁 ${opp.handRevealedTurns}T`;
      this.el.revealedDrawer.classList.remove('hidden');
      this.el.revealedList.innerHTML = '';
      if (opp.hand.length === 0 && opp.shields.length === 0) {
        this.el.revealedList.innerHTML = '<span class="empty-hint">Hand empty</span>';
      } else {
        for (const c of opp.hand) {
          const span = document.createElement('span');
          span.className = 'rev-pill';
          span.textContent = c.name;
          this.el.revealedList.appendChild(span);
        }
        for (const s of opp.shields) {
          const span = document.createElement('span');
          span.className = 'rev-pill';
          span.style.borderColor = '#5cffd8';
          span.textContent = `⛨ ${s.name}`;
          this.el.revealedList.appendChild(span);
        }
      }
    } else {
      this.el.oppRevealedChip.classList.add('hidden');
      this.el.revealedDrawer.classList.add('hidden');
    }

    // Market Tab Badges
    const tradeCost = game.markets.getTradingPostCost(game.board, me);
    this.el.badgeTradeCost.textContent = `${tradeCost}`;
    this.el.tabTrading.classList.toggle('is-ready', me.hand.length >= tradeCost && isMine);

    const freeShieldReady =
      me.hasUpgrade('shield_accelerator') && !me.usedFreeShieldThisTurn && me.shields.length < GAME_CONFIG.MAX_SHIELDS;
    this.el.badgeShieldCount.textContent = freeShieldReady
      ? 'FREE'
      : `${me.shields.length}/${GAME_CONFIG.MAX_SHIELDS}`;
    this.el.tabShields.classList.toggle('is-ready', freeShieldReady && me.hand.length >= 2 && isMine);

    const hasForgeCore = game.board.controlsForgeCore(me.id);
    const canAnyUpgrade =
      getAvailableUpgrades(me).length > 0 && hasForgeCore && me.hand.length >= GAME_CONFIG.UPGRADE_MIN_HAND;
    this.el.badgeUpgradeReady.textContent = canAnyUpgrade ? 'READY' : hasForgeCore ? '3+H' : 'CORE';
    this.el.tabUpgrades.classList.toggle('is-ready', canAnyUpgrade && isMine);

    // Installed Upgrades Row
    this.el.installedUpgradesRow.innerHTML = '';
    if (me.upgrades.size === 0) {
      this.el.installedUpgradesRow.innerHTML = '<span class="empty-hint">Capture Center Forge Core to unlock Upgrades</span>';
    } else {
      for (const key of me.upgrades) {
        const up = UPGRADE_CARDS[key];
        if (!up) continue;
        const chip = document.createElement('span');
        chip.className = 'upgrade-chip';
        chip.title = `${up.name}: ${up.description}`;
        chip.textContent = `⚡ ${up.name}`;
        this.el.installedUpgradesRow.appendChild(chip);
      }
    }

    // Combat Telemetry Log (latest 14 entries)
    this.el.combatLogList.innerHTML = '';
    const recent = game.log.slice(-14).reverse();
    for (const entry of recent) {
      const div = document.createElement('div');
      div.className = `log-line tone-${entry.tone}`;
      div.textContent = `[T${entry.turn}] ${entry.text}`;
      this.el.combatLogList.appendChild(div);
    }

    // Deck Counts
    this.el.deckCount.textContent = `${me.deck.length}`;
    this.el.discardCount.textContent = `${me.discard.length}`;
    if (this.el.badgeMobileDeck) {
      this.el.badgeMobileDeck.textContent = `${me.deck.length}`;
    }

    // Shield Reserve Mini-Dock
    this.el.reserveSlots.innerHTML = '';
    for (let i = 0; i < GAME_CONFIG.MAX_SHIELDS; i++) {
      const s = me.shields[i];
      const slot = document.createElement('div');
      slot.className = `reserve-hex${s ? ' is-filled' : ''}`;
      if (s) {
        slot.textContent = s.code;
        slot.title = `${s.name} Shield — ${s.description}`;
      } else {
        slot.textContent = '—';
        slot.title = 'Empty Shield Reserve slot';
      }
      this.el.reserveSlots.appendChild(slot);
    }
  }

  /**
   * Renders the 3D fanned holographic hand dock (inspired by Forty-Five's arc math!).
   */
  renderHand(game, viewPlayerId, uiState, { onClickCard } = {}) {
    const me = game.players[viewPlayerId];
    const handEl = this.el.selfHand;
    handEl.innerHTML = '';

    const count = me.hand.length;
    const mid = (count - 1) / 2;
    const isMyTurn = game.activePlayerId === viewPlayerId && !me.isAI;

    me.hand.forEach((card, idx) => {
      const cardEl = createCardElement(card, { faceUp: true });
      const offset = idx - mid;
      const rot = count > 1 ? offset * Math.min(4.2, 22 / count) : 0;
      const arcY = Math.abs(offset) * Math.abs(offset) * 2.1;
      cardEl.style.setProperty('--fan-rot', `${rot.toFixed(2)}deg`);
      cardEl.style.setProperty('--fan-y', `${arcY.toFixed(1)}px`);

      if (uiState.selectedCardUid === card.uid) {
        cardEl.classList.add('is-selected');
      }
      if (uiState.sacrificeUids.includes(card.uid)) {
        cardEl.classList.add('is-sacrifice-selected');
      }
      if (!isMyTurn || game.phase === PHASE.SHIELD_REACTION || game.phase === PHASE.GAME_OVER) {
        cardEl.classList.add('is-disabled');
      }

      cardEl.addEventListener('click', () => {
        if (onClickCard) onClickCard(card, cardEl);
      });

      handEl.appendChild(cardEl);
    });
  }

  /**
   * Updates the contextual bar floating above the fanned hand.
   */
  renderContextBar(game, viewPlayerId, uiState) {
    const me = game.players[viewPlayerId];
    const isMyTurn = game.activePlayerId === viewPlayerId && !me.isAI;

    this.el.btnRotate.classList.add('hidden');
    this.el.btnConfirmAction.classList.add('hidden');
    this.el.btnCancelSelection.classList.add('hidden');
    this.el.btnPassTurn.classList.toggle('hidden', !isMyTurn || game.phase !== PHASE.ACTION);

    if (game.phase === PHASE.GAME_OVER) {
      this.el.contextStatus.textContent = 'Match concluded.';
      return;
    }

    if (game.phase === PHASE.SHIELD_REACTION) {
      this.el.contextStatus.textContent =
        game.pendingAction?.defenderId === viewPlayerId
          ? '⚠ Shield Intercept active — choose counter above!'
          : 'Opponent evaluating Shield defense…';
      return;
    }

    if (!isMyTurn) {
      this.el.contextStatus.textContent = `${game.getActivePlayer().name} calculating next cyber vector…`;
      return;
    }

    if (game.phase === PHASE.RAPID_UPLINK_DISCARD) {
      this.el.contextStatus.textContent = '⚡ RAPID UPLINK: Drew 2 cards — Click 1 card in hand to discard.';
      this.el.btnPassTurn.classList.add('hidden');
      return;
    }

    if (uiState.mode === 'trade' || uiState.mode === 'buy_shield') {
      const need = uiState.requiredSacrifice;
      const picked = uiState.sacrificeUids.length;
      const targetName = uiState.pendingMarketOffer?.name || 'Blueprint';
      this.el.contextStatus.textContent = `Acquiring ${targetName}: Select ${picked}/${need} card(s) from hand to trade`;
      this.el.btnConfirmAction.classList.remove('hidden');
      this.el.btnConfirmAction.textContent =
        uiState.mode === 'trade' ? `✓ Trade for ${targetName}` : `✓ Buy ${targetName}`;
      this.el.btnConfirmAction.disabled = picked !== need;
      this.el.btnCancelSelection.classList.remove('hidden');
      this.el.btnPassTurn.classList.add('hidden');
      return;
    }

    const compact = window.innerWidth <= 820;

    if (uiState.selectedCardUid) {
      const card = me.findHandCard(uiState.selectedCardUid);
      if (card) {
        if (card.category === CARD_CATEGORY.FLIP) {
          this.el.contextStatus.textContent = compact
            ? `${card.name}: Tap board to aim`
            : `${card.name} — Click highlighted tile on board (${card.tagline})`;
          if (card.rotatable && !uiState.lockedTile) {
            this.el.btnRotate.classList.remove('hidden');
            this.el.btnRotate.textContent = compact ? '↻ Rotate' : '↻ Rotate (R)';
          }
          this.el.btnCancelSelection.classList.remove('hidden');
          this.el.btnPassTurn.classList.add('hidden');
          return;
        }
        if (card.category === CARD_CATEGORY.TECH) {
          this.el.contextStatus.textContent = compact
            ? `${card.name}`
            : `${card.name} — ${card.tagline}`;
          this.el.btnConfirmAction.classList.remove('hidden');
          this.el.btnConfirmAction.disabled = false;
          this.el.btnConfirmAction.textContent = compact ? `⚡ Activate` : `⚡ Activate ${card.name}`;
          this.el.btnCancelSelection.classList.remove('hidden');
          this.el.btnPassTurn.classList.add('hidden');
          return;
        }
      }
    }

    this.el.contextStatus.textContent = compact
      ? 'Tap a card to deploy'
      : 'Your Turn • Select a card to deploy, or open Trade / Shield / Forge';
  }

  /**
   * Shows precision 1-tile D-pad + Deploy bar when aiming a Flip card on touch/mobile.
   */
  renderTouchAimBar(game, viewPlayerId, uiState, previewCheck) {
    if (!this.el.touchAimBar) return;
    const contextBar = document.getElementById('context-bar');
    const me = game.players[viewPlayerId];
    const card = uiState.selectedCardUid ? me.findHandCard(uiState.selectedCardUid) : null;
    const active =
      game.activePlayerId === viewPlayerId &&
      !me.isAI &&
      game.phase === PHASE.ACTION &&
      card &&
      card.category === CARD_CATEGORY.FLIP &&
      uiState.lockedTile;

    if (!active) {
      this.el.touchAimBar.classList.add('hidden');
      if (contextBar) contextBar.classList.remove('hidden');
      return;
    }

    this.el.touchAimBar.classList.remove('hidden');
    if (contextBar) contextBar.classList.add('hidden');
    this.el.btnAimRotate.classList.toggle('hidden', !card.rotatable);

    const { r, c } = uiState.lockedTile;
    const coord = `R${r + 1}:C${c + 1}`;
    const valid = Boolean(previewCheck?.valid);
    this.el.btnAimDeploy.disabled = !valid;
    this.el.btnAimDeploy.textContent = valid ? `✓ DEPLOY ${coord}` : `✕ ${coord}`;
    this.el.btnAimDeploy.classList.toggle('btn-teal', valid);
    this.el.btnAimDeploy.classList.toggle('btn-danger', !valid);
  }

  /**
   * Renders the expandable top-right Market Overlay window ('trading' | 'shields' | 'upgrades' | 'intel' | null).
   */
  renderMarketWindow(game, viewPlayerId, uiState, callbacks) {
    const tab = uiState.openMarketTab;
    this.el.tabTrading.classList.toggle('is-open', tab === 'trading');
    this.el.tabShields.classList.toggle('is-open', tab === 'shields');
    this.el.tabUpgrades.classList.toggle('is-open', tab === 'upgrades');
    if (this.el.tabIntel) this.el.tabIntel.classList.toggle('is-open', tab === 'intel');

    if (!tab) {
      this.el.marketWindow.classList.add('hidden');
      return;
    }

    this.el.marketWindow.classList.remove('hidden');
    const me = game.players[viewPlayerId];
    const isMyAction =
      game.activePlayerId === viewPlayerId && !me.isAI && game.phase === PHASE.ACTION;
    const body = this.el.marketWinBody;
    body.innerHTML = '';

    if (tab === 'intel') {
      const vic = game.victory.players[me.id];
      const opp = game.getOpponent(me.id);
      const oppVic = game.victory.players[opp.id];
      this.el.marketWinTitle.textContent = 'TACTICAL INTEL & FEED';
      this.el.marketWinSub.textContent = `Deck: ${me.deck.length} • Discard: ${me.discard.length} • Upgrades: ${me.upgrades.size}`;

      const statsBox = document.createElement('div');
      statsBox.className = 'market-discount-pill';
      statsBox.textContent = `YOU: Home ${vic.homeControlled}/${vic.homeRequired} • Mid R${game.board.preset.midRows[0] + 1}:${vic.midRowATiles}/${vic.majorityThreshold} R${game.board.preset.midRows[1] + 1}:${vic.midRowBTiles}/${vic.majorityThreshold} • Breach ${vic.enemyBackTiles}/${vic.majorityThreshold}`;
      body.appendChild(statsBox);

      const oppBox = document.createElement('div');
      oppBox.className = 'intel-summary-line';
      oppBox.textContent = `${opp.name}: Home ${oppVic.homeControlled}/${oppVic.homeRequired} • Tiles ${oppVic.totalTiles} • Hand ${opp.hand.length} • Shields ${opp.shields.length}`;
      body.appendChild(oppBox);

      const modWrap = document.createElement('div');
      modWrap.className = 'installed-upgrades-row';
      if (me.upgrades.size === 0) {
        modWrap.innerHTML = '<span class="empty-hint">No permanent upgrades forged yet (Capture Center Forge Core!)</span>';
      } else {
        for (const key of me.upgrades) {
          const up = UPGRADE_CARDS[key];
          if (!up) continue;
          const chip = document.createElement('span');
          chip.className = 'upgrade-chip';
          chip.textContent = `⚡ ${up.name}`;
          modWrap.appendChild(chip);
        }
      }
      body.appendChild(modWrap);

      const feed = document.createElement('div');
      feed.className = 'combat-log-list mobile-feed-list';
      for (const entry of game.log.slice(-16).reverse()) {
        const div = document.createElement('div');
        div.className = `log-line tone-${entry.tone}`;
        div.textContent = `[T${entry.turn}] ${entry.text}`;
        feed.appendChild(div);
      }
      body.appendChild(feed);
      return;
    }

    if (tab === 'trading') {
      const cost = game.markets.getTradingPostCost(game.board, me);
      this.el.marketWinTitle.textContent = 'TRADING POST';
      this.el.marketWinSub.textContent = `Sacrifice ${cost} card${cost > 1 ? 's' : ''} for an Elite Payload`;

      if (cost < GAME_CONFIG.TRADING_POST_BASE_COST) {
        const note = document.createElement('div');
        note.className = 'market-discount-pill';
        const reasons = [];
        if (me.hasUpgrade('trade_optimizer')) reasons.push('Trade Optimizer (-1)');
        if (game.board.controlsTradingPost(me.id)) reasons.push('Board Post Controlled (-1)');
        note.textContent = `⚡ DISCOUNT ACTIVE: ${reasons.join(' + ')}`;
        body.appendChild(note);
      }

      for (const offer of game.markets.tradingPostOffers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `market-offer-item${
          uiState.pendingMarketOffer?.uid === offer.uid ? ' is-selected' : ''
        }`;
        btn.disabled = !isMyAction || me.hand.length < cost;
        btn.innerHTML = `
          <div class="offer-code-box" style="color:${offer.accent};border-color:${offer.accent}">${offer.code}</div>
          <div class="offer-info">
            <div class="offer-name">
              <span>${offer.name}</span>
              <span class="offer-cost-tag">${cost} CARD${cost > 1 ? 'S' : ''}</span>
            </div>
            <div class="offer-desc">${offer.description}</div>
          </div>
        `;
        btn.addEventListener('click', () => callbacks.onSelectTradingOffer(offer, cost));
        body.appendChild(btn);
      }
    } else if (tab === 'shields') {
      const free = me.hasUpgrade('shield_accelerator') && !me.usedFreeShieldThisTurn;
      this.el.marketWinTitle.textContent = 'SHIELD MARKET';
      this.el.marketWinSub.textContent = free
        ? 'Shield Accelerator Active: 2 cards, NO action loss!'
        : 'Cost: 2 cards + Action (triggers automatically when attacked)';

      if (me.shields.length >= GAME_CONFIG.MAX_SHIELDS) {
        const full = document.createElement('div');
        full.className = 'market-discount-pill';
        full.textContent = `Shield Reserve Full (${me.shields.length}/${GAME_CONFIG.MAX_SHIELDS}).`;
        body.appendChild(full);
      }

      for (const offer of game.markets.shieldDraftOptions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `market-offer-item${
          uiState.pendingMarketOffer?.uid === offer.uid ? ' is-selected' : ''
        }`;
        btn.disabled =
          !isMyAction || me.shields.length >= GAME_CONFIG.MAX_SHIELDS || me.hand.length < 2;
        btn.innerHTML = `
          <div class="offer-code-box" style="color:${offer.accent};border-color:${offer.accent}">${offer.code}</div>
          <div class="offer-info">
            <div class="offer-name">
              <span>${offer.name} Shield</span>
              <span class="offer-cost-tag">${free ? '2 CARDS • FREE' : '2 CARDS'}</span>
            </div>
            <div class="offer-desc">${offer.description}</div>
          </div>
        `;
        btn.addEventListener('click', () => callbacks.onSelectShieldOffer(offer));
        body.appendChild(btn);
      }
    } else if (tab === 'upgrades') {
      this.el.marketWinTitle.textContent = 'UPGRADE FORGE';
      this.el.marketWinSub.textContent = `Requires Center Forge Core + ≥${GAME_CONFIG.UPGRADE_MIN_HAND} cards (discards full hand, +1 draw)`;

      const hasCore = game.board.controlsForgeCore(me.id);
      const status = document.createElement('div');
      status.className = 'market-discount-pill';
      status.textContent = hasCore
        ? me.hand.length >= GAME_CONFIG.UPGRADE_MIN_HAND
          ? `⚡ Center Forge Core Linked! Forging discards ${me.hand.length} cards & installs permanently.`
          : `⚡ Forge Core Linked — need at least ${GAME_CONFIG.UPGRADE_MIN_HAND} cards in hand to forge.`
        : '🔒 Capture any tile of the 2×2 Center Forge Core (Adjacent cards only!) to unlock.';
      body.appendChild(status);

      for (const up of Object.values(UPGRADE_CARDS)) {
        const owned = me.hasUpgrade(up.key);
        const check = canForgeUpgrade(game.board, me, up.key);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'market-offer-item';
        btn.disabled = !isMyAction || owned || !check.ok;
        btn.innerHTML = `
          <div class="offer-code-box" style="color:${up.accent};border-color:${up.accent}">${up.code}</div>
          <div class="offer-info">
            <div class="offer-name">
              <span>${up.name}</span>
              <span class="offer-cost-tag">${owned ? 'INSTALLED' : 'FORGE'}</span>
            </div>
            <div class="offer-desc">${up.description}</div>
          </div>
        `;
        btn.addEventListener('click', () => callbacks.onForgeUpgrade(up.key));
        body.appendChild(btn);
      }
    }
  }

  /**
   * Shows or hides the Shield Intercept overlay when a human player is attacked while holding Shields.
   */
  renderInterceptBanner(game, viewPlayerId, { onChooseShield } = {}) {
    const pending = game.pendingAction;
    if (
      game.phase !== PHASE.SHIELD_REACTION ||
      !pending ||
      pending.defenderId !== viewPlayerId
    ) {
      this.el.interceptBanner.classList.add('hidden');
      return;
    }

    const attacker = game.players[pending.attackerId];
    const defender = game.players[pending.defenderId];
    this.el.interceptBanner.classList.remove('hidden');

    this.el.interceptTitle.textContent = `${attacker.name.toUpperCase()} DEPLOYED ${pending.card.name.toUpperCase()}!`;
    this.el.interceptDesc.textContent =
      pending.type === 'flip'
        ? `Targeting R${pending.row + 1}:C${pending.col + 1} (${pending.cells.length} tiles). Click a Shield card to counter!`
        : `${pending.card.description} Click a Shield card to block or reflect!`;

    this.el.interceptIncomingPreview.innerHTML = '';
    this.el.interceptShieldsRow.innerHTML = '';

    for (const shield of defender.shields) {
      const cardEl = createCardElement(shield, { faceUp: true, size: 'sm' });
      cardEl.addEventListener('click', () => onChooseShield(shield.uid));
      this.el.interceptShieldsRow.appendChild(cardEl);
    }
  }

  /**
   * Updates hovered tile coordinate scanner in Bottom-Right dock.
   */
  renderTileScanner(game, tile) {
    if (!tile || !game) {
      this.el.scannerCoords.textContent = 'R-- : C--';
      this.el.scannerDetail.textContent = 'Scroll: zoom • Right-drag: pan';
      return;
    }
    const board = game.board;
    const owner = board.getOwner(tile.r, tile.c);
    const ownerText =
      owner === PLAYER.P1
        ? 'PURPLE (P1)'
        : owner === PLAYER.P2
          ? 'TEAL (P2)'
          : 'NEUTRAL';
    const zoneMap = {
      p1_backline: 'P1 BACKLINE',
      p2_backline: 'P2 BACKLINE',
      p1_home: 'P1 HOME',
      p2_home: 'P2 HOME',
      midline: 'MIDLINE CORRIDOR',
      contested: 'CONTESTED',
    };
    const zoneLabel = zoneMap[board.getRowZone(tile.r)] || '';
    const lm = board.getLandmark(tile.r, tile.c);
    const lmLabel =
      lm === LANDMARK.TRADING_POST
        ? ' • ⇄ TRADING POST'
        : lm === LANDMARK.RELAY_NODE
          ? board.isRelayReady(tile.r, tile.c)
            ? ' • ◈ RELAY READY'
            : ' • ◈ RELAY RECHARGING'
          : lm === LANDMARK.FORGE_CORE
            ? ' • ⚡ CENTER FORGE CORE'
            : '';

    this.el.scannerCoords.textContent = `R${String(tile.r + 1).padStart(2, '0')} : C${String(
      tile.c + 1
    ).padStart(2, '0')}  [${ownerText}]`;
    this.el.scannerDetail.textContent = `${zoneLabel}${lmLabel}`;
  }

  /**
   * Renders a floating translucent holographic tooltip on the board explaining why
   * landmarks & strategic zones matter (toggleable off via the 💡 button for advanced players).
   */
  renderBoardTooltip(game, tile, viewPlayerId, hintsEnabled) {
    const tip = document.getElementById('board-tooltip');
    if (!tip) return;

    if (!hintsEnabled || !tile || !game || game.phase === PHASE.GAME_OVER) {
      tip.classList.add('hidden');
      return;
    }

    const board = game.board;
    const { r, c } = tile;
    const lm = board.getLandmark(r, c);
    const zone = board.getRowZone(r);
    const owner = board.getOwner(r, c);
    const me = game.players[viewPlayerId];
    const opp = game.getOpponent(viewPlayerId);
    const myVic = game.victory.players[me.id];
    const rowSt = board.getRowStats(r);
    const myRowTiles = me.id === PLAYER.P1 ? rowSt.p1 : rowSt.p2;
    const oppRowTiles = me.id === PLAYER.P1 ? rowSt.p2 : rowSt.p1;

    const activeVirus = board.virusSeeds.find((s) => s.row === r && s.col === c);

    let title = '';
    let badge = '';
    let body = '';
    let accent = 'teal';

    if (lm === LANDMARK.TRADING_POST) {
      const ownedByMe = owner === me.id;
      const ownedByOpp = owner === opp.id;
      const costNow = game.markets.getTradingPostCost(board, me);
      title = '⇄ TRADING POST PAD';
      badge = ownedByMe ? 'CONTROLLED (-1 COST)' : ownedByOpp ? 'ENEMY HELD' : 'NEUTRAL';
      body = `Capture & hold any gold Trading Post tile to slash your Trading Post exchange cost by -1 card (currently ${costNow} card${costNow > 1 ? 's' : ''}). Stacks with Trade Optimizer down to 1 card!`;
      accent = 'amber';
    } else if (lm === LANDMARK.RELAY_NODE) {
      const ready = board.isRelayReady(r, c);
      const cd = board.relayCooldowns.get(board.idx(r, c)) || 0;
      title = '◈ NEURAL RELAY NODE';
      badge = ready ? 'CHARGED • READY' : `RECHARGING (${cd}T)`;
      body = ready
        ? `High-priority beacon! Capturing this tile triggers an instant ${board.size >= 40 ? 25 : 13}-tile diamond Signal Cascade in your color.`
        : `This Relay recently fired and is recharging (${cd} turn${cd > 1 ? 's' : ''} remaining).`;
      accent = 'teal';
    } else if (lm === LANDMARK.FORGE_CORE) {
      const ownedByMe = owner === me.id;
      const ownedByOpp = owner === opp.id;
      title = '⚡ CENTER FORGE CORE';
      badge = ownedByMe ? 'LINKED • FORGE UNLOCKED' : ownedByOpp ? 'ENEMY HELD' : 'CONTESTED • ADJ ONLY';
      body =
        'Contested Midline Objective! Immune to Free-Placement drops — must be captured with an Adjacent card (or Spy if enemy-held). Hold any Forge Core tile + ≥3 cards in hand to forge a permanent Upgrade.';
      accent = 'purple';
    } else if (activeVirus) {
      const isMine = activeVirus.owner === me.id;
      title = '☣ LIVING VIRUS SEED';
      badge = `${activeVirus.turnsLeft}T GROWTH LEFT`;
      body = `${isMine ? 'Your' : `${opp.name}'s`} active malware core. Automatically spreads +3 adjacent tiles at the start of its owner's turn.`;
      accent = 'green';
    } else if (zone === 'midline') {
      const [mA, mB] = board.preset.midRows;
      title = `MIDLINE CORRIDOR (R${mA + 1}–R${mB + 1})`;
      badge = `ROW ${r + 1}: ${myRowTiles}/${myVic.majorityThreshold}`;
      body = `Victory Condition 2A: Hold majority (${myVic.majorityThreshold}+ tiles) on BOTH Row ${mA + 1} & Row ${mB + 1} alongside your Home Sector to win!`;
      accent = 'amber';
    } else if (
      (zone === 'p1_backline' && me.id === PLAYER.P2) ||
      (zone === 'p2_backline' && me.id === PLAYER.P1)
    ) {
      title = `ENEMY BACK ROW (R${r + 1})`;
      badge = `BREACH ${myRowTiles}/${myVic.majorityThreshold}`;
      body = `Victory Condition 2B: Capture majority (${myVic.majorityThreshold}+ tiles) on your opponent's back row alongside your Home Sector for an instant Backline Breach victory!`;
      accent = 'purple';
    } else if (
      (zone === 'p1_backline' && me.id === PLAYER.P1) ||
      (zone === 'p2_backline' && me.id === PLAYER.P2)
    ) {
      title = `YOUR BACKLINE CORE (R${r + 1})`;
      badge = `DEFENDING ${myRowTiles}/${board.size}`;
      body = `Defend this row! If ${opp.name} captures ${myVic.majorityThreshold}+ tiles here while holding their Home Sector, they win by Backline Breach.`;
      accent = 'teal';
    } else if (
      (zone === 'p1_home' && me.id === PLAYER.P1) ||
      (zone === 'p2_home' && me.id === PLAYER.P2)
    ) {
      const controlled = game.victory.rowControl[r] === me.id;
      title = `YOUR HOME SECTOR (ROW ${r + 1})`;
      badge = controlled
        ? '✓ ROW LOCKED'
        : `${myRowTiles}/${board.preset.homeRowTileMin} TILES`;
      body = `Victory Condition 1: Control ${myVic.homeRequired}/${myVic.homeTotal} Home Rows (you hold ${myVic.homeControlled}). Hold ≥${board.preset.homeRowTileMin} tiles & lead opponent (${oppRowTiles}) in a row to lock it.`;
      accent = 'teal';
    } else if (zone === 'p1_home' || zone === 'p2_home') {
      title = `ENEMY HOME SECTOR (ROW ${r + 1})`;
      badge = `ENEMY ${oppRowTiles} • YOU ${myRowTiles}`;
      body = `Contesting enemy Home Rows denies ${opp.name} their Condition 1 requirement (${myVic.homeRequired}/${myVic.homeTotal} rows).`;
      accent = 'purple';
    } else {
      // Plain contested no-man's-land: don't clutter with a tooltip!
      tip.classList.add('hidden');
      return;
    }

    tip.dataset.accent = accent;
    tip.innerHTML = `
      <div class="btip-head">
        <span class="btip-title">${title}</span>
        <span class="btip-badge">${badge}</span>
      </div>
      <div class="btip-body">${body}</div>
    `;
    tip.classList.remove('hidden');

    // Smart viewport positioning: follow cursor on desktop; dock neatly below camera bar on phones
    if (window.innerWidth <= 820) {
      tip.style.left = '50%';
      tip.style.top = '122px';
      tip.style.transform = 'translateX(-50%)';
    } else {
      const tw = 270;
      const th = tip.offsetHeight || 86;
      const pad = 18;
      let left = (tile.clientX || window.innerWidth / 2) + pad;
      let top = (tile.clientY || window.innerHeight / 2) - th / 2;
      if (left + tw > window.innerWidth - 16) {
        left = (tile.clientX || window.innerWidth / 2) - tw - pad;
      }
      top = Math.max(70, Math.min(window.innerHeight - th - 180, top));
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
      tip.style.transform = 'none';
    }
  }

  showVictoryModal(game, viewPlayerId, quip) {
    const p1V = game.victory.players[PLAYER.P1];
    const p2V = game.victory.players[PLAYER.P2];
    const winner = game.players[game.winner];
    const isHumanWin = game.mode === 'hotseat' || game.winner === viewPlayerId;

    document.getElementById('victory-kicker').textContent = isHumanWin
      ? 'SOVEREIGN DOMINANCE ACHIEVED'
      : 'PERIMETER BREACHED';
    document.getElementById('victory-title').textContent =
      game.mode === 'hotseat'
        ? `${winner.name.toUpperCase()} WINS!`
        : isHumanWin
          ? 'VICTORY'
          : 'DEFEAT';
    document.getElementById('victory-desc').textContent =
      game.winType === 'BACKLINE_BREACH'
        ? `${winner.name} locked Home Sector + Breached Enemy Back Row!`
        : `${winner.name} locked Home Sector + Dominated Midline Rows 25 & 26!`;

    document.getElementById('vic-p2-name').textContent = game.players[PLAYER.P2].name;
    document.getElementById('vic-p2-tiles').textContent = `${p2V.totalTiles}`;
    document.getElementById('vic-p2-rows').textContent = `${p2V.homeControlled}/${p2V.homeRequired} Home Rows`;

    document.getElementById('vic-p1-name').textContent = game.players[PLAYER.P1].name;
    document.getElementById('vic-p1-tiles').textContent = `${p1V.totalTiles}`;
    document.getElementById('vic-p1-rows').textContent = `${p1V.homeControlled}/${p1V.homeRequired} Home Rows`;

    document.getElementById('victory-quip').textContent = quip ? `"${quip}"` : '';
    this.el.victoryModal.classList.remove('hidden');
  }
}
