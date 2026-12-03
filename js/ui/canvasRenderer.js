/**
 * CyberBattleBoard — High-DPI 60fps Holographic Board Canvas Renderer
 * Completely decoupled from game rules: consumes board state + emits hover/click events.
 */

import { LANDMARK, PLAYER, PLAYER_META } from '../core/constants.js';
import { generateDiamondBurst } from '../engine/patterns.js';

export class TacticalBoardRenderer {
  constructor(canvas, { onHoverTile, onClickTile } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHoverTile = onHoverTile || (() => {});
    this.onClickTile = onClickTile || (() => {});

    this.game = null;
    this.flipVertical = false; // If true, Row 1 sits at bottom (when human plays Purple P1)

    // Camera pan/zoom state
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this._dragging = false;
    this._dragStart = { x: 0, y: 0, panX: 0, panY: 0 };

    // Layout metrics computed on resize
    this.cssW = 800;
    this.cssH = 600;
    this.boardRect = { x: 0, y: 0, size: 500, cell: 10 };

    // Interactive preview state
    this.hoverTile = null; // { r, c }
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
    this.threatHighlight = null;
    this.tileFlashes.clear();
    this.beams = [];
    this.shockwaves = [];
    this.shieldFx = [];
    this.particles = [];
    this.resetView();
    this.resize();
  }

  setPreview(preview) {
    this.preview = preview;
  }

  setThreatHighlight(highlight) {
    this.threatHighlight = highlight;
  }

  resetView() {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssW = Math.max(300, rect.width);
    this.cssH = Math.max(300, rect.height);
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._computeBaseBoardRect();
  }

  _computeBaseBoardRect() {
    const n = this.game ? this.game.board.size : 50;
    // Frame the full 50x50 grid cleanly between top telemetry pill and bottom 3D hand dock
    const compact = this.cssW < 960;
    const padTop = compact ? 64 : 78;
    const padBottom = compact ? 168 : 196;
    const padSides = compact ? 28 : 72;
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
      width: Math.max(64, cell * 4),
      height: Math.max(90, cell * 5.6),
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

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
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
      if (this._dragging) {
        this.panX = this._dragStart.panX + (e.clientX - this._dragStart.x);
        this.panY = this._dragStart.panY + (e.clientY - this._dragStart.y);
        this._clampPan();
        return;
      }
      const tile = this._screenToTile(e.clientX, e.clientY);
      const changed =
        (tile?.r ?? -1) !== (this.hoverTile?.r ?? -1) ||
        (tile?.c ?? -1) !== (this.hoverTile?.c ?? -1);
      if (changed) {
        this.hoverTile = tile;
        this.onHoverTile(tile);
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this._dragging) {
        this._dragging = false;
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      this._dragging = false;
      this.hoverTile = null;
      this.onHoverTile(null);
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.14 : 0.88;
        const nextZoom = Math.max(1, Math.min(3.4, this.zoom * factor));
        if (nextZoom === this.zoom) return;

        // Zoom smoothly toward mouse cursor
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const cx = this.boardRect.x + this.boardRect.size / 2 + this.panX;
        const cy = this.boardRect.y + this.boardRect.size / 2 + this.panY;
        const ratio = nextZoom / this.zoom;
        this.panX -= (mx - cx) * (ratio - 1);
        this.panY -= (my - cy) * (ratio - 1);
        this.zoom = nextZoom;
        if (this.zoom <= 1.01) {
          this.zoom = 1;
          this.panX = 0;
          this.panY = 0;
        } else {
          this._clampPan();
        }
      },
      { passive: false }
    );
  }

  _clampPan() {
    const maxPan = (this.boardRect.size * (this.zoom - 1)) * 0.6 + 80;
    this.panX = Math.max(-maxPan, Math.min(maxPan, this.panX));
    this.panY = Math.max(-maxPan, Math.min(maxPan, this.panY));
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

    // 3. Midline Firewall Bunkers
    for (const bk of board.bunkers) {
      const vr = this._toVisualRow(bk.r);
      const cx = bx + (bk.c + 0.5) * cell;
      const cy = by + (vr + 0.5) * cell;
      const rad = Math.max(3.5, cell * 0.52);

      ctx.save();
      ctx.strokeStyle = '#fff0a6';
      ctx.fillStyle = 'rgba(12, 30, 42, 0.85)';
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
  }

  _drawRowControlMargins(ctx, board, bx, by, bs, cell) {
    const n = board.size;
    const rc = this.game.victory?.rowControl;
    if (!rc) return;

    const stripW = 5;
    const leftX = bx - 12;
    const rightX = bx + bs + 7;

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

    // Crisp side zone labels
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
