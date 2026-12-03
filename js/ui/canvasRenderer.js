/**
 * CyberBattleBoard — High-DPI 60fps Holographic Board Canvas Renderer
 * Completely decoupled from game rules: consumes board state + emits hover/click events.
 */

import { LANDMARK, PLAYER, PLAYER_META } from '../core/constants.js';
import { generateDiamondBurst } from '../engine/patterns.js';

export class TacticalBoardRenderer {
  constructor(canvas, { onHoverTile, onClickTile, onTouchAim, onZoomChange } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHoverTile = onHoverTile || (() => {});
    this.onClickTile = onClickTile || (() => {});
    this.onTouchAim = onTouchAim || (() => {});
    this.onZoomChange = onZoomChange || (() => {});

    this.game = null;
    this.flipVertical = false; // If true, Row 1 sits at bottom (when human plays Purple P1)

    // Camera pan/zoom state (with smooth animated targets)
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.targetZoom = 1;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.maxZoom = 5.5;

    // Multi-touch & mouse pointer tracking
    this._dragging = false;
    this._dragStart = { x: 0, y: 0, panX: 0, panY: 0 };
    this._activePointers = new Map();
    this._pinchState = null;
    this._touchGesture = null; // { id, startX, startY, panX, panY, mode: 'tap'|'pan'|'aim', moved }
    this._lastTapInfo = { time: 0, x: 0, y: 0, r: -1, c: -1 };
    this.isTouchAiming = false;
    this.hasSelectedFlipCard = false;

    // Layout metrics computed on resize
    this.cssW = 800;
    this.cssH = 600;
    this.boardRect = { x: 0, y: 0, size: 500, cell: 10 };

    // Interactive preview & mobile target-lock state
    this.hoverTile = null; // { r, c }
    this.lockedTile = null; // { r, c } for touch precision aim + magnifier loupe
    this.preview = null; // { valid, cells, chainCells, relayPreview, ownerId }
    this.threatHighlight = null; // { cells, attackerId } during Shield Intercept!

    // Active 60fps VFX queues
    this.tileFlashes = new Map(); // cellIdx -> { start, duration, color, scale }
    this.beams = []; // Railgun beams
    this.shockwaves = []; // Relay diamond waves & circular pulses
    this.shieldFx = []; // Cancel/Minimize domes, Deflect vectors, Reflect waves
    this.targetLocks = []; // AI lock-on reticles
    this.particles = []; // Neon sparks
    this.scanSweep = null; // Upgrade flash sweep
    this.shakeAmp = 0;

    this._rafId = null;
    this._bindEvents();
    this.resize();
    this._startLoop();
  }

  setGame(game, { flipVertical = false } = {}) {
    this.game = game;
    this.flipVertical = flipVertical;
    this.preview = null;
    this.lockedTile = null;
    this.threatHighlight = null;
    this.tileFlashes.clear();
    this.beams = [];
    this.shockwaves = [];
    this.shieldFx = [];
    this.particles = [];
    this.resetView(true);
    this.resize();
  }

  setPreview(preview) {
    this.preview = preview;
  }

  setLockedTile(tile) {
    this.lockedTile = tile;
  }

  setHasSelectedFlipCard(flag) {
    this.hasSelectedFlipCard = Boolean(flag);
  }

  setThreatHighlight(highlight) {
    this.threatHighlight = highlight;
  }

  resetView(immediate = false) {
    this.targetZoom = 1;
    this.targetPanX = 0;
    this.targetPanY = 0;
    if (immediate) {
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
    }
    this.onZoomChange(this.targetZoom);
  }

  stepZoom(factor) {
    const next = Math.max(1, Math.min(this.maxZoom, this.targetZoom * factor));
    const ratio = next / this.targetZoom;
    this.targetZoom = next;
    if (next <= 1.04) {
      this.targetZoom = 1;
      this.targetPanX = 0;
      this.targetPanY = 0;
    } else {
      this.targetPanX *= ratio;
      this.targetPanY *= ratio;
      this._clampTargetPan();
    }
    this.onZoomChange(this.targetZoom);
  }

  /**
   * Smoothly glides & zooms camera directly to a strategic sector on the 50x50 board.
   * Ideal for mobile one-tap navigation: 'home' | 'mid' | 'enemy' | 'all'
   */
  focusZone(zone) {
    if (!this.game || zone === 'all') {
      this.resetView(false);
      return;
    }
    const n = this.game.board.size;
    const desiredZoom = n >= 40 ? (this.cssW < 640 ? 2.75 : 2.2) : 1.85;
    let targetVisualRow = n * 0.5;
    if (zone === 'home') {
      targetVisualRow = n * 0.85; // Player's home sector is always oriented at the bottom
    } else if (zone === 'enemy') {
      targetVisualRow = n * 0.14;
    } else if (zone === 'mid') {
      targetVisualRow = n * 0.5;
    }

    this.targetZoom = Math.min(this.maxZoom, desiredZoom);
    const zoomedSize = this.boardRect.size * this.targetZoom;
    const normOffsetY = (targetVisualRow / n - 0.5) * zoomedSize;
    this.targetPanX = 0;
    this.targetPanY = -normOffsetY;
    this._clampTargetPan();
    this.onZoomChange(this.targetZoom);
  }

  /**
   * Keeps a specific tile comfortably in view when nudging with the mobile D-pad while zoomed in.
   */
  ensureTileVisible(r, c) {
    if (!this.game || this.targetZoom <= 1.05) return;
    const n = this.game.board.size;
    const vr = this._toVisualRow(r);
    const zoomedSize = this.boardRect.size * this.targetZoom;
    const cx = this.boardRect.x + this.boardRect.size / 2;
    const cy = this.boardRect.y + this.boardRect.size / 2;
    const tx = cx - zoomedSize / 2 + this.targetPanX + ((c + 0.5) / n) * zoomedSize;
    const ty = cy - zoomedSize / 2 + this.targetPanY + ((vr + 0.5) / n) * zoomedSize;

    const marginX = 48;
    const marginTop = 108;
    const marginBot = 210;
    if (tx < marginX) this.targetPanX += marginX - tx;
    else if (tx > this.cssW - marginX) this.targetPanX -= tx - (this.cssW - marginX);

    if (ty < marginTop) this.targetPanY += marginTop - ty;
    else if (ty > this.cssH - marginBot) this.targetPanY -= ty - (this.cssH - marginBot);

    this._clampTargetPan();
  }

