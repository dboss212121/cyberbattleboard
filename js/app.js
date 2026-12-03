/**
 * CyberBattleBoard — Top-Level Application Controller
 * Connects pure headless CyberBattleGame <-> TacticalBoardRenderer <-> HudController <-> AI Loop.
 */

import { CARD_CATEGORY, PHASE, PLAYER, opponentOf } from './core/constants.js';
import { CyberBattleGame } from './core/game.js';
import { computeFlipOnTouchBonus, validateFlipPlacement } from './engine/rules.js';
import { aiChooseRapidUplinkDiscard, aiChooseShieldReaction, aiPlanAction } from './ai/ai.js';
import { AI_PERSONALITIES, pickCommanderLine } from './ai/personalities.js';
import { PeerBattleClient } from './network/network.js';
import { TacticalBoardRenderer } from './ui/canvasRenderer.js';
import { HudController } from './ui/hud.js';
import { flyCard, getRelativeRect, wait } from './ui/animator.js';
import { sound } from './ui/audio.js';

class CyberBattleApp {
  constructor() {
    this.game = null;
    this.fxLayer = document.getElementById('fx-layer');
    this.hud = new HudController();
    this.net = new PeerBattleClient();
    this.p2pRole = null; // null | 'host' | 'guest'
    this.localSide = PLAYER.P2;
    this._touchTipTimer = null;

    let savedHints = true;
    try {
      const stored = localStorage.getItem('cbb_hints');
      if (stored !== null) savedHints = stored !== '0';
    } catch {
      // ignore
    }

    this.lobbyConfig = {
      mode: 'ai',
      aiPersonalityId: 'vex9',
      humanSide: PLAYER.P2, // Default Teal (P2)
      presetId: 'classic',
    };

    this.uiState = {
      selectedCardUid: null,
      rotation: 0,
      openMarketTab: null, // 'trading' | 'shields' | 'upgrades' | 'intel' | null
      mode: 'idle', // 'idle' | 'trade' | 'buy_shield'
      pendingMarketOffer: null,
      requiredSacrifice: 0,
      sacrificeUids: [],
      hoveredTile: null,
      lockedTile: null, // Touch/mobile precision target lock
      hintsEnabled: savedHints,
      busy: false,
    };

    this.renderer = new TacticalBoardRenderer(document.getElementById('tactical-canvas'), {
      onHoverTile: (tile) => this._handleHoverTile(tile),
      onClickTile: (r, c) => this._handleClickTile(r, c),
      onTouchAim: (tile, opts) => this._handleTouchAim(tile, opts),
      onZoomChange: (zoom) => this.hud.updateZoomReadout(zoom),
    });

    this._bindNetworkEvents();
    this._bindGlobalControls();
    this._syncHintsButton();
    this._checkInviteUrlParam();
    this._startPreviewBackgroundGame();
  }

  /**
   * Initializes a live background match behind the translucent Lobby glass modal
   * so the 50x50 glowing board shines right through on first page load!
   */
  _startPreviewBackgroundGame() {
    this.game = new CyberBattleGame({
      presetId: 'classic',
      mode: 'ai',
      humanSide: PLAYER.P2,
      humanName: 'OPERATOR-01',
      aiPersonalityId: 'vex9',
    });
    this.renderer.setGame(this.game, { flipVertical: false });
    this.hud.configureCommanderHeader(this.game, PLAYER.P2);
    this._syncUI();
  }

  _getViewPlayerId() {
    if (!this.game) return PLAYER.P2;
    if (this.game.mode === 'p2p') {
      return this.localSide;
    }
    if (this.game.mode === 'hotseat') {
      return this.game.phase === PHASE.SHIELD_REACTION && this.game.pendingAction
        ? this.game.pendingAction.defenderId
        : this.game.activePlayerId;
    }
    return this.game.humanSide;
  }

  _isP2PGuest() {
    return this.game?.mode === 'p2p' && this.p2pRole === 'guest';
  }

  _isP2PHost() {
    return this.game?.mode === 'p2p' && this.p2pRole === 'host';
  }

  _isMobileViewport() {
    return window.innerWidth <= 820 || window.matchMedia('(pointer: coarse)').matches;
  }

  _syncHintsButton() {
    const btn = document.getElementById('btn-hints');
    if (!btn) return;
    btn.classList.toggle('is-active', this.uiState.hintsEnabled);
    btn.setAttribute('aria-pressed', String(this.uiState.hintsEnabled));
    btn.title = this.uiState.hintsEnabled
      ? 'On-Board Hover Hints: ON (Click to hide for Advanced Mode)'
      : 'On-Board Hover Hints: OFF (Click to show Landmark & Zone tips)';
    if (!this.uiState.hintsEnabled) {
      const tip = document.getElementById('board-tooltip');
      if (tip) tip.classList.add('hidden');
    }
  }

