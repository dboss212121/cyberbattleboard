/**
 * CyberBattleBoard — Top-Level Application Controller
 * Connects pure headless CyberBattleGame <-> TacticalBoardRenderer <-> HudController <-> AI Loop.
 */

import { CARD_CATEGORY, PHASE, PLAYER, opponentOf } from './core/constants.js';
import { CyberBattleGame } from './core/game.js';
import { computeFlipOnTouchBonus, validateFlipPlacement } from './engine/rules.js';
import { aiChooseRapidUplinkDiscard, aiChooseShieldReaction, aiPlanAction } from './ai/ai.js';
import { AI_PERSONALITIES, pickCommanderLine } from './ai/personalities.js';
import { TacticalBoardRenderer } from './ui/canvasRenderer.js';
import { HudController } from './ui/hud.js';
import { flyCard, getRelativeRect, wait } from './ui/animator.js';
import { sound } from './ui/audio.js';

class CyberBattleApp {
  constructor() {
    this.game = null;
    this.fxLayer = document.getElementById('fx-layer');
    this.hud = new HudController();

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
      busy: false,
    };

    this.renderer = new TacticalBoardRenderer(document.getElementById('tactical-canvas'), {
      onHoverTile: (tile) => this._handleHoverTile(tile),
      onClickTile: (r, c) => this._handleClickTile(r, c),
      onTouchAim: (tile, opts) => this._handleTouchAim(tile, opts),
      onZoomChange: (zoom) => this.hud.updateZoomReadout(zoom),
    });

    this._bindGlobalControls();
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
    if (this.game.mode === 'hotseat') {
      return this.game.phase === PHASE.SHIELD_REACTION && this.game.pendingAction
        ? this.game.pendingAction.defenderId
        : this.game.activePlayerId;
    }
    return this.game.humanSide;
  }

  _isMobileViewport() {
    return window.innerWidth <= 820 || window.matchMedia('(pointer: coarse)').matches;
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

    document.getElementById('btn-launch-game').addEventListener('click', () => this.launchMatch());
    document.getElementById('btn-rematch').addEventListener('click', () => this.launchMatch());
    document.getElementById('btn-victory-lobby').addEventListener('click', () => {
      this.hud.el.victoryModal.classList.add('hidden');
      this.hud.el.lobbyModal.classList.remove('hidden');
    });

    // Top HUD icon buttons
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
    this.hud.renderTileScanner(this.game, tile);
    this._updateBoardPreview();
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
      const res = this.game.resolveRapidUplinkDiscard(card.uid);
      if (res.ok) this._syncUI();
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
      const res = this.game.buyTradingPost(
        this.uiState.pendingMarketOffer.uid,
        this.uiState.sacrificeUids
      );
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
      const res = this.game.buyShield(
        this.uiState.pendingMarketOffer.uid,
        this.uiState.sacrificeUids
      );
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

    const res = this.game.playTechCard(card.uid);
    await this._processActionResult(res);
  }

  async _handleForgeUpgrade(upgradeKey) {
    if (!this.game || this.uiState.busy) return;
    this.uiState.busy = true;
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

      if (defender.isAI) {
        this._syncUI();
        await wait(520);
        const aiShieldUid = aiChooseShieldReaction(this.game, defender, pending);
        this.renderer.setThreatHighlight(null);
        const sRes = this.game.resolveShieldReaction(aiShieldUid);
        await this._processActionResult(sRes);
        return;
      } else {
        // Human defender gets the dramatic interactive Shield Intercept banner!
        sound.playTech();
        this.uiState.busy = false;
        this._syncUI();
        return;
      }
    }

    // 2. Play VFX & Audio & AI Personality Reactions for all resolved events
    await this._playEvents(res.events || []);

    this._syncUI();

    // 3. Check Game Over
    if (this.game.phase === PHASE.GAME_OVER) {
      const viewId = this._getViewPlayerId();
      const humanWon = this.game.winner === viewId;
      sound.playVictory(humanWon);
      const quip =
        this.game.mode === 'ai'
          ? pickCommanderLine(this.lobbyConfig.aiPersonalityId, humanWon ? 'aiLose' : 'aiWin')
          : '';
      if (quip) this.hud.speakCommander(quip);
      await wait(650);
      this.hud.showVictoryModal(this.game, viewId, quip);
      this.uiState.busy = false;
      return;
    }

    // 4. Advance into the next player's turn!
    const turnChanged = (res.events || []).some((e) => e.type === 'turn_changed');
    if (turnChanged) {
      await wait(320);
      await this._beginNextTurn();
    } else {
      this.uiState.busy = false;
      this._syncUI();
    }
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
    await this._playEvents(begin.events);

    // Animate 3D card flying from Deck (or Mobile Intel tab) to Human Hand on draw!
    const drawEv = begin.events.find((e) => e.type === 'draw');
    if (drawEv && drawEv.cards.length > 0 && !active.isAI) {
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
      const viewId = this._getViewPlayerId();
      sound.playVictory(this.game.winner === viewId);
      this.hud.showVictoryModal(this.game, viewId, '');
      this.uiState.busy = false;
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
}

window.addEventListener('DOMContentLoaded', () => {
  window.__cyberBattleApp = new CyberBattleApp();
});
