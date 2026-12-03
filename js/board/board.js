/**
 * CyberBattleBoard — Board State, Zones, Landmarks, & Territory Ownership
 * Pure data model decoupled from any rendering layer.
 */

import { BOARD_PRESETS, LANDMARK, PLAYER } from '../core/constants.js';

export class Board {
  constructor(presetId = 'classic') {
    const preset = BOARD_PRESETS[presetId] || BOARD_PRESETS.classic;
    this.presetId = preset.id;
    this.preset = preset;
    this.size = preset.size;

    // Flat typed arrays for blazing speed on 50x50 = 2500 cells
    const total = this.size * this.size;
    this.owner = new Uint8Array(total);
    this.landmark = new Uint8Array(total);
    this.fortified = new Uint8Array(total); // 1 if shielded by bunker armor

    // Active Relay cooldowns keyed by index -> remaining turns
    this.relayCooldowns = new Map();
    // Active living Virus Seeds: [{ owner, row, col, turnsLeft }]
    this.virusSeeds = [];
    // Metadata list of landmarks for quick HUD / AI lookups
    this.tradingPostCells = [];
    this.relayNodes = [];
    this.bunkers = [];

    this._initStartingTerritory();
    this._initLandmarks();
  }

  idx(r, c) {
    return r * this.size + c;
  }

  inBounds(r, c) {
    return r >= 0 && r < this.size && c >= 0 && c < this.size;
  }

  getOwner(r, c) {
    if (!this.inBounds(r, c)) return PLAYER.NONE;
    return this.owner[this.idx(r, c)];
  }

  setOwner(r, c, playerId) {
    if (!this.inBounds(r, c)) return false;
    const i = this.idx(r, c);
    const prev = this.owner[i];
    this.owner[i] = playerId;
    return prev !== playerId;
  }

  getLandmark(r, c) {
    if (!this.inBounds(r, c)) return LANDMARK.NONE;
    return this.landmark[this.idx(r, c)];
  }

  isFortified(r, c) {
    if (!this.inBounds(r, c)) return false;
    return this.fortified[this.idx(r, c)] > 0;
  }

  _initStartingTerritory() {
    const n = this.size;
    // Player 1 (Purple) starts controlling entire Row 1 (index 0)
    for (let c = 0; c < n; c++) {
      this.owner[this.idx(0, c)] = PLAYER.P1;
      // Player 2 (Teal) starts controlling entire final row (index n - 1)
      this.owner[this.idx(n - 1, c)] = PLAYER.P2;
    }
  }

  _initLandmarks() {
    const n = this.size;
    // Symmetrical Trading Posts (2x2 pads in central flanks)
    const tpRowTop = Math.round(n * 0.36);
    const tpRowBot = n - 2 - tpRowTop;
    const tpColLeft = Math.round(n * 0.22);
    const tpColRight = n - 2 - tpColLeft;

    const tpTopLefts = [
      [tpRowTop, tpColLeft],
      [tpRowTop, tpColRight],
      [tpRowBot, tpColLeft],
      [tpRowBot, tpColRight],
    ];

    for (const [r0, c0] of tpTopLefts) {
      for (let dr = 0; dr < 2; dr++) {
        for (let dc = 0; dc < 2; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (this.inBounds(r, c)) {
            this.landmark[this.idx(r, c)] = LANDMARK.TRADING_POST;
            this.tradingPostCells.push({ r, c });
          }
        }
      }
    }

    // Symmetrical Neural Relay Nodes (6 beacons)
    const midA = this.preset.midRows[0];
    const midB = this.preset.midRows[1];
    const rHome1 = Math.round(n * 0.2);
    const rHome2 = n - 1 - rHome1;
    const cLeft = Math.round(n * 0.28);
    const cRight = n - 1 - cLeft;
    const cEdgeLeft = Math.round(n * 0.14);
    const cEdgeRight = n - 1 - cEdgeLeft;

    const relayCoords = [
      [rHome1, cLeft],
      [rHome1, cRight],
      [midA, cEdgeLeft],
      [midB, cEdgeRight],
      [rHome2, cLeft],
      [rHome2, cRight],
    ];

    for (const [r, c] of relayCoords) {
      if (this.inBounds(r, c)) {
        this.landmark[this.idx(r, c)] = LANDMARK.RELAY_NODE;
        this.relayNodes.push({ r, c, index: this.idx(r, c) });
      }
    }

    // Symmetrical Midline Firewall Bunkers (2 anchors on rows 25 & 26)
    const cMidLeft = Math.floor(n / 2) - 1;
    const cMidRight = Math.floor(n / 2);
    const bunkerCoords = [
      [midA, cMidLeft],
      [midB, cMidRight],
    ];

    for (const [r, c] of bunkerCoords) {
      if (this.inBounds(r, c)) {
        this.landmark[this.idx(r, c)] = LANDMARK.BUNKER;
        this.fortified[this.idx(r, c)] = 1;
        this.bunkers.push({ r, c });
      }
    }
  }