  zoomToScreenPoint(clientX, clientY, nextZoom) {
    const clamped = Math.max(1, Math.min(this.maxZoom, nextZoom));
    const rect = this.canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const cx = this.boardRect.x + this.boardRect.size / 2 + this.targetPanX;
    const cy = this.boardRect.y + this.boardRect.size / 2 + this.targetPanY;
    const ratio = clamped / this.targetZoom;
    this.targetPanX -= (mx - cx) * (ratio - 1);
    this.targetPanY -= (my - cy) * (ratio - 1);
    this.targetZoom = clamped;
    if (this.targetZoom <= 1.02) {
      this.targetZoom = 1;
      this.targetPanX = 0;
      this.targetPanY = 0;
    } else {
      this._clampTargetPan();
    }
    this.onZoomChange(this.targetZoom);
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssW = Math.max(280, rect.width);
    this.cssH = Math.max(280, rect.height);
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._computeBaseBoardRect();
    this._clampTargetPan();
    this._clampPan();
  }

  _computeBaseBoardRect() {
    const n = this.game ? this.game.board.size : 50;
    const isPhone = this.cssW <= 820;
    const isShortLandscape = this.cssH <= 540;

    let padTop = 78;
    let padBottom = 196;
    let padSides = 72;

    if (isShortLandscape) {
      padTop = 52;
      padBottom = 132;
      padSides = 16;
    } else if (isPhone) {
      // Maximize horizontal screen width on portrait phones cleanly below HUD/Camera bar & above hand
      padTop = 124;
      padBottom = 176;
      padSides = 16;
    } else if (this.cssW < 1040) {
      padTop = 74;
      padBottom = 188;
      padSides = 36;
    }

    const availW = Math.max(220, this.cssW - padSides * 2);
    const availH = Math.max(220, this.cssH - padTop - padBottom);
    const baseSize = Math.floor(Math.min(availW, availH));
    const cell = baseSize / n;
    const x = Math.round((this.cssW - baseSize) / 2);
    const y = Math.round(padTop + (availH - baseSize) / 2);
    this.boardRect = { x, y, size: baseSize, cell };
  }

  /**
   * Maps canonical board row (0..n-1) to visual row (0..n-1).
   */
  _toVisualRow(r) {
    if (!this.game) return r;
    return this.flipVertical ? this.game.board.size - 1 - r : r;
  }

  _toCanonicalRow(vr) {
    if (!this.game) return vr;
    return this.flipVertical ? this.game.board.size - 1 - vr : vr;
  }

  /**
   * Returns viewport-relative pixel center of tile (r, c) for 3D flying cards.
   */
  getTileScreenCenter(r, c) {
    const { x, y, cell } = this._getTransformedRect();
    const vr = this._toVisualRow(r);
    const canvasRect = this.canvas.getBoundingClientRect();
    return {
      cx: canvasRect.left + x + (c + 0.5) * cell,
      cy: canvasRect.top + y + (vr + 0.5) * cell,
      width: Math.max(58, cell * 3.5),
      height: Math.max(82, cell * 4.9),
    };
  }

  _getTransformedRect() {
    const cx = this.boardRect.x + this.boardRect.size / 2;
    const cy = this.boardRect.y + this.boardRect.size / 2;
    const size = this.boardRect.size * this.zoom;
    const n = this.game ? this.game.board.size : 50;
    return {
      x: cx - size / 2 + this.panX,
      y: cy - size / 2 + this.panY,
      size,
      cell: size / n,
    };
  }