  _checkInviteUrlParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const joinCode = params.get('join');
      if (joinCode) {
        const input = document.getElementById('input-room-code');
        if (input) input.value = joinCode.toUpperCase().slice(0, 6);
      }
    } catch {
      // ignore
    }
  }

  _showLobbyError(msg) {
    const el = document.getElementById('lobby-error');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  _bindGlobalControls() {
    // Lobby toggles
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.lobbyConfig.mode = btn.dataset.mode;
        document
          .getElementById('ai-selector-row')
          .classList.toggle('hidden', this.lobbyConfig.mode !== 'ai');
      });
    });

    document.querySelectorAll('[data-ai]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-ai]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.lobbyConfig.aiPersonalityId = btn.dataset.ai;
      });
    });

    document.querySelectorAll('[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-side]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.lobbyConfig.humanSide = Number(btn.dataset.side);
      });
    });

    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.lobbyConfig.presetId = btn.dataset.preset;
      });
    });

    document.getElementById('btn-launch-game').addEventListener('click', () => {
      this._cancelP2P();
      this.launchMatch();
    });
    document.getElementById('btn-rematch').addEventListener('click', () => {
      if (this._isP2PHost()) {
        this._startP2PHostMatch(this._lastGuestName || 'OPPONENT');
      } else if (!this._isP2PGuest()) {
        this.launchMatch();
      }
    });
    document.getElementById('btn-victory-lobby').addEventListener('click', () => {
      this._cancelP2P();
      this.hud.el.victoryModal.classList.add('hidden');
      this.hud.el.lobbyModal.classList.remove('hidden');
    });

    // Online P2P Host / Join Controls (Forty-Five PeerJS Flow)
    document.getElementById('btn-host-room').addEventListener('click', () => this._hostOnlineRoom());
    document.getElementById('btn-join-room').addEventListener('click', () => this._joinOnlineRoom());
    document.getElementById('btn-cancel-host').addEventListener('click', () => this._cancelP2P());
    document.getElementById('btn-copy-link').addEventListener('click', () => this._copyInviteLink());

    // Top HUD icon buttons
    const hintsBtn = document.getElementById('btn-hints');
    if (hintsBtn) {
      hintsBtn.addEventListener('click', () => {
        this.uiState.hintsEnabled = !this.uiState.hintsEnabled;
        try {
          localStorage.setItem('cbb_hints', this.uiState.hintsEnabled ? '1' : '0');
        } catch {
          // ignore
        }
        this._syncHintsButton();
        sound.playCardSelect();
      });
    }
    document.getElementById('btn-reset-zoom').addEventListener('click', () => {
      this.renderer.resetView();
      this.hud.updateZoomReadout(1, 'all');
      sound.playCardSelect();
    });
    document.getElementById('btn-rules').addEventListener('click', () => {
      this.hud.el.rulesDrawer.classList.toggle('hidden');
      sound.playCardSelect();
    });
    document.getElementById('btn-close-rules').addEventListener('click', () => {
      this.hud.el.rulesDrawer.classList.add('hidden');
    });
    document.getElementById('btn-mute').addEventListener('click', (e) => {
      const muted = sound.toggleMute();
      e.currentTarget.textContent = muted ? '🔇' : '🔊';
    });
    document.getElementById('btn-menu').addEventListener('click', () => {
      this.hud.el.lobbyModal.classList.toggle('hidden');
    });

    // Market & Mobile Intel tabs
    document.getElementById('tab-trading').addEventListener('click', () => this._toggleMarketTab('trading'));
    document.getElementById('tab-shields').addEventListener('click', () => this._toggleMarketTab('shields'));
    document.getElementById('tab-upgrades').addEventListener('click', () => this._toggleMarketTab('upgrades'));
    const tabIntel = document.getElementById('tab-intel');
    if (tabIntel) {
      tabIntel.addEventListener('click', () => this._toggleMarketTab('intel'));
    }
    document.getElementById('btn-close-market').addEventListener('click', () => {
      this.uiState.openMarketTab = null;
      this._clearSelection();
      this._syncUI();
    });

    // Mobile Camera Sector Jump & Zoom Bar
    document.querySelectorAll('.cam-btn[data-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zone = btn.dataset.zone;
        this.renderer.focusZone(zone);
        this.hud.updateZoomReadout(this.renderer.targetZoom, zone);
        sound.playCardSelect();
      });
    });
    const zoomInBtn = document.getElementById('cam-zoom-in');
    const zoomOutBtn = document.getElementById('cam-zoom-out');
    if (zoomInBtn) {
      zoomInBtn.addEventListener('click', () => {
        this.renderer.stepZoom(1.38);
        sound.playCardSelect();
      });
    }
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener('click', () => {
        this.renderer.stepZoom(0.72);
        sound.playCardSelect();
      });
    }

    // Precision Touch Aim D-Pad & Deploy Controls
    document.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [dvr, dc] = btn.dataset.nudge.split(',').map(Number);
        this._nudgeLockedTile(dvr, dc);
      });
    });
    const aimRotBtn = document.getElementById('btn-aim-rotate');
    const aimDeployBtn = document.getElementById('btn-aim-deploy');
    const aimCancelBtn = document.getElementById('btn-aim-cancel');
    if (aimRotBtn) aimRotBtn.addEventListener('click', () => this._rotatePattern());
    if (aimDeployBtn) {
      aimDeployBtn.addEventListener('click', () => {
        if (this.uiState.lockedTile) {
          this._deployCardAt(this.uiState.lockedTile.r, this.uiState.lockedTile.c);
        }
      });
    }
    if (aimCancelBtn) {
      aimCancelBtn.addEventListener('click', () => {
        this._clearSelection();
        this._syncUI();
      });
    }

    // Contextual action bar buttons
    document.getElementById('btn-rotate').addEventListener('click', () => this._rotatePattern());
    document.getElementById('btn-cancel-selection').addEventListener('click', () => {
      this._clearSelection();
      this._syncUI();
    });
    document.getElementById('btn-confirm-action').addEventListener('click', () => this._handleConfirmButton());
    document.getElementById('btn-pass-turn').addEventListener('click', () => this._handlePassTurn());

    // Shield intercept decline
    document.getElementById('btn-decline-shield').addEventListener('click', () => {
      this._handleHumanShieldChoice(null);
    });

    // Hotseat curtain ready
    document.getElementById('btn-curtain-ready').addEventListener('click', () => {
      this.hud.el.hotseatCurtain.classList.add('hidden');
      this._syncUI();
    });

    // Keyboard shortcuts: R to rotate, Esc to cancel / close
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'r' || e.key === 'R') {
        if (this.uiState.selectedCardUid) this._rotatePattern();
      } else if (e.key === 'Escape') {
        this.hud.el.rulesDrawer.classList.add('hidden');
        this.uiState.openMarketTab = null;
        this._clearSelection();
        this._syncUI();
      }
    });
  }

  async launchMatch() {
    const nameInput = document.getElementById('input-player-name').value.trim() || 'OPERATOR-01';
    const persona = AI_PERSONALITIES[this.lobbyConfig.aiPersonalityId] || AI_PERSONALITIES.vex9;

    this.game = new CyberBattleGame({
      presetId: this.lobbyConfig.presetId,
      mode: this.lobbyConfig.mode,
      humanSide: this.lobbyConfig.humanSide,
      humanName: nameInput,
      opponentName: this.lobbyConfig.mode === 'ai' ? persona.name : 'PLAYER 2',
      aiPersonalityId: this.lobbyConfig.aiPersonalityId,
    });

    this._clearSelection();
    this.uiState.openMarketTab = null;
    this.uiState.busy = false;

    const flipVert =
      this.lobbyConfig.mode === 'ai' && this.lobbyConfig.humanSide === PLAYER.P1;
    this.renderer.setGame(this.game, { flipVertical: flipVert });
    this.hud.updateZoomReadout(1, 'all');

    // Auto-collapse Comms on small mobile screens so the 50x50 board owns the viewport
    if (window.innerWidth <= 820) {
      this.hud.setCommsCollapsed(true);
    }

    this.hud.el.lobbyModal.classList.add('hidden');
    this.hud.el.victoryModal.classList.add('hidden');
    this.hud.el.hotseatCurtain.classList.add('hidden');
    this.hud.configureCommanderHeader(this.game, this._getViewPlayerId());

    if (this.lobbyConfig.mode === 'ai') {
      this.hud.speakCommander(pickCommanderLine(this.lobbyConfig.aiPersonalityId, 'intro'));
    } else {
      this.hud.speakCommander('Local 2-Player Hotseat active. Secure your Home Sector & Midline!');
    }

    await this._beginNextTurn();
  }

  _clearSelection() {
    this.uiState.selectedCardUid = null;
    this.uiState.rotation = 0;
    this.uiState.mode = 'idle';
    this.uiState.pendingMarketOffer = null;
    this.uiState.requiredSacrifice = 0;
    this.uiState.sacrificeUids = [];
    this.uiState.lockedTile = null;
    this.renderer.setHasSelectedFlipCard(false);
    this.renderer.setLockedTile(null);
    this.renderer.setPreview(null);
  }

  _toggleMarketTab(tab) {
    sound.playCardSelect();
    if (this.uiState.openMarketTab === tab) {
      this.uiState.openMarketTab = null;
      if (this.uiState.mode === 'trade' || this.uiState.mode === 'buy_shield') {
        this._clearSelection();
      }
    } else {
      this.uiState.openMarketTab = tab;
    }
    this._syncUI();
  }

  _rotatePattern() {
    this.uiState.rotation = (this.uiState.rotation + 1) % 4;
    sound.playRotate();
    this._updateBoardPreview();
  }

  _syncUI() {
    if (!this.game) return;
    const viewId = this._getViewPlayerId();
    const me = this.game.players[viewId];
    const selCard = this.uiState.selectedCardUid ? me.findHandCard(this.uiState.selectedCardUid) : null;
    this.renderer.setHasSelectedFlipCard(
      Boolean(
        selCard &&
          selCard.category === CARD_CATEGORY.FLIP &&
          this.game.activePlayerId === viewId &&
          !me.isAI &&
          this.game.phase === PHASE.ACTION
      )
    );

    this.hud.configureCommanderHeader(this.game, viewId);
    this.hud.renderTelemetry(this.game, viewId);
    this.hud.renderHand(this.game, viewId, this.uiState, {
      onClickCard: (card, cardEl) => this._handleClickHandCard(card, cardEl),
    });
    this.hud.renderContextBar(this.game, viewId, this.uiState);
    this.hud.renderMarketWindow(this.game, viewId, this.uiState, {
      onSelectTradingOffer: (offer, cost) => this._startMarketSacrifice('trade', offer, cost),
      onSelectShieldOffer: (offer) => this._startMarketSacrifice('buy_shield', offer, 2),
      onForgeUpgrade: (upgradeKey) => this._handleForgeUpgrade(upgradeKey),
    });
    this.hud.renderInterceptBanner(this.game, viewId, {
      onChooseShield: (shieldUid) => this._handleHumanShieldChoice(shieldUid),
    });
    this._updateBoardPreview();
  }

  /* ========================================================================
     Board Hover, Touch Aim-Lock, D-Pad Nudge, & Deployment
     ======================================================================== */

  _handleHoverTile(tile) {
    this.uiState.hoveredTile = tile;
    if (!tile?.sameTile) {
      this.hud.renderTileScanner(this.game, tile);
      this._updateBoardPreview();
    }
    this.hud.renderBoardTooltip(
      this.game,
      tile,
      this._getViewPlayerId(),
      this.uiState.hintsEnabled
    );
    if (tile?.fromTouch) {
      clearTimeout(this._touchTipTimer);
      this._touchTipTimer = setTimeout(() => {
        const tip = document.getElementById('board-tooltip');
        if (tip) tip.classList.add('hidden');
      }, 3800);
    }
  }

  _handleTouchAim(tile, { isDoubleTap = false, isDragging = false } = {}) {
    if (!this.game || this.uiState.busy) return;
    const viewId = this._getViewPlayerId();
    const player = this.game.players[viewId];
    if (this.game.activePlayerId !== viewId || player.isAI || this.game.phase !== PHASE.ACTION) return;
    if (!this.uiState.selectedCardUid) return;

    const card = player.findHandCard(this.uiState.selectedCardUid);
    if (!card || card.category !== CARD_CATEGORY.FLIP) return;

    const sameAsLocked =
      !isDragging &&
      this.uiState.lockedTile &&
      this.uiState.lockedTile.r === tile.r &&
      this.uiState.lockedTile.c === tile.c;

    // Double-tap (or second tap directly on the already-locked valid tile) deploys immediately!
    if ((isDoubleTap || sameAsLocked) && this.uiState.lockedTile) {
      const check = validateFlipPlacement(
        this.game.board,
        player,
        card,
        tile.r,
        tile.c,
        this.uiState.rotation
      );
      if (check.valid) {
        this._deployCardAt(tile.r, tile.c);
        return;
      }
    }

    this.uiState.lockedTile = { r: tile.r, c: tile.c };
    this.uiState.hoveredTile = { r: tile.r, c: tile.c };
    this.renderer.setLockedTile(this.uiState.lockedTile);
    this.hud.renderTileScanner(this.game, tile);
    if (!isDragging) sound.playCardSelect();
    this._updateBoardPreview();
  }

  _nudgeLockedTile(dVisualRow, dCol) {
    if (!this.game || !this.uiState.lockedTile) return;
    const dr = this.renderer.flipVertical ? -dVisualRow : dVisualRow;
    const n = this.game.board.size;
    const r = Math.max(0, Math.min(n - 1, this.uiState.lockedTile.r + dr));
    const c = Math.max(0, Math.min(n - 1, this.uiState.lockedTile.c + dCol));
    this.uiState.lockedTile = { r, c };
    this.uiState.hoveredTile = { r, c };
    this.renderer.setLockedTile(this.uiState.lockedTile);
    this.renderer.ensureTileVisible(r, c);
    this.hud.renderTileScanner(this.game, { r, c });
    sound.playRotate();
    this._updateBoardPreview();
  }

  _updateBoardPreview() {
    const viewId = this._getViewPlayerId();
    const activeTile = this.uiState.lockedTile || this.uiState.hoveredTile;
    if (!this.game || !activeTile || !this.uiState.selectedCardUid) {
      this.renderer.setPreview(null);
      if (this.game) this.hud.renderTouchAimBar(this.game, viewId, this.uiState, null);
      return;
    }
    const player = this.game.players[viewId];
    if (this.game.activePlayerId !== viewId || player.isAI || this.game.phase !== PHASE.ACTION) {
      this.renderer.setPreview(null);
      this.hud.renderTouchAimBar(this.game, viewId, this.uiState, null);
      return;
    }

    const card = player.findHandCard(this.uiState.selectedCardUid);
    if (!card || card.category !== CARD_CATEGORY.FLIP) {
      this.renderer.setPreview(null);
      this.hud.renderTouchAimBar(this.game, viewId, this.uiState, null);
      return;
    }

    const { r, c } = activeTile;
    const check = validateFlipPlacement(this.game.board, player, card, r, c, this.uiState.rotation);
    const chainCells = check.valid
      ? computeFlipOnTouchBonus(this.game.board, card, check.cells, player.id)
      : [];

    this.renderer.setPreview({
      valid: check.valid,
      cells: check.cells,
      chainCells,
      ownerId: player.id,
    });
    this.hud.renderTouchAimBar(this.game, viewId, this.uiState, check);
  }

  async _handleClickTile(r, c) {
    if (!this.game || this.uiState.busy) return;
    const viewId = this._getViewPlayerId();
    const player = this.game.players[viewId];
    if (this.game.activePlayerId !== viewId || player.isAI || this.game.phase !== PHASE.ACTION) return;
    if (!this.uiState.selectedCardUid) return;

    // On mobile-width screens, click uses precision aim-lock + Magnifier Loupe first!
    if (this._isMobileViewport()) {
      this._handleTouchAim({ r, c }, { isDoubleTap: false, isDragging: false });
      return;
    }

    await this._deployCardAt(r, c);
  }

  async _deployCardAt(r, c) {
    if (!this.game || this.uiState.busy) return;
    const viewId = this._getViewPlayerId();
    const player = this.game.players[viewId];
    if (this.game.activePlayerId !== viewId || player.isAI || this.game.phase !== PHASE.ACTION) return;
    if (!this.uiState.selectedCardUid) return;

    const card = player.findHandCard(this.uiState.selectedCardUid);
    if (!card || card.category !== CARD_CATEGORY.FLIP) return;

    const check = validateFlipPlacement(this.game.board, player, card, r, c, this.uiState.rotation);
    if (!check.valid) {
      sound.playError();
      this.hud.el.contextStatus.textContent = `⚠ ${check.reason || 'Invalid placement here'}`;
      return;
    }

    this.uiState.busy = true;
    const cardEl = this.hud.el.selfHand.querySelector(`[data-card-uid="${card.uid}"]`);
    const fromRect = cardEl
      ? getRelativeRect(cardEl, this.fxLayer)
      : getRelativeRect(this.hud.el.selfHand, this.fxLayer);
    const toRect = this.renderer.getTileScreenCenter(r, c);

    const rot = this.uiState.rotation;
    this._clearSelection();
    this.uiState.openMarketTab = null;

    // Launch 3D holographic card onto target tile!
    sound.playCardSelect();
    await flyCard({
      fxLayer: this.fxLayer,
      card,
      fromRect,
      toRect,
      startFaceUp: true,
      endFaceUp: true,
      duration: 360,
      arcLift: 42,
    });

    if (this._isP2PGuest()) {
      this.net.send({ type: 'guest_intent', intent: { action: 'flip', cardUid: card.uid, row: r, col: c, rotation: rot } });
      this._syncUI();
      return;
    }

    const res = this.game.playFlipCard(card.uid, r, c, rot);
    if (!res.ok) {
      sound.playError();
      this.uiState.busy = false;
      this._syncUI();
      return;
    }

    await this._processActionResult(res);
  }

  /* ========================================================================
     Hand Card Selection, Tech, Markets, & Upgrades
     ======================================================================== */

  async _handleClickHandCard(card) {
    if (!this.game || this.uiState.busy) return;
    const viewId = this._getViewPlayerId();
    const player = this.game.players[viewId];
    if (this.game.activePlayerId !== viewId || player.isAI) return;

    // Rapid Uplink Discard phase
    if (this.game.phase === PHASE.RAPID_UPLINK_DISCARD) {
      sound.playCardSelect();
      if (this._isP2PGuest()) {
        this.uiState.busy = true;
        this.net.send({ type: 'guest_intent', intent: { action: 'rapid_uplink_discard', cardUid: card.uid } });
        return;
      }
      const res = this.game.resolveRapidUplinkDiscard(card.uid);
      if (res.ok) {
        if (this._isP2PHost()) this._broadcastP2PState(res.events || []);
        this._syncUI();
      }
      return;
    }

    if (this.game.phase !== PHASE.ACTION) return;

    // Market sacrifice selection mode
    if (this.uiState.mode === 'trade' || this.uiState.mode === 'buy_shield') {
      sound.playCardSelect();
      const idx = this.uiState.sacrificeUids.indexOf(card.uid);
      if (idx >= 0) {
        this.uiState.sacrificeUids.splice(idx, 1);
      } else if (this.uiState.sacrificeUids.length < this.uiState.requiredSacrifice) {
        this.uiState.sacrificeUids.push(card.uid);
      }
      this._syncUI();
      return;
    }

    // Double-click Tech card to activate immediately
    if (this.uiState.selectedCardUid === card.uid) {
      if (card.category === CARD_CATEGORY.TECH) {
        await this._activateSelectedTech(card);
        return;
      }
      this._clearSelection();
      sound.playCardSelect();
      this._syncUI();
      return;
    }

    sound.playCardSelect();
    this.uiState.selectedCardUid = card.uid;
    this.uiState.rotation = 0;
    if (card.category !== CARD_CATEGORY.FLIP) {
      this.uiState.lockedTile = null;
      this.renderer.setLockedTile(null);
    }
    if (this._isMobileViewport() && this.uiState.openMarketTab) {
      this.uiState.openMarketTab = null;
    }
    this._syncUI();
  }

  _startMarketSacrifice(mode, offer, requiredCount) {
    sound.playCardSelect();
    this.uiState.selectedCardUid = null;
    this.uiState.lockedTile = null;
    this.renderer.setLockedTile(null);
    this.uiState.mode = mode;
    this.uiState.pendingMarketOffer = offer;
    this.uiState.requiredSacrifice = requiredCount;
    this.uiState.sacrificeUids = [];
    this.renderer.setPreview(null);
    if (this._isMobileViewport()) {
      this.uiState.openMarketTab = null;
    }
    this._syncUI();
  }

  async _handleConfirmButton() {
    if (!this.game || this.uiState.busy) return;
    const viewId = this._getViewPlayerId();
    const me = this.game.players[viewId];

    if (this.uiState.mode === 'trade' && this.uiState.pendingMarketOffer) {
      this.uiState.busy = true;
      const offerUid = this.uiState.pendingMarketOffer.uid;
      const sacUids = [...this.uiState.sacrificeUids];
      if (this._isP2PGuest()) {
        sound.playMarket();
        this._clearSelection();
        this.uiState.openMarketTab = null;
        this.net.send({ type: 'guest_intent', intent: { action: 'trade', offerUid, sacrificeUids: sacUids } });
        this._syncUI();
        return;
      }
      const res = this.game.buyTradingPost(offerUid, sacUids);
      if (!res.ok) {
        sound.playError();
        this.uiState.busy = false;
        return;
      }
      sound.playMarket();
      this._clearSelection();
      this.uiState.openMarketTab = null;
      await this._processActionResult(res);
      return;
    }

    if (this.uiState.mode === 'buy_shield' && this.uiState.pendingMarketOffer) {
      this.uiState.busy = true;
      const shieldUid = this.uiState.pendingMarketOffer.uid;
      const sacUids = [...this.uiState.sacrificeUids];
      if (this._isP2PGuest()) {
        sound.playShield('minimize');
        this._clearSelection();
        this.uiState.openMarketTab = null;
        this.net.send({ type: 'guest_intent', intent: { action: 'buy_shield', shieldUid, sacrificeUids: sacUids } });
        this._syncUI();
        return;
      }
      const res = this.game.buyShield(shieldUid, sacUids);
      if (!res.ok) {
        sound.playError();
        this.uiState.busy = false;
        return;
      }
      sound.playShield('minimize');
      this._clearSelection();
      this.uiState.openMarketTab = null;
      if (res.consumesAction) {
        await this._processActionResult(res);
      } else {
        // Free action via Shield Accelerator! Stay on player's turn!
        if (this._isP2PHost()) this._broadcastP2PState(res.events || []);
        this.uiState.busy = false;
        this._syncUI();
      }
      return;
    }

    if (this.uiState.selectedCardUid) {
      const card = me.findHandCard(this.uiState.selectedCardUid);
      if (card && card.category === CARD_CATEGORY.TECH) {
        await this._activateSelectedTech(card);
      }
    }
  }

  async _activateSelectedTech(card) {
    this.uiState.busy = true;
    const cardEl = this.hud.el.selfHand.querySelector(`[data-card-uid="${card.uid}"]`);
    const fromRect = cardEl
      ? getRelativeRect(cardEl, this.fxLayer)
      : getRelativeRect(this.hud.el.selfHand, this.fxLayer);
    const toRect = getRelativeRect(this.hud.el.commsDock, this.fxLayer);

    this._clearSelection();
    this.uiState.openMarketTab = null;

    sound.playTech();
    await flyCard({
      fxLayer: this.fxLayer,
      card,
      fromRect,
      toRect,
      startFaceUp: true,
      endFaceUp: true,
      duration: 380,
      arcLift: 36,
    });

    if (this._isP2PGuest()) {
      this.net.send({ type: 'guest_intent', intent: { action: 'tech', cardUid: card.uid } });
      this._syncUI();
      return;
    }

    const res = this.game.playTechCard(card.uid);
    await this._processActionResult(res);
  }

  async _handleForgeUpgrade(upgradeKey) {
    if (!this.game || this.uiState.busy) return;
    this.uiState.busy = true;
    if (this._isP2PGuest()) {
      sound.playUpgrade();
      this._clearSelection();
      this.uiState.openMarketTab = null;
      this.net.send({ type: 'guest_intent', intent: { action: 'upgrade', upgradeKey } });
      this._syncUI();
      return;
    }
    const res = this.game.purchaseUpgrade(upgradeKey);
    if (!res.ok) {
      sound.playError();
      this.uiState.busy = false;
      return;
    }
    sound.playUpgrade();
    this.renderer.triggerUpgradeFlash('#14f1d9');
    this._clearSelection();
    this.uiState.openMarketTab = null;
    await this._processActionResult(res);
  }

  async _handlePassTurn() {
    if (!this.game || this.uiState.busy || this.game.phase !== PHASE.ACTION) return;
    this.uiState.busy = true;
    this._clearSelection();
    this.uiState.openMarketTab = null;
    if (this._isP2PGuest()) {
      sound.playCardDraw();
      this.net.send({ type: 'guest_intent', intent: { action: 'pass' } });
      this._syncUI();
      return;
    }
    const res = this.game.passAndRecharge();
    sound.playCardDraw();
    await this._processActionResult(res);
  }

  /* ========================================================================
     Shield Reaction, Event VFX Playback, & Turn Advancement
     ======================================================================== */

  async _handleHumanShieldChoice(shieldUid) {
    if (!this.game || this.game.phase !== PHASE.SHIELD_REACTION) return;
    this.uiState.busy = true;
    this.renderer.setThreatHighlight(null);
    if (this._isP2PGuest()) {
      this.net.send({ type: 'guest_intent', intent: { action: 'shield_reaction', shieldUid } });
      this._syncUI();
      return;
    }
    const res = this.game.resolveShieldReaction(shieldUid);
    if (!res.ok) {
      this.uiState.busy = false;
      return;
    }
    await this._processActionResult(res);
  }

  async _processActionResult(res) {
    // 1. Check if a Shield Intercept window opened!
    if (this.game.phase === PHASE.SHIELD_REACTION && this.game.pendingAction) {
      const pending = this.game.pendingAction;
      const defender = this.game.players[pending.defenderId];

      if (pending.type === 'flip') {
        this.renderer.setThreatHighlight({
          cells: pending.cells,
          attackerId: pending.attackerId,
        });
      }

      if (this._isP2PHost()) {
        this._broadcastP2PState(res.events || []);
      }

      if (defender.isAI) {
        this._syncUI();
        await wait(520);
        const aiShieldUid = aiChooseShieldReaction(this.game, defender, pending);
        this.renderer.setThreatHighlight(null);
        const sRes = this.game.resolveShieldReaction(aiShieldUid);
        await this._processActionResult(sRes);
        return;
      } else {
        // Human defender (or P2P remote player) gets the interactive Shield Intercept window!
        sound.playTech();
        this.uiState.busy = false;
        this._syncUI();
        return;
      }
    }

    // 2. Broadcast authoritative snapshot + events if P2P Host
    if (this._isP2PHost()) {
      this._broadcastP2PState(res.events || []);
    }

    // 3. Play VFX & Audio & AI Personality Reactions for all resolved events
    await this._playEvents(res.events || []);

    this._syncUI();

    // 4. Check Game Over
    if (this.game.phase === PHASE.GAME_OVER) {
      this._showEndScreen();
      return;
    }

    // 5. Advance into the next player's turn (or continue AI turn after Quick-Cast Free Tech!)
    const turnChanged = (res.events || []).some((e) => e.type === 'turn_changed');
    if (turnChanged) {
      await wait(320);
      await this._beginNextTurn();
    } else {
      const active = this.game.getActivePlayer();
      if (active.isAI && this.game.phase === PHASE.ACTION) {
        await wait(420);
        await this._runAITurn(active);
      } else {
        this.uiState.busy = false;
        this._syncUI();
      }
    }
  }

  _showEndScreen() {
    const viewId = this._getViewPlayerId();
    const humanWon = this.game.winner === viewId;
    sound.playVictory(humanWon);
    const quip =
      this.game.mode === 'ai'
        ? pickCommanderLine(this.lobbyConfig.aiPersonalityId, humanWon ? 'aiLose' : 'aiWin')
        : '';
    if (quip) this.hud.speakCommander(quip);
    const rematchBtn = document.getElementById('btn-rematch');
    const waitMsg = document.getElementById('victory-wait');
    if (rematchBtn) rematchBtn.classList.toggle('hidden', this._isP2PGuest());
    if (waitMsg) waitMsg.classList.toggle('hidden', !this._isP2PGuest());
    setTimeout(() => {
      this.hud.showVictoryModal(this.game, viewId, quip);
    }, 550);
    this.uiState.busy = false;
  }

  async _playEvents(events) {
    const aiId =
      this.game.mode === 'ai' ? opponentOf(this.game.humanSide) : null;
    const personaId = this.lobbyConfig.aiPersonalityId;

    for (const ev of events) {
      if (ev.type === 'shield_triggered') {
        sound.playShield(ev.shield.effect);
        this.renderer.triggerShieldFX(
          ev.shield.effect,
          ev.anchorRow,
          ev.anchorCol,
          ev.newAnchorRow,
          ev.newAnchorCol
        );
        if (aiId) {
          this.hud.speakCommander(
            pickCommanderLine(personaId, ev.defenderId === aiId ? 'aiShieldUse' : 'playerShielded')
          );
        }
        await wait(340);
      } else if (ev.type === 'flip_resolved') {
        if (ev.card.pattern === 'railgun') {
          sound.playRailgun();
          this.renderer.triggerRailgunBeam(ev.row, ev.col, ev.rotation, ev.effectiveOwnerId);
        } else {
          sound.playFlipImpact(ev.totalFlipped);
        }

        this.renderer.triggerFlipWave(ev.flipped, ev.effectiveOwnerId, ev.row, ev.col);

        if (ev.triggeredRelays?.length) {
          sound.playRelayCascade();
          for (const rel of ev.triggeredRelays) {
            this.renderer.triggerRelayCascade(rel.r, rel.c, ev.effectiveOwnerId);
          }
        }

        // AI reactive personality triggers
        if (aiId) {
          if (ev.effectiveOwnerId === aiId) {
            if (ev.card.pattern === 'railgun') {
              this.hud.speakCommander(pickCommanderLine(personaId, 'aiRailgun'));
            } else if (ev.card.pattern === 'spy') {
              this.hud.speakCommander(pickCommanderLine(personaId, 'aiSpy'));
            } else if (ev.triggeredRelays?.length) {
              this.hud.speakCommander(pickCommanderLine(personaId, 'aiRelay'));
            } else if (ev.totalFlipped >= 9) {
              this.hud.speakCommander(pickCommanderLine(personaId, 'aiFlipBig'));
            }
          } else if (ev.enemyTilesFlipped >= 6 || ev.totalFlipped >= 18) {
            this.hud.speakCommander(pickCommanderLine(personaId, 'playerBigHit'));
          }
        }
        await wait(280);
      } else if (ev.type === 'tech_resolved') {
        sound.playTech();
        if (aiId && ev.casterId === aiId) {
          this.hud.speakCommander(pickCommanderLine(personaId, 'aiTech'));
        }
        await wait(240);
      } else if (ev.type === 'trading_post_buy') {
        sound.playMarket();
        if (aiId && ev.playerId === aiId) {
          this.hud.speakCommander(pickCommanderLine(personaId, 'aiTrade'));
        }
      } else if (ev.type === 'upgrade_forged') {
        sound.playUpgrade();
        this.renderer.triggerUpgradeFlash(
          ev.playerId === PLAYER.P1 ? '#c084fc' : '#14f1d9'
        );
        if (aiId && ev.playerId === aiId) {
          this.hud.speakCommander(pickCommanderLine(personaId, 'aiUpgrade'));
        }
      } else if (ev.type === 'virus_growth') {
        this.renderer.triggerFlipWave(
          ev.tiles,
          ev.playerId,
          ev.tiles[0].r,
          ev.tiles[0].c
        );
      }
    }

    // Check close-to-victory AI tension banter
    if (aiId && this.game.phase !== PHASE.GAME_OVER) {
      const humanVic = this.game.victory.players[this.game.humanSide];
      const aiVic = this.game.victory.players[aiId];
      if (humanVic.cond1Met && !humanVic.cond2Met && Math.random() < 0.35) {
        this.hud.speakCommander(pickCommanderLine(personaId, 'playerCloseToWin'));
      } else if (aiVic.cond1Met && !aiVic.cond2Met && Math.random() < 0.35) {
        this.hud.speakCommander(pickCommanderLine(personaId, 'aiCloseToWin'));
      }
    }
  }

  /* ========================================================================
     Turn Start & Autonomous AI Turn Execution
     ======================================================================== */

  async _beginNextTurn() {
    if (!this.game || this.game.phase === PHASE.GAME_OVER) {
      this.uiState.busy = false;
      return;
    }

    this.uiState.busy = true;
    const active = this.game.getActivePlayer();

    // Hotseat privacy handoff between human players
    if (this.game.mode === 'hotseat' && this.game.turnNumber > 0) {
      this.hud.el.curtainTitle.textContent = `PASS CONTROLS TO ${active.name.toUpperCase()} (${active.meta.colorName.toUpperCase()})`;
      this.hud.el.hotseatCurtain.classList.remove('hidden');
    }

    const begin = this.game.beginTurn();
    if (this._isP2PHost()) {
      this._broadcastP2PState(begin.events || []);
    }
    await this._playEvents(begin.events);

    // Animate 3D card flying from Deck (or Mobile Intel tab) to Local Human Hand on draw!
    const drawEv = begin.events.find((e) => e.type === 'draw');
    if (drawEv && drawEv.cards.length > 0 && !active.isAI && active.id === this._getViewPlayerId()) {
      const deckRect = getRelativeRect(this.hud.el.deckStack, this.fxLayer);
      const fromRect =
        deckRect.width > 4
          ? deckRect
          : getRelativeRect(this.hud.el.tabIntel || this.hud.el.tabTrading, this.fxLayer);
      const toRect = getRelativeRect(this.hud.el.selfHand, this.fxLayer);
      for (const c of drawEv.cards) {
        sound.playCardDraw();
        await flyCard({
          fxLayer: this.fxLayer,
          card: c,
          fromRect,
          toRect,
          startFaceUp: false,
          endFaceUp: true,
          duration: 340,
          arcLift: 28,
        });
      }
    }

    this._syncUI();

    if (this.game.phase === PHASE.GAME_OVER) {
      this._showEndScreen();
      return;
    }

    if (begin.autoSkippedTurn) {
      await wait(650);
      await this._beginNextTurn();
      return;
    }

    if (active.isAI) {
      await this._runAITurn(active);
    } else {
      this.uiState.busy = false;
      this._syncUI();
    }
  }

  async _runAITurn(aiPlayer) {
    this._syncUI();
    await wait(520);

    // Handle Rapid Uplink Discard for AI
    if (this.game.phase === PHASE.RAPID_UPLINK_DISCARD) {
      const dropUid = aiChooseRapidUplinkDiscard(this.game, aiPlayer);
      this.game.resolveRapidUplinkDiscard(dropUid);
      this._syncUI();
      await wait(240);
    }

    const plan = aiPlanAction(this.game, aiPlayer);

    if (plan.type === 'flip') {
      const card = aiPlayer.findHandCard(plan.cardUid);
      // Laser lock-on + 3D card flight from AI Comms to target board coordinate!
      this.renderer.triggerTargetLock(plan.row, plan.col, aiPlayer.id);
      const fromRect = getRelativeRect(this.hud.el.commsDock, this.fxLayer);
      const toRect = this.renderer.getTileScreenCenter(plan.row, plan.col);
      sound.playCardDraw();
      await flyCard({
        fxLayer: this.fxLayer,
        card,
        fromRect,
        toRect,
        startFaceUp: false,
        endFaceUp: true,
        duration: 460,
        arcLift: 36,
      });

      const res = this.game.playFlipCard(plan.cardUid, plan.row, plan.col, plan.rotation);
      await this._processActionResult(res);
      return;
    }

    if (plan.type === 'tech') {
      const card = aiPlayer.findHandCard(plan.cardUid);
      const fromRect = getRelativeRect(this.hud.el.commsDock, this.fxLayer);
      const toRect = getRelativeRect(this.hud.el.selfHand, this.fxLayer);
      sound.playTech();
      await flyCard({
        fxLayer: this.fxLayer,
        card,
        fromRect,
        toRect,
        startFaceUp: false,
        endFaceUp: true,
        duration: 440,
        arcLift: 32,
      });

      const res = this.game.playTechCard(plan.cardUid);
      await this._processActionResult(res);
      return;
    }

    if (plan.type === 'trade') {
      const res = this.game.buyTradingPost(plan.offerUid, plan.sacrificeUids);
      await this._processActionResult(res);
      return;
    }

    if (plan.type === 'buy_shield') {
      const res = this.game.buyShield(plan.shieldUid, plan.sacrificeUids);
      if (res.ok && !res.consumesAction && this.game.activePlayerId === aiPlayer.id) {
        // Free Shield Accelerator action — follow up with primary AI action!
        sound.playShield('minimize');
        this._syncUI();
        await wait(360);
        await this._runAITurn(aiPlayer);
        return;
      }
      await this._processActionResult(res);
      return;
    }

    if (plan.type === 'upgrade') {
      const res = this.game.purchaseUpgrade(plan.upgradeKey);
      await this._processActionResult(res);
      return;
    }

    const res = this.game.passAndRecharge();
    await this._processActionResult(res);
  }

  /* ========================================================================
     PeerJS Online P2P Multiplayer (Forty-Five Style Room Codes & Invite Links)
     ======================================================================== */

  _bindNetworkEvents() {
    this.net.on('onReady', (code) => {
      this._showLobbyError('');
      const waiting = document.getElementById('host-waiting');
      const codeEl = document.getElementById('waiting-code');
      if (codeEl) codeEl.textContent = code;
      if (waiting) waiting.classList.remove('hidden');
      sound.playCardSelect();
    });

    this.net.on('onConnected', () => {
      this._showLobbyError('');
      if (this.p2pRole === 'guest') {
        const guestName = document.getElementById('input-player-name').value.trim() || 'GUEST-02';
        this.net.send({ type: 'hello', name: guestName });
      }
    });

    this.net.on('onMessage', async (msg) => {
      if (!msg || !msg.type) return;

      if (this.p2pRole === 'host') {
        if (msg.type === 'hello') {
          this._lastGuestName = String(msg.name || 'OPPONENT').slice(0, 18);
          await this._startP2PHostMatch(this._lastGuestName);
        } else if (msg.type === 'guest_intent') {
          await this._handleHostReceiveIntent(msg.intent);
        }
      } else if (this.p2pRole === 'guest') {
        if (msg.type === 'start_match') {
          this._startP2PGuestMatch(msg);
        } else if (msg.type === 'state_sync') {
          await this._handleGuestSync(msg);
        }
      }
    });

    this.net.on('onDisconnected', () => {
      if (this.p2pRole) {
        this.hud.speakCommander('Peer connection lost. Opponent disconnected from the grid.');
        this._showLobbyError('Opponent disconnected from the online room.');
        this.p2pRole = null;
        this.uiState.busy = false;
      }
    });

    this.net.on('onError', (errMsg) => {
      this._showLobbyError(errMsg || 'Online connection failed.');
      const waiting = document.getElementById('host-waiting');
      if (waiting) waiting.classList.add('hidden');
      this.p2pRole = null;
    });
  }

  _hostOnlineRoom() {
    this._showLobbyError('');
    try {
      this.p2pRole = 'host';
      this.net.hostRoom();
    } catch (err) {
      this.p2pRole = null;
      this._showLobbyError(err.message || 'Could not initialize PeerJS host.');
    }
  }

  _joinOnlineRoom() {
    this._showLobbyError('');
    const codeInput = document.getElementById('input-room-code');
    const code = codeInput ? codeInput.value.trim().toUpperCase() : '';
    if (code.length < 4) {
      this._showLobbyError('Enter the 5-character Room Code from your friend.');
      return;
    }
    try {
      this.p2pRole = 'guest';
      this._showLobbyError(`Connecting to room ${code}…`);
      this.net.joinRoom(code);
    } catch (err) {
      this.p2pRole = null;
      this._showLobbyError(err.message || 'Could not join room.');
    }
  }

  async _copyInviteLink() {
    const code = this.net.roomCode;
    if (!code) return;
    const url = `${window.location.origin}${window.location.pathname}?join=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      const btn = document.getElementById('btn-copy-link');
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = '✓ Link Copied!';
        setTimeout(() => {
          btn.textContent = orig;
        }, 1800);
      }
    } catch {
      this._showLobbyError(`Share this URL: ${url}`);
    }
  }

  _cancelP2P() {
    this.net.destroy();
    this.p2pRole = null;
    const waiting = document.getElementById('host-waiting');
    if (waiting) waiting.classList.add('hidden');
    this._showLobbyError('');
  }

  async _startP2PHostMatch(guestName) {
    const hostName = document.getElementById('input-player-name').value.trim() || 'HOST-01';
    const hostSide = this.lobbyConfig.humanSide;
    const guestSide = opponentOf(hostSide);
    this.localSide = hostSide;

    this.game = new CyberBattleGame({
      presetId: this.lobbyConfig.presetId,
      mode: 'p2p',
      humanSide: hostSide,
      humanName: hostName,
      opponentName: guestName,
    });

    this._clearSelection();
    this.uiState.openMarketTab = null;
    this.uiState.busy = false;

    this.renderer.setGame(this.game, { flipVertical: hostSide === PLAYER.P1 });
    this.hud.updateZoomReadout(1, 'all');
    if (window.innerWidth <= 820) this.hud.setCommsCollapsed(true);

    document.getElementById('host-waiting')?.classList.add('hidden');
    this.hud.el.lobbyModal.classList.add('hidden');
    this.hud.el.victoryModal.classList.add('hidden');
    this.hud.el.hotseatCurtain.classList.add('hidden');

    // Begin Turn 1 on Host and push initial authoritative match state to Guest
    const begin = this.game.beginTurn();
    this.net.send({
      type: 'start_match',
      guestSide,
      presetId: this.lobbyConfig.presetId,
      snapshot: this.game.exportSnapshot(),
      events: begin.events || [],
    });

    this.hud.configureCommanderHeader(this.game, this.localSide);
    this.hud.speakCommander(`P2P Uplink live vs ${guestName}! Room ${this.net.roomCode}`);
    this._syncUI();
  }

  _startP2PGuestMatch(msg) {
    this.localSide = msg.guestSide;
    this.game = new CyberBattleGame({
      presetId: msg.presetId || 'classic',
      mode: 'p2p',
      humanSide: this.localSide,
    });
    this.game.importSnapshot(msg.snapshot);

    this._clearSelection();
    this.uiState.openMarketTab = null;
    this.uiState.busy = false;

    this.renderer.setGame(this.game, { flipVertical: this.localSide === PLAYER.P1 });
    this.hud.updateZoomReadout(1, 'all');
    if (window.innerWidth <= 820) this.hud.setCommsCollapsed(true);

    this.hud.el.lobbyModal.classList.add('hidden');
    this.hud.el.victoryModal.classList.add('hidden');
    this.hud.el.hotseatCurtain.classList.add('hidden');
    this._showLobbyError('');

    const opp = this.game.getOpponent(this.localSide);
    this.hud.configureCommanderHeader(this.game, this.localSide);
    this.hud.speakCommander(`Connected P2P vs ${opp.name}! Your faction: ${this.game.players[this.localSide].meta.colorName}.`);
    this._syncUI();
  }

  _broadcastP2PState(events = []) {
    if (!this._isP2PHost() || !this.net.isConnected()) return;
    this.net.send({
      type: 'state_sync',
      snapshot: this.game.exportSnapshot(),
      events,
    });
  }

  async _handleHostReceiveIntent(intent) {
    if (!this.game || !intent) return;
    const guestSide = opponentOf(this.localSide);

    // Validate authority: Guest may only act on their turn OR during their own Shield Intercept!
    if (intent.action === 'shield_reaction') {
      if (this.game.phase !== PHASE.SHIELD_REACTION || this.game.pendingAction?.defenderId !== guestSide) {
        return;
      }
      this.renderer.setThreatHighlight(null);
      const res = this.game.resolveShieldReaction(intent.shieldUid || null);
      if (res.ok) await this._processActionResult(res);
      return;
    }

    if (this.game.activePlayerId !== guestSide) return;

    if (intent.action === 'rapid_uplink_discard') {
      const res = this.game.resolveRapidUplinkDiscard(intent.cardUid);
      if (res.ok) {
        this._broadcastP2PState(res.events || []);
        this._syncUI();
      }
      return;
    }

    let res = null;
    if (intent.action === 'flip') {
      res = this.game.playFlipCard(intent.cardUid, intent.row, intent.col, intent.rotation);
    } else if (intent.action === 'tech') {
      res = this.game.playTechCard(intent.cardUid);
    } else if (intent.action === 'trade') {
      res = this.game.buyTradingPost(intent.offerUid, intent.sacrificeUids);
    } else if (intent.action === 'buy_shield') {
      res = this.game.buyShield(intent.shieldUid, intent.sacrificeUids);
      if (res.ok && !res.consumesAction) {
        this._broadcastP2PState(res.events || []);
        this._syncUI();
        return;
      }
    } else if (intent.action === 'upgrade') {
      res = this.game.purchaseUpgrade(intent.upgradeKey);
    } else if (intent.action === 'pass') {
      res = this.game.passAndRecharge();
    }

    if (res && res.ok) {
      await this._processActionResult(res);
    }
  }

  async _handleGuestSync(msg) {
    if (!this.game || !msg.snapshot) return;
    this.game.importSnapshot(msg.snapshot);

    if (this.game.phase === PHASE.SHIELD_REACTION && this.game.pendingAction) {
      if (this.game.pendingAction.type === 'flip') {
        this.renderer.setThreatHighlight({
          cells: this.game.pendingAction.cells,
          attackerId: this.game.pendingAction.attackerId,
        });
      }
      if (this.game.pendingAction.defenderId === this.localSide) {
        sound.playTech();
      }
    } else {
      this.renderer.setThreatHighlight(null);
    }

    if (msg.events?.length) {
      await this._playEvents(msg.events);
    }

    this.uiState.busy = false;
    this._syncUI();

    if (this.game.phase === PHASE.GAME_OVER) {
      this._showEndScreen();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__cyberBattleApp = new CyberBattleApp();
});