  /**
   * Returns zone identifier for a given row index (0-based).
   */
  getRowZone(r) {
    const h = this.preset.homeRowCount;
    if (r === 0) return 'p1_backline';
    if (r === this.size - 1) return 'p2_backline';
    if (r < h) return 'p1_home';
    if (r >= this.size - h) return 'p2_home';
    if (this.preset.midRows.includes(r)) return 'midline';
    return 'contested';
  }

  /**
   * Checks whether `playerId` owns at least one Trading Post tile.
   */
  controlsTradingPost(playerId) {
    return this.tradingPostCells.some(({ r, c }) => this.getOwner(r, c) === playerId);
  }

  /**
   * Checks if a relay at (r,c) is off cooldown and ready to cascade.
   */
  isRelayReady(r, c) {
    if (this.getLandmark(r, c) !== LANDMARK.RELAY_NODE) return false;
    const cd = this.relayCooldowns.get(this.idx(r, c)) || 0;
    return cd <= 0;
  }

  /**
   * Decrements relay cooldowns by 1 at end of round/turn.
   */
  tickCooldowns() {
    for (const [idx, cd] of this.relayCooldowns.entries()) {
      if (cd <= 1) {
        this.relayCooldowns.delete(idx);
      } else {
        this.relayCooldowns.set(idx, cd - 1);
      }
    }
  }

  /**
   * Re-applies fortification around owned bunkers.
   */
  refreshBunkerFortifications() {
    for (const { r, c } of this.bunkers) {
      const owner = this.getOwner(r, c);
      if (owner !== PLAYER.NONE) {
        this.fortified[this.idx(r, c)] = 1;
        // Fortify immediate left & right midline tiles if owned by same player
        for (const dc of [-1, 1]) {
          if (this.inBounds(r, c + dc) && this.getOwner(r, c + dc) === owner) {
            this.fortified[this.idx(r, c + dc)] = 1;
          }
        }
      }
    }
  }

  /**
   * Counts total tiles owned by P1, P2, and Neutral.
   */
  getTileCounts() {
    let p1 = 0;
    let p2 = 0;
    let neutral = 0;
    for (let i = 0; i < this.owner.length; i++) {
      const o = this.owner[i];
      if (o === PLAYER.P1) p1++;
      else if (o === PLAYER.P2) p2++;
      else neutral++;
    }
    return { p1, p2, neutral, total: this.owner.length };
  }

  /**
   * Returns per-row counts for fast victory & HUD inspection.
   */
  getRowStats(r) {
    let p1 = 0;
    let p2 = 0;
    const base = r * this.size;
    for (let c = 0; c < this.size; c++) {
      const o = this.owner[base + c];
      if (o === PLAYER.P1) p1++;
      else if (o === PLAYER.P2) p2++;
    }
    return { row: r, p1, p2, neutral: this.size - p1 - p2 };
  }

  serialize() {
    return {
      presetId: this.presetId,
      owner: Array.from(this.owner),
      fortified: Array.from(this.fortified),
      relayCooldowns: Array.from(this.relayCooldowns.entries()),
      virusSeeds: this.virusSeeds.map((s) => ({ ...s })),
    };
  }

  hydrate(data) {
    if (data.owner) this.owner.set(data.owner);
    if (data.fortified) this.fortified.set(data.fortified);
    this.relayCooldowns = new Map(data.relayCooldowns || []);
    this.virusSeeds = (data.virusSeeds || []).map((s) => ({ ...s }));
  }
}