  _screenToTile(clientX, clientY) {
    if (!this.game) return null;
    const rect = this.canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const tr = this._getTransformedRect();
    if (mx < tr.x || mx >= tr.x + tr.size || my < tr.y || my >= tr.y + tr.size) {
      return null;
    }
    const c = Math.floor((mx - tr.x) / tr.cell);
    const vr = Math.floor((my - tr.y) / tr.cell);
    const r = this._toCanonicalRow(vr);
    if (!this.game.board.inBounds(r, c)) return null;
    return { r, c };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.resize());
    }

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      // Touch pointer handling: supports 2-finger pinch-zoom, 1-finger pan, & precision aim-drag!
      if (e.pointerType === 'touch') {
        e.preventDefault();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this._activePointers.size === 2) {
          this._touchGesture = null;
          this.isTouchAiming = false;
          const pts = Array.from(this._activePointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          this._pinchState = {
            startDist: Math.max(12, dist),
            startZoom: this.zoom,
            startPanX: this.panX,
            startPanY: this.panY,
            startMidX: midX,
            startMidY: midY,
          };
          return;
        }

        if (this._activePointers.size === 1) {
          const tile = this._screenToTile(e.clientX, e.clientY);
          // Decide whether dragging slides the precision aim-loupe or pans the zoomed board
          const startOnLocked =
            this.hasSelectedFlipCard &&
            this.lockedTile &&
            tile &&
            Math.abs(tile.r - this.lockedTile.r) <= 3 &&
            Math.abs(tile.c - this.lockedTile.c) <= 3;

          const preferAimDrag =
            this.hasSelectedFlipCard && (this.zoom <= 1.08 || startOnLocked);

          this._touchGesture = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            panX: this.panX,
            panY: this.panY,
            preferAimDrag,
            mode: 'tap',
            moved: false,
          };
        }
        return;
      }

      // Desktop mouse handling
      if (e.button === 1 || e.button === 2 || e.shiftKey) {
        this._dragging = true;
        this._dragStart = { x: e.clientX, y: e.clientY, panX: this.panX, panY: this.panY };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button === 0) {
        const tile = this._screenToTile(e.clientX, e.clientY);
        if (tile) this.onClickTile(tile.r, tile.c);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (!this._activePointers.has(e.pointerId)) return;
        this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // 2-Finger Pinch-to-Zoom + Pan
        if (this._activePointers.size === 2 && this._pinchState) {
          const pts = Array.from(this._activePointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;

          const scale = dist / this._pinchState.startDist;
          const nextZoom = Math.max(1, Math.min(this.maxZoom, this._pinchState.startZoom * scale));

          const rect = this.canvas.getBoundingClientRect();
          const cx = this.boardRect.x + this.boardRect.size / 2;
          const cy = this.boardRect.y + this.boardRect.size / 2;
          const relMidX = this._pinchState.startMidX - rect.left - (cx + this._pinchState.startPanX);
          const relMidY = this._pinchState.startMidY - rect.top - (cy + this._pinchState.startPanY);
          const zoomRatio = nextZoom / this._pinchState.startZoom;

          this.zoom = nextZoom;
          this.targetZoom = nextZoom;
          this.panX =
            this._pinchState.startPanX +
            (midX - this._pinchState.startMidX) -
            relMidX * (zoomRatio - 1);
          this.panY =
            this._pinchState.startPanY +
            (midY - this._pinchState.startMidY) -
            relMidY * (zoomRatio - 1);

          if (this.zoom <= 1.02) {
            this.zoom = 1;
            this.targetZoom = 1;
            this.panX = 0;
            this.panY = 0;
          } else {
            this._clampPan();
          }
          this.targetPanX = this.panX;
          this.targetPanY = this.panY;
          this.onZoomChange(this.zoom);
          return;
        }

        // 1-Finger Pan or Precision Aim-Drag
        if (this._touchGesture && this._touchGesture.id === e.pointerId) {
          const dx = e.clientX - this._touchGesture.startX;
          const dy = e.clientY - this._touchGesture.startY;
          if (!this._touchGesture.moved && Math.hypot(dx, dy) > 8) {
            this._touchGesture.moved = true;
            this._touchGesture.mode = this._touchGesture.preferAimDrag ? 'aim' : 'pan';
          }

          if (this._touchGesture.mode === 'pan') {
            this.panX = this._touchGesture.panX + dx;
            this.panY = this._touchGesture.panY + dy;
            this._clampPan();
            this.targetPanX = this.panX;
            this.targetPanY = this.panY;
          } else if (this._touchGesture.mode === 'aim') {
            this.isTouchAiming = true;
            // Slight upward offset (-28px) while finger-dragging so tile isn't hidden under thumb
            const tile = this._screenToTile(e.clientX, e.clientY - 28);
            if (tile) {
              this.hoverTile = tile;
              this.onTouchAim(tile, { isDoubleTap: false, isDragging: true });
            }
          }
        }
        return;
      }

      // Desktop mouse move
      if (this._dragging) {
        this.panX = this._dragStart.panX + (e.clientX - this._dragStart.x);
        this.panY = this._dragStart.panY + (e.clientY - this._dragStart.y);
        this._clampPan();
        this.targetPanX = this.panX;
        this.targetPanY = this.panY;
        return;
      }
      const tile = this._screenToTile(e.clientX, e.clientY);
      const changed =
        (tile?.r ?? -1) !== (this.hoverTile?.r ?? -1) ||
        (tile?.c ?? -1) !== (this.hoverTile?.c ?? -1);
      if (changed) {
        this.hoverTile = tile;
        this.onHoverTile(tile ? { ...tile, clientX: e.clientX, clientY: e.clientY } : null);
      } else if (tile) {
        this.onHoverTile({ ...tile, clientX: e.clientX, clientY: e.clientY, sameTile: true });
      }
    });

    const handlePointerEnd = (e) => {
      if (e.pointerType === 'touch') {
        this._activePointers.delete(e.pointerId);
        if (this._activePointers.size < 2) {
          this._pinchState = null;
        }
        if (this._touchGesture && this._touchGesture.id === e.pointerId) {
          const gest = this._touchGesture;
          this._touchGesture = null;
          this.isTouchAiming = false;

          if (!gest.moved) {
            const tile = this._screenToTile(e.clientX, e.clientY);
            const now = performance.now();
            const isDoubleTap =
              now - this._lastTapInfo.time < 340 &&
              Math.hypot(e.clientX - this._lastTapInfo.x, e.clientY - this._lastTapInfo.y) < 38;

            this._lastTapInfo = {
              time: now,
              x: e.clientX,
              y: e.clientY,
              r: tile?.r ?? -1,
              c: tile?.c ?? -1,
            };

            if (tile) {
              if (this.hasSelectedFlipCard) {
                this.hoverTile = tile;
                this.onTouchAim(tile, { isDoubleTap, isDragging: false });
              } else if (isDoubleTap) {
                // Classic mobile Minesweeper double-tap zoom toggle when exploring!
                if (this.targetZoom < 1.8) {
                  this.zoomToScreenPoint(e.clientX, e.clientY, 2.8);
                } else {
                  this.resetView(false);
                }
              } else {
                this.hoverTile = tile;
                this.onHoverTile({ ...tile, clientX: e.clientX, clientY: e.clientY, fromTouch: true });
              }
            }
          }
        }
        return;
      }

      if (this._dragging) {
        this._dragging = false;
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };

    this.canvas.addEventListener('pointerup', handlePointerEnd);
    this.canvas.addEventListener('pointercancel', handlePointerEnd);

    this.canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      this._dragging = false;
      this.hoverTile = null;
      this.onHoverTile(null);
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.16 : 0.86;
        this.zoomToScreenPoint(e.clientX, e.clientY, this.targetZoom * factor);
        // Snappy desktop scroll response
        this.zoom = this.targetZoom;
        this.panX = this.targetPanX;
        this.panY = this.targetPanY;
      },
      { passive: false }
    );
  }

  _clampPan() {
    const maxPan = this.boardRect.size * (this.zoom - 1) * 0.56 + 64;
    this.panX = Math.max(-maxPan, Math.min(maxPan, this.panX));
    this.panY = Math.max(-maxPan, Math.min(maxPan, this.panY));
  }

  _clampTargetPan() {
    const maxPan = this.boardRect.size * (this.targetZoom - 1) * 0.56 + 64;
    this.targetPanX = Math.max(-maxPan, Math.min(maxPan, this.targetPanX));
    this.targetPanY = Math.max(-maxPan, Math.min(maxPan, this.targetPanY));
  }

  /* ========================================================================
     VFX Trigger API
     ======================================================================== */

  triggerFlipWave(tiles, ownerId, originR, originC) {
    if (!this.game || !tiles.length) return;
    const now = performance.now();
    const meta = PLAYER_META[ownerId] || PLAYER_META[PLAYER.P2];

    for (const t of tiles) {
      const dist = Math.hypot(t.r - originR, t.c - originC);
      const delay = Math.min(260, dist * 14);
      const idx = this.game.board.idx(t.r, t.c);
      this.tileFlashes.set(idx, {
        start: now + delay,
        duration: 420,
        color: meta.bright,
      });
    }

    // Spawn neon impact sparks from origin
    this._spawnSparks(originR, originC, meta.bright, Math.min(36, 8 + tiles.length));
    if (tiles.length >= 16) this.shakeAmp = Math.max(this.shakeAmp, 5.5);
  }

  triggerRailgunBeam(row, col, rotation, ownerId) {
    const meta = PLAYER_META[ownerId] || PLAYER_META[PLAYER.P2];
    const now = performance.now();
    this.beams.push({
      row,
      col,
      horizontal: rotation % 2 === 0,
      color: meta.primary,
      bright: meta.bright,
      start: now,
      duration: 720,
    });
    this.shakeAmp = Math.max(this.shakeAmp, 9);
    // Scatter sparks along the railgun trajectory
    if (this.game) {
      const n = this.game.board.size;
      for (let i = 0; i < n; i += 4) {
        const sr = rotation % 2 === 0 ? row : i;
        const sc = rotation % 2 === 0 ? i : col;
        this._spawnSparks(sr, sc, meta.bright, 3);
      }
    }
  }

  triggerRelayCascade(r, c, ownerId) {
    const meta = PLAYER_META[ownerId] || PLAYER_META[PLAYER.P2];
    this.shockwaves.push({
      r,
      c,
      diamond: true,
      color: meta.bright,
      start: performance.now(),
      duration: 760,
      maxRadiusCells: (this.game?.board.preset.relayRadius || 3) * 2.2,
    });
    this._spawnSparks(r, c, '#8cfdf0', 26);
    this.shakeAmp = Math.max(this.shakeAmp, 6);
  }

  triggerShieldFX(shieldKey, r, c, newR, newC) {
    const now = performance.now();
    this.shieldFx.push({
      shieldKey,
      r: r ?? 25,
      c: c ?? 25,
      newR: newR ?? r ?? 25,
      newC: newC ?? c ?? 25,
      start: now,
      duration: 820,
    });
    this._spawnSparks(r ?? 25, c ?? 25, '#7dffe8', 22);
  }

  triggerTargetLock(r, c, ownerId) {
    const meta = PLAYER_META[ownerId] || PLAYER_META[PLAYER.P1];
    this.targetLocks.push({
      r,
      c,
      color: meta.bright,
      start: performance.now(),
      duration: 540,
    });
  }

  triggerUpgradeFlash(color = '#14f1d9') {
    this.scanSweep = {
      color,
      start: performance.now(),
      duration: 780,
    };
  }

  _spawnSparks(r, c, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.015 + Math.random() * 0.085;
      this.particles.push({
        r: r + 0.5,
        c: c + 0.5,
        vr: Math.sin(ang) * spd,
        vc: Math.cos(ang) * spd,
        color,
        life: 1,
        decay: 0.02 + Math.random() * 0.025,
        size: 1.5 + Math.random() * 2.4,
      });
    }
  }

  /* ========================================================================
     60fps Render Loop
     ======================================================================== */

  _startLoop() {
    const frame = (now) => {
      this._render(now);
      this._rafId = requestAnimationFrame(frame);
    };
    this._rafId = requestAnimationFrame(frame);
  }

  _render(now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (!this.game) return;

    // Smooth camera glide for Sector Jumps, Zoom buttons, and Double-Tap Zoom
    const lerp = 0.22;
    if (Math.abs(this.targetZoom - this.zoom) > 0.002) {
      this.zoom += (this.targetZoom - this.zoom) * lerp;
    } else {
      this.zoom = this.targetZoom;
    }
    if (Math.abs(this.targetPanX - this.panX) > 0.25) {
      this.panX += (this.targetPanX - this.panX) * lerp;
    } else {
      this.panX = this.targetPanX;
    }
    if (Math.abs(this.targetPanY - this.panY) > 0.25) {
      this.panY += (this.targetPanY - this.panY) * lerp;
    } else {
      this.panY = this.targetPanY;
    }

    const board = this.game.board;
    const n = board.size;
    const tr = this._getTransformedRect();

    // Subtle micro-shake decay on heavy hits / Railguns
    let sx = 0;
    let sy = 0;
    if (this.shakeAmp > 0.15) {
      sx = (Math.random() - 0.5) * this.shakeAmp;
      sy = (Math.random() - 0.5) * this.shakeAmp;
      this.shakeAmp *= 0.87;
    } else {
      this.shakeAmp = 0;
    }

    ctx.save();
    ctx.translate(sx, sy);

    const bx = tr.x;
    const by = tr.y;
    const bs = tr.size;
    const cell = tr.cell;

    // 1. Translucent Frosted Holo-Deck Frame (Forty-Five Rail & Pinstripe -> Future Tech Cryo-Glass)
    this._drawBoardChassis(ctx, bx, by, bs, now);

    // 2. Clip to board interior for grid + tiles + landmarks
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bs, bs, 10);
    ctx.clip();

    // Dark translucent optical glass base
    const bgGrad = ctx.createRadialGradient(
      bx + bs * 0.5,
      by + bs * 0.48,
      bs * 0.05,
      bx + bs * 0.5,
      by + bs * 0.5,
      bs * 0.72
    );
    bgGrad.addColorStop(0, 'rgba(9, 36, 44, 0.74)');
    bgGrad.addColorStop(0.6, 'rgba(6, 20, 29, 0.82)');
    bgGrad.addColorStop(1, 'rgba(4, 12, 20, 0.9)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(bx, by, bs, bs);

    // 3. Zone washes (Home Sectors & Glowing Midline Corridor)
    this._drawZoneWashes(ctx, board, bx, by, bs, cell, now);

    // 4. Crisp 50x50 Tiles (Minesweeper precision + translucent glass specular edge)
    const gap = cell >= 12 ? 1.0 : cell >= 7 ? 0.65 : 0.4;
    for (let r = 0; r < n; r++) {
      const vr = this._toVisualRow(r);
      const ty = by + vr * cell;
      if (ty + cell < -2 || ty > this.cssH + 2) continue;

      for (let c = 0; c < n; c++) {
        const tx = bx + c * cell;
        if (tx + cell < -2 || tx > this.cssW + 2) continue;

        const idx = board.idx(r, c);
        const owner = board.owner[idx];
        const w = Math.max(1, cell - gap);

        if (owner === PLAYER.P2) {
          ctx.fillStyle = 'rgba(16, 224, 202, 0.84)';
          ctx.fillRect(tx + gap * 0.5, ty + gap * 0.5, w, w);
          if (cell >= 7) {
            ctx.fillStyle = 'rgba(180, 255, 248, 0.32)';
            ctx.fillRect(tx + gap * 0.5, ty + gap * 0.5, w, Math.max(1.2, cell * 0.16));
          }
        } else if (owner === PLAYER.P1) {
          ctx.fillStyle = 'rgba(174, 88, 255, 0.84)';
          ctx.fillRect(tx + gap * 0.5, ty + gap * 0.5, w, w);
          if (cell >= 7) {
            ctx.fillStyle = 'rgba(232, 198, 255, 0.34)';
            ctx.fillRect(tx + gap * 0.5, ty + gap * 0.5, w, Math.max(1.2, cell * 0.16));
          }
        } else {
          // Subtle neutral frosted cell
          ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(18, 48, 58, 0.24)' : 'rgba(12, 34, 44, 0.18)';
          ctx.fillRect(tx + gap * 0.5, ty + gap * 0.5, w, w);
        }

        // Fortified bunker armor rim
        if (board.fortified[idx] > 0) {
          ctx.strokeStyle = 'rgba(255, 242, 178, 0.9)';
          ctx.lineWidth = Math.max(1, cell * 0.12);
          ctx.strokeRect(tx + 1, ty + 1, Math.max(1, cell - 2), Math.max(1, cell - 2));
        }

        // Active radial tile flip flash animation
        const flash = this.tileFlashes.get(idx);
        if (flash) {
          const elapsed = now - flash.start;
          if (elapsed >= flash.duration) {
            this.tileFlashes.delete(idx);
          } else if (elapsed >= 0) {
            const p = 1 - elapsed / flash.duration;
            ctx.fillStyle = `rgba(255, 255, 255, ${p * 0.85})`;
            ctx.fillRect(tx, ty, cell, cell);
          }
        }
      }
    }

    // 5. Subtle 5x5 Macro-Sector Tactical Grid Lines
    this._drawMacroGrid(ctx, board, bx, by, bs, cell);

    // 6. Landmarks (Trading Posts, Relay Nodes, Midline Bunkers, Virus Seeds)
    this._drawLandmarks(ctx, board, bx, by, cell, now);

    // 7. Hover & Pattern Preview Overlay (including Flip-on-Touch & Relay Cascade Preview!)
    this._drawPatternPreview(ctx, board, bx, by, cell, now);

    // 8. Shield Intercept Threat Highlight
    if (this.threatHighlight && this.threatHighlight.cells?.length) {
      const pulse = 0.45 + 0.35 * Math.sin(now * 0.012);
      ctx.fillStyle = `rgba(255, 76, 114, ${pulse * 0.52})`;
      ctx.strokeStyle = `rgba(255, 160, 180, ${0.7 + pulse * 0.3})`;
      ctx.lineWidth = 1.4;
      for (const { r, c } of this.threatHighlight.cells) {
        const vr = this._toVisualRow(r);
        ctx.fillRect(bx + c * cell, by + vr * cell, cell, cell);
        ctx.strokeRect(bx + c * cell + 0.5, by + vr * cell + 0.5, cell - 1, cell - 1);
      }
    }

    // 9. Active Canvas FX (Railgun Beams, Relay Shockwaves, Shield Domes, AI Locks, Sparks)
    this._drawVfx(ctx, bx, by, bs, cell, now);

    ctx.restore(); // end clip

    // 10. Row Control Telemetry Strips & Zone Brackets along outer Left & Right Chassis Edges
    this._drawRowControlMargins(ctx, board, bx, by, bs, cell);

    ctx.restore();

    // 11. Floating Holographic Magnifier Loupe for precision touch aiming on 50x50!
    if (this.lockedTile && (this.isTouchAiming || cell < 19 || this.cssW <= 820)) {
      this._drawMagnifierLoupe(ctx, board, this.lockedTile, now);
    }
  }

  _drawBoardChassis(ctx, bx, by, bs, now) {
    const pad = 16;
    // Outer translucent cryo-glass bezel (inspired by Forty-Five's table-rail)
    ctx.save();
    ctx.shadowColor = 'rgba(10, 230, 212, 0.22)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = 'rgba(5, 22, 30, 0.62)';
    ctx.strokeStyle = 'rgba(34, 240, 222, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx - pad, by - pad, bs + pad * 2, bs + pad * 2, 18);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Inner holographic pinstripe (echoing Forty-Five's inlaid pinstripe)
    ctx.strokeStyle = 'rgba(140, 253, 240, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx - 5, by - 5, bs + 10, bs + 10, 12);
    ctx.stroke();

    // Corner glowing tech brackets
    const bLen = 18;
    const corners = [
      [bx - pad, by - pad, 1, 1],
      [bx + bs + pad, by - pad, -1, 1],
      [bx - pad, by + bs + pad, 1, -1],
      [bx + bs + pad, by + bs + pad, -1, -1],
    ];
    const glowAlpha = 0.68 + 0.2 * Math.sin(now * 0.003);
    ctx.strokeStyle = `rgba(110, 255, 242, ${glowAlpha})`;
    ctx.lineWidth = 2.2;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * bLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * bLen);
      ctx.stroke();
    }
  }

  _drawZoneWashes(ctx, board, bx, by, bs, cell, now) {
    const n = board.size;
    const h = board.preset.homeRowCount;
    const [midA, midB] = board.preset.midRows;

    // Subtle Home Sector horizontal tint bands
    const p1Start = this.flipVertical ? n - h : 0;
    const p2Start = this.flipVertical ? 0 : n - h;

    ctx.fillStyle = 'rgba(168, 85, 247, 0.055)';
    ctx.fillRect(bx, by + p1Start * cell, bs, h * cell);

    ctx.fillStyle = 'rgba(20, 241, 217, 0.055)';
    ctx.fillRect(bx, by + p2Start * cell, bs, h * cell);

    // Home Sector perimeter frontier lines
    const p1BorderY = this.flipVertical ? by + (n - h) * cell : by + h * cell;
    const p2BorderY = this.flipVertical ? by + h * cell : by + (n - h) * cell;

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.42)';
    ctx.beginPath();
    ctx.moveTo(bx, p1BorderY);
    ctx.lineTo(bx + bs, p1BorderY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(20, 241, 217, 0.42)';
    ctx.beginPath();
    ctx.moveTo(bx, p2BorderY);
    ctx.lineTo(bx + bs, p2BorderY);
    ctx.stroke();
    ctx.restore();

    // Midline Corridor (Rows 25 & 26) luminous band
    const vMidTop = Math.min(this._toVisualRow(midA), this._toVisualRow(midB));
    const pulse = 0.08 + 0.04 * Math.sin(now * 0.004);
    ctx.fillStyle = `rgba(255, 214, 102, ${pulse})`;
    ctx.fillRect(bx, by + vMidTop * cell, bs, cell * 2);

    ctx.strokeStyle = 'rgba(255, 218, 122, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx, by + vMidTop * cell);
    ctx.lineTo(bx + bs, by + vMidTop * cell);
    ctx.moveTo(bx, by + (vMidTop + 2) * cell);
    ctx.lineTo(bx + bs, by + (vMidTop + 2) * cell);
    ctx.stroke();
  }

  _drawMacroGrid(ctx, board, bx, by, bs, cell) {
    const n = board.size;
    const step = n === 50 ? 5 : 4;
    ctx.strokeStyle = 'rgba(40, 240, 224, 0.11)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = step; i < n; i += step) {
      const p = i * cell;
      ctx.moveTo(bx + p, by);
      ctx.lineTo(bx + p, by + bs);
      ctx.moveTo(bx, by + p);
      ctx.lineTo(bx + bs, by + p);
    }
    ctx.stroke();
  }

  _drawLandmarks(ctx, board, bx, by, cell, now) {
    const pulse = 0.65 + 0.35 * Math.sin(now * 0.005);

    // 1. Trading Posts (2x2 amber holo pads)
    for (let i = 0; i < board.tradingPostCells.length; i += 4) {
      const anchor = board.tradingPostCells[i];
      if (!anchor) continue;
      const vr0 = this._toVisualRow(anchor.r);
      const vr1 = this._toVisualRow(anchor.r + 1);
      const topVr = Math.min(vr0, vr1);
      const x = bx + anchor.c * cell;
      const y = by + topVr * cell;
      const w = cell * 2;

      ctx.save();
      ctx.fillStyle = `rgba(255, 200, 74, ${0.14 + pulse * 0.1})`;
      ctx.fillRect(x, y, w, w);
      ctx.strokeStyle = `rgba(255, 214, 102, ${0.72 + pulse * 0.25})`;
      ctx.lineWidth = Math.max(1.2, cell * 0.14);
      ctx.strokeRect(x + 1, y + 1, w - 2, w - 2);

      // Center diamond emblem
      const cx = x + w / 2;
      const cy = y + w / 2;
      const r = Math.max(3, cell * 0.48);
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Neural Relay Nodes (pulsing electric cyan diamonds)
    for (const relay of board.relayNodes) {
      const vr = this._toVisualRow(relay.r);
      const cx = bx + (relay.c + 0.5) * cell;
      const cy = by + (vr + 0.5) * cell;
      const ready = board.isRelayReady(relay.r, relay.c);
      const rad = Math.max(3.5, cell * 0.58);

      ctx.save();
      if (ready) {
        ctx.shadowColor = '#28fff0';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = `rgba(128, 255, 246, ${0.65 + pulse * 0.35})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * (1.1 + pulse * 0.35), 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#a8fff8';
      } else {
        ctx.fillStyle = 'rgba(130, 170, 185, 0.55)';
      }

      ctx.beginPath();
      ctx.moveTo(cx, cy - rad);
      ctx.lineTo(cx + rad, cy);
      ctx.lineTo(cx, cy + rad);
      ctx.lineTo(cx - rad, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Contested 2x2 Center Forge Core (Midline Reactor — immune to Free-Placement drops!)
    if (board.forgeCoreCells?.length >= 4) {
      const anchor = board.forgeCoreCells[0];
      const vr0 = this._toVisualRow(anchor.r);
      const vr1 = this._toVisualRow(anchor.r + 1);
      const topVr = Math.min(vr0, vr1);
      const x = bx + anchor.c * cell;
      const y = by + topVr * cell;
      const w = cell * 2;
      const cx = x + w / 2;
      const cy = y + w / 2;
      const rad = Math.max(5.5, cell * 0.85);

      ctx.save();
      ctx.shadowColor = '#f472ff';
      ctx.shadowBlur = 14;
      ctx.fillStyle = `rgba(218, 96, 255, ${0.18 + pulse * 0.14})`;
      ctx.fillRect(x, y, w, w);
      ctx.strokeStyle = `rgba(244, 162, 255, ${0.78 + pulse * 0.22})`;
      ctx.lineWidth = Math.max(1.5, cell * 0.16);
      ctx.strokeRect(x + 0.8, y + 0.8, w - 1.6, w - 1.6);

      // Center hexagonal forge reactor emblem
      ctx.fillStyle = 'rgba(14, 12, 32, 0.88)';
      ctx.strokeStyle = '#ffe58f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner lightning bolt spark dot
      ctx.fillStyle = '#ffe58f';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2, rad * 0.34), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Living Virus Seeds
    for (const seed of board.virusSeeds) {
      const vr = this._toVisualRow(seed.row);
      const cx = bx + (seed.col + 0.5) * cell;
      const cy = by + (vr + 0.5) * cell;
      ctx.save();
      ctx.strokeStyle = `rgba(130, 255, 117, ${0.65 + pulse * 0.35})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, cell * (0.7 + pulse * 0.3)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawPatternPreview(ctx, board, bx, by, cell, now) {
    // Simple hovered tile highlight when no card selected
    if (!this.preview && this.hoverTile) {
      const vr = this._toVisualRow(this.hoverTile.r);
      ctx.strokeStyle = 'rgba(140, 253, 240, 0.7)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(bx + this.hoverTile.c * cell + 0.5, by + vr * cell + 0.5, cell - 1, cell - 1);
      return;
    }

    if (!this.preview || !this.preview.cells?.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
    const valid = this.preview.valid;

    // 1. Relay cascade preview diamond halo if valid pattern touches an active Relay!
    if (valid && this.preview.cells.length > 0) {
      for (const { r, c } of this.preview.cells) {
        if (board.isRelayReady(r, c)) {
          const burst = generateDiamondBurst(board, r, c, board.preset.relayRadius);
          ctx.fillStyle = `rgba(110, 255, 248, ${0.14 + pulse * 0.14})`;
          for (const bc of burst) {
            const bvr = this._toVisualRow(bc.r);
            ctx.fillRect(bx + bc.c * cell, by + bvr * cell, cell, cell);
          }
        }
      }
    }

    // 2. Flip-on-Touch viral chain preview cells
    if (valid && this.preview.chainCells?.length) {
      ctx.fillStyle = `rgba(130, 255, 148, ${0.32 + pulse * 0.25})`;
      ctx.strokeStyle = '#9effa8';
      ctx.lineWidth = 1.2;
      for (const { r, c } of this.preview.chainCells) {
        const vr = this._toVisualRow(r);
        ctx.fillRect(bx + c * cell, by + vr * cell, cell, cell);
        ctx.strokeRect(bx + c * cell + 0.5, by + vr * cell + 0.5, cell - 1, cell - 1);
      }
    }

    // 3. Primary card pattern ghost
    ctx.fillStyle = valid
      ? `rgba(45, 255, 232, ${0.32 + pulse * 0.22})`
      : `rgba(255, 78, 108, ${0.3 + pulse * 0.2})`;
    ctx.strokeStyle = valid ? '#b2fff8' : '#ff8ca0';
    ctx.lineWidth = Math.max(1.2, cell * 0.12);

    for (const { r, c } of this.preview.cells) {
      const vr = this._toVisualRow(r);
      ctx.fillRect(bx + c * cell, by + vr * cell, cell, cell);
      ctx.strokeRect(bx + c * cell + 0.5, by + vr * cell + 0.5, cell - 1, cell - 1);
    }

    // 4. Touch Aim-Lock crosshair beacon around anchor tile
    if (this.lockedTile) {
      const lvr = this._toVisualRow(this.lockedTile.r);
      const lcx = bx + (this.lockedTile.c + 0.5) * cell;
      const lcy = by + (lvr + 0.5) * cell;
      const rad = Math.max(10, cell * 1.15);
      ctx.save();
      ctx.strokeStyle = valid ? '#b8fff8' : '#ff94aa';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(lcx, lcy, rad, 0, Math.PI * 2);
      ctx.moveTo(lcx - rad - 5, lcy);
      ctx.lineTo(lcx - rad + 4, lcy);
      ctx.moveTo(lcx + rad - 4, lcy);
      ctx.lineTo(lcx + rad + 5, lcy);
      ctx.moveTo(lcx, lcy - rad - 5);
      ctx.lineTo(lcx, lcy - rad + 4);
      ctx.moveTo(lcx, lcy + rad - 4);
      ctx.lineTo(lcx, lcy + rad + 5);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawRowControlMargins(ctx, board, bx, by, bs, cell) {
    const n = board.size;
    const rc = this.game.victory?.rowControl;
    if (!rc) return;

    const stripW = this.cssW <= 820 ? 3.5 : 5;
    const leftX = bx - (this.cssW <= 820 ? 8 : 12);
    const rightX = bx + bs + (this.cssW <= 820 ? 4.5 : 7);

    for (let r = 0; r < n; r++) {
      const vr = this._toVisualRow(r);
      const y = by + vr * cell + 0.5;
      const h = Math.max(1.5, cell - 1);
      const owner = rc[r];
      const isMid = board.preset.midRows.includes(r);

      let color = isMid ? 'rgba(255, 216, 108, 0.35)' : 'rgba(130, 220, 220, 0.1)';
      if (owner === PLAYER.P1) color = '#c084fc';
      else if (owner === PLAYER.P2) color = '#14f1d9';

      ctx.fillStyle = color;
      ctx.fillRect(leftX, y, stripW, h);
      ctx.fillRect(rightX, y, stripW, h);
    }

    // Only draw side text labels when left margin has comfortable space
    if (bx < 68) return;

    ctx.save();
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const [midA, midB] = board.preset.midRows;
    const midVisualY =
      by + ((this._toVisualRow(midA) + this._toVisualRow(midB)) / 2 + 0.5) * cell;
    ctx.fillStyle = 'rgba(255, 222, 128, 0.85)';
    ctx.fillText(`MID R${midA + 1}-${midB + 1}`, bx - 22, midVisualY);

    const topRowLabel = this.flipVertical ? `R${n}` : 'R1';
    const botRowLabel = this.flipVertical ? 'R1' : `R${n}`;
    ctx.fillStyle = this.flipVertical ? 'rgba(20, 241, 217, 0.78)' : 'rgba(192, 132, 252, 0.78)';
    ctx.fillText(topRowLabel, bx - 22, by + cell * 0.5);
    ctx.fillStyle = this.flipVertical ? 'rgba(192, 132, 252, 0.78)' : 'rgba(20, 241, 217, 0.78)';
    ctx.fillText(botRowLabel, bx - 22, by + bs - cell * 0.5);
    ctx.restore();
  }

  /**
   * Draws a futuristic circular Cryo-Glass Magnifier Loupe (9x9 high-zoom micro-grid)
   * when aiming with touch on a 50x50 board so thumbs never block exact tile targeting!
   */
  _drawMagnifierLoupe(ctx, board, centerTile, now) {
    const radius = this.cssW <= 420 ? 54 : 62;
    const tr = this._getTransformedRect();
    const targetScreenX = tr.x + (centerTile.c + 0.5) * tr.cell;
    // Place loupe on opposite horizontal side of target so it never covers what you're looking at
    const placeLeft = targetScreenX > this.cssW * 0.5;
    const cx = placeLeft ? radius + 16 : this.cssW - radius - 16;
    const cy = Math.max(radius + 108, Math.min(this.cssH * 0.34, radius + 116));

    const span = 9; // 9x9 tiles inside the lens
    const lCell = (radius * 2) / span;
    const half = Math.floor(span / 2);

    const previewSet = new Set();
    const chainSet = new Set();
    if (this.preview?.cells) {
      for (const p of this.preview.cells) previewSet.add(`${p.r},${p.c}`);
    }
    if (this.preview?.chainCells) {
      for (const p of this.preview.chainCells) chainSet.add(`${p.r},${p.c}`);
    }
    const valid = this.preview ? this.preview.valid : true;

    ctx.save();
    // Outer cryo-glass shadow ring
    ctx.shadowColor = valid ? 'rgba(20, 241, 217, 0.48)' : 'rgba(255, 92, 130, 0.5)';
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 18, 26, 0.92)';
    ctx.fill();
    ctx.restore();

    // Clip to circular lens
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1.5, 0, Math.PI * 2);
    ctx.clip();

    const centerVr = this._toVisualRow(centerTile.r);
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);

    for (let dvr = -half - 1; dvr <= half + 1; dvr++) {
      for (let dc = -half - 1; dc <= half + 1; dc++) {
        const vr = centerVr + dvr;
        const r = this._toCanonicalRow(vr);
        const c = centerTile.c + dc;
        const x = cx + (dc - 0.5) * lCell;
        const y = cy + (dvr - 0.5) * lCell;

        if (!board.inBounds(r, c)) {
          ctx.fillStyle = 'rgba(2, 8, 12, 0.95)';
          ctx.fillRect(x, y, lCell, lCell);
          continue;
        }

        const owner = board.getOwner(r, c);
        if (owner === PLAYER.P2) {
          ctx.fillStyle = 'rgba(16, 224, 202, 0.85)';
        } else if (owner === PLAYER.P1) {
          ctx.fillStyle = 'rgba(174, 88, 255, 0.85)';
        } else {
          const isMid = board.preset.midRows.includes(r);
          ctx.fillStyle = isMid
            ? 'rgba(255, 214, 102, 0.16)'
            : (r + c) % 2 === 0
              ? 'rgba(20, 52, 64, 0.5)'
              : 'rgba(12, 34, 44, 0.45)';
        }
        ctx.fillRect(x + 0.6, y + 0.6, lCell - 1.2, lCell - 1.2);

        // Landmarks inside lens
        const lm = board.getLandmark(r, c);
        if (lm === LANDMARK.TRADING_POST) {
          ctx.strokeStyle = '#ffd166';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(x + 2, y + 2, lCell - 4, lCell - 4);
        } else if (lm === LANDMARK.RELAY_NODE) {
          ctx.fillStyle = board.isRelayReady(r, c) ? '#98fff5' : '#648a94';
          ctx.beginPath();
          ctx.arc(x + lCell / 2, y + lCell / 2, lCell * 0.28, 0, Math.PI * 2);
          ctx.fill();
        } else if (lm === LANDMARK.FORGE_CORE) {
          ctx.strokeStyle = '#f4a2ff';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(x + 2, y + 2, lCell - 4, lCell - 4);
        }

        // Pattern ghost overlay inside lens
        const key = `${r},${c}`;
        if (chainSet.has(key)) {
          ctx.fillStyle = `rgba(130, 255, 148, ${0.42 + pulse * 0.25})`;
          ctx.fillRect(x + 0.6, y + 0.6, lCell - 1.2, lCell - 1.2);
        }
        if (previewSet.has(key)) {
          ctx.fillStyle = valid
            ? `rgba(45, 255, 232, ${0.42 + pulse * 0.25})`
            : `rgba(255, 78, 108, ${0.42 + pulse * 0.25})`;
          ctx.fillRect(x + 0.6, y + 0.6, lCell - 1.2, lCell - 1.2);
          ctx.strokeStyle = valid ? '#e2fffc' : '#ffb4c4';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(x + 1, y + 1, lCell - 2, lCell - 2);
        }
      }
    }

    // Center surgical reticle inside lens
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - lCell / 2 + 0.5, cy - lCell / 2 + 0.5, lCell - 1, lCell - 1);

    ctx.restore();

    // Translucent lens bezel ring + coordinate badge at bottom of loupe
    ctx.save();
    ctx.strokeStyle = valid ? 'rgba(130, 255, 246, 0.88)' : 'rgba(255, 118, 148, 0.9)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    const tag = `R${String(centerTile.r + 1).padStart(2, '0')}:C${String(centerTile.c + 1).padStart(2, '0')}`;
    const pillW = 68;
    const pillH = 18;
    ctx.fillStyle = 'rgba(4, 18, 26, 0.92)';
    ctx.strokeStyle = valid ? '#14f1d9' : '#ff5c82';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - pillW / 2, cy + radius - 10, pillW, pillH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ebfffd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, cx, cy + radius - 1);
    ctx.restore();
  }

  _drawVfx(ctx, bx, by, bs, cell, now) {
    // 1. Railgun Plasma Beams
    this.beams = this.beams.filter((b) => now - b.start < b.duration);
    for (const b of this.beams) {
      const p = (now - b.start) / b.duration;
      const alpha = Math.pow(1 - p, 1.4);
      const thick = cell * (2.6 - p * 1.4);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 24;
      if (b.horizontal) {
        const cy = by + (this._toVisualRow(b.row) + 0.5) * cell;
        ctx.fillStyle = b.color;
        ctx.globalAlpha = alpha * 0.7;
        ctx.fillRect(bx, cy - thick / 2, bs, thick);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha;
        ctx.fillRect(bx, cy - thick * 0.2, bs, thick * 0.4);
      } else {
        const cx = bx + (b.col + 0.5) * cell;
        ctx.fillStyle = b.color;
        ctx.globalAlpha = alpha * 0.7;
        ctx.fillRect(cx - thick / 2, by, thick, bs);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha;
        ctx.fillRect(cx - thick * 0.2, by, thick * 0.4, bs);
      }
      ctx.restore();
    }

    // 2. Relay Diamond Shockwaves
    this.shockwaves = this.shockwaves.filter((w) => now - w.start < w.duration);
    for (const w of this.shockwaves) {
      const p = (now - w.start) / w.duration;
      const rad = p * w.maxRadiusCells * cell;
      const cx = bx + (w.c + 0.5) * cell;
      const cy = by + (this._toVisualRow(w.r) + 0.5) * cell;

      ctx.save();
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = Math.max(1.5, 4 * (1 - p));
      ctx.shadowColor = w.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      if (w.diamond) {
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx + rad, cy);
        ctx.lineTo(cx, cy + rad);
        ctx.lineTo(cx - rad, cy);
        ctx.closePath();
      } else {
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Shield Forcefield Effects
    this.shieldFx = this.shieldFx.filter((s) => now - s.start < s.duration);
    for (const s of this.shieldFx) {
      const p = (now - s.start) / s.duration;
      const alpha = 1 - p;
      const x1 = bx + (s.c + 0.5) * cell;
      const y1 = by + (this._toVisualRow(s.r) + 0.5) * cell;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = s.shieldKey === 'reflect' ? '#e485ff' : '#5cffd8';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 18;
      ctx.lineWidth = 2.6;

      // Hexagonal Aegis dome around impact
      const rad = cell * (2.5 + p * 3.8);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = x1 + Math.cos(a) * rad;
        const py = y1 + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Vector line for Deflect / Reflect redirection
      if (s.shieldKey === 'deflect' || s.shieldKey === 'reflect') {
        const x2 = bx + (s.newC + 0.5) * cell;
        const y2 = by + (this._toVisualRow(s.newR) + 0.5) * cell;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. AI Laser Target Lock Reticles
    this.targetLocks = this.targetLocks.filter((t) => now - t.start < t.duration);
    for (const t of this.targetLocks) {
      const p = (now - t.start) / t.duration;
      const cx = bx + (t.c + 0.5) * cell;
      const cy = by + (this._toVisualRow(t.r) + 0.5) * cell;
      const rad = cell * (4.5 - p * 3.2);

      ctx.save();
      ctx.strokeStyle = t.color;
      ctx.globalAlpha = Math.sin(p * Math.PI);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - rad - 6, cy);
      ctx.lineTo(cx + rad + 6, cy);
      ctx.moveTo(cx, cy - rad - 6);
      ctx.lineTo(cx, cy + rad + 6);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Upgrade Holo Scan Sweep
    if (this.scanSweep) {
      const p = (now - this.scanSweep.start) / this.scanSweep.duration;
      if (p >= 1) {
        this.scanSweep = null;
      } else {
        const y = by + p * bs;
        const grad = ctx.createLinearGradient(bx, y - 34, bx, y + 34);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(0.5, this.scanSweep.color);
        grad.addColorStop(1, 'transparent');
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.65;
        ctx.fillStyle = grad;
        ctx.fillRect(bx, y - 34, bs, 68);
        ctx.restore();
      }
    }

    // 6. Neon Particle Sparks
    const nextParticles = [];
    for (const pt of this.particles) {
      pt.r += pt.vr;
      pt.c += pt.vc;
      pt.life -= pt.decay;
      if (pt.life <= 0) continue;
      nextParticles.push(pt);
      const px = bx + pt.c * cell;
      const py = by + this._toVisualRow(pt.r) * cell;
      ctx.save();
      ctx.globalAlpha = pt.life;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(px, py, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    this.particles = nextParticles;
  }
}
