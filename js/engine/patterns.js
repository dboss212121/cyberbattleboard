/**
 * CyberBattleBoard — Spatial Pattern Generator & Shield Pattern Transforms
 * Pure coordinate math, zero DOM dependencies.
 */

import { opponentOf } from '../core/constants.js';

/**
 * Generates raw (r, c) coordinates for a Flip card centered at (row, col)
 * with given rotation (0, 1, 2, 3).
 */
export function generateBasePattern(board, card, row, col, rotation = 0, attackerId = 1) {
  const rot = ((rotation % 4) + 4) % 4;
  const n = board.size;
  const cells = [];

  const pushIfInBounds = (r, c) => {
    if (board.inBounds(r, c)) cells.push({ r, c });
  };

  switch (card.pattern) {
    case 'single': {
      pushIfInBounds(row, col);
      break;
    }

    case 'line2': {
      // Rotatable 2-tile domino: 0 -> right, 1 -> down, 2 -> left, 3 -> up
      const dirs = [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ];
      const [dr, dc] = dirs[rot];
      pushIfInBounds(row, col);
      pushIfInBounds(row + dr, col + dc);
      break;
    }

    case 'line3':
    case 'line5':
    case 'line7': {
      const len = card.pattern === 'line3' ? 3 : card.pattern === 'line5' ? 5 : 7;
      const half = Math.floor(len / 2);
      // 0: Horizontal, 1: Vertical, 2: Diag down-right, 3: Diag down-left
      const dirs = [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
      ];
      const [dr, dc] = dirs[card.pattern === 'line7' ? rot % 2 : rot];
      for (let i = -half; i <= half; i++) {
        pushIfInBounds(row + dr * i, col + dc * i);
      }
      break;
    }

    case 'cross': {
      // rot % 2 === 0 -> '+' cross radius 2 (9 tiles), 1 -> 'X' diagonal cross radius 2 (9 tiles)
      pushIfInBounds(row, col);
      const dirs =
        rot % 2 === 0
          ? [
              [-1, 0],
              [1, 0],
              [0, -1],
              [0, 1],
            ]
          : [
              [-1, -1],
              [-1, 1],
              [1, -1],
              [1, 1],
            ];
      for (const [dr, dc] of dirs) {
        for (let step = 1; step <= 2; step++) {
          pushIfInBounds(row + dr * step, col + dc * step);
        }
      }
      break;
    }

    case 'box2': {
      for (let dr = 0; dr <= 1; dr++) {
        for (let dc = 0; dc <= 1; dc++) {
          pushIfInBounds(row + dr, col + dc);
        }
      }
      break;
    }

    case 'box3': {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          pushIfInBounds(row + dr, col + dc);
        }
      }
      break;
    }

    case 'box5': {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          pushIfInBounds(row + dr, col + dc);
        }
      }
      break;
    }

    case 'fork': {
      // Y-shaped cyber conduit (8 tiles), rotated in 90-degree increments
      const baseOffsets = [
        [0, 0],
        [1, 0],
        [2, 0],
        [-1, -1],
        [-2, -2],
        [-1, 1],
        [-2, 2],
        [-1, 0],
      ];
      for (const [dr, dc] of baseOffsets) {
        const [rr, cc] = rotateOffset(dr, dc, rot);
        pushIfInBounds(row + rr, col + cc);
      }
      break;
    }

    case 'ring7': {
      // 7x7 hollow plasma ring + central 3x3 cross core (29 tiles)
      for (let dr = -3; dr <= 3; dr++) {
        for (let dc = -3; dc <= 3; dc++) {
          const onRim = Math.abs(dr) === 3 || Math.abs(dc) === 3;
          const onCore = Math.abs(dr) + Math.abs(dc) <= 1;
          if (onRim || onCore) {
            pushIfInBounds(row + dr, col + dc);
          }
        }
      }
      break;
    }

    case 'railgun': {
      // rot % 2 === 0: Entire Row; rot % 2 === 1: Entire Column
      if (rot % 2 === 0) {
        for (let c = 0; c < n; c++) pushIfInBounds(row, c);
      } else {
        for (let r = 0; r < n; r++) pushIfInBounds(r, col);
      }
      break;
    }

    case 'spy': {
      // Flood-fill connected enemy territory pocket starting from (row, col)
      const enemyId = opponentOf(attackerId);
      if (board.getOwner(row, col) !== enemyId) break;
      const maxTiles = board.preset.spyMaxTiles || 32;
      const visited = new Set();
      const queue = [{ r: row, c: col }];
      visited.add(board.idx(row, col));

      while (queue.length > 0 && cells.length < maxTiles) {
        const cur = queue.shift();
        cells.push(cur);
        const neighbors = [
          [cur.r - 1, cur.c],
          [cur.r + 1, cur.c],
          [cur.r, cur.c - 1],
          [cur.r, cur.c + 1],
        ];
        for (const [nr, nc] of neighbors) {
          if (!board.inBounds(nr, nc)) continue;
          const idx = board.idx(nr, nc);
          if (visited.has(idx)) continue;
          if (board.getOwner(nr, nc) === enemyId) {
            visited.add(idx);
            queue.push({ r: nr, c: nc });
          }
        }
      }
      break;
    }

    default:
      pushIfInBounds(row, col);
  }

  return deduplicateCells(cells);
}

/**
 * Returns relative offsets for a 5x5 preview glyph rendered onto the 3D card face.
 */
export function getCardPreviewOffsets(pattern) {
  switch (pattern) {
    case 'single':
      return [[0, 0]];
    case 'line2':
      return [
        [0, 0],
        [0, 1],
      ];
    case 'line3':
      return [
        [0, -1],
        [0, 0],
        [0, 1],
      ];
    case 'line5':
      return [
        [0, -2],
        [0, -1],
        [0, 0],
        [0, 1],
        [0, 2],
      ];
    case 'line7':
      return [
        [0, -2],
        [0, -1],
        [0, 0],
        [0, 1],
        [0, 2],
        [-1, 0],
        [1, 0],
      ];
    case 'cross':
      return [
        [0, 0],
        [-1, 0],
        [-2, 0],
        [1, 0],
        [2, 0],
        [0, -1],
        [0, -2],
        [0, 1],
        [0, 2],
      ];
    case 'box2':
      return [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ];
    case 'box3': {
      const out = [];
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) out.push([r, c]);
      return out;
    }
    case 'box5': {
      const out = [];
      for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) out.push([r, c]);
      return out;
    }
    case 'fork':
      return [
        [0, 0],
        [1, 0],
        [2, 0],
        [-1, -1],
        [-2, -2],
        [-1, 1],
        [-2, 2],
        [-1, 0],
      ];
    case 'ring7': {
      const out = [];
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          if (Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0)) out.push([r, c]);
        }
      }
      return out;
    }
    case 'railgun':
      return [
        [0, -2],
        [0, -1],
        [0, 0],
        [0, 1],
        [0, 2],
      ];
    case 'spy':
      return [
        [0, 0],
        [-1, 0],
        [0, 1],
        [1, 1],
        [-1, -1],
        [1, 0],
      ];
    default:
      return [[0, 0]];
  }
}

export function rotateOffset(dr, dc, rot) {
  let r = dr;
  let c = dc;
  for (let i = 0; i < rot; i++) {
    const nextR = c;
    const nextC = -r;
    r = nextR;
    c = nextC;
  }
  return [r, c];
}

export function deduplicateCells(cells) {
  const seen = new Set();
  const out = [];
  for (const cell of cells) {
    const key = `${cell.r},${cell.c}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cell);
    }
  }
  return out;
}

/**
 * Generates diamond burst coordinates around (row, col) with Manhattan radius.
 */
export function generateDiamondBurst(board, row, col, radius) {
  const out = [];
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      if (Math.abs(dr) + Math.abs(dc) <= radius) {
        const r = row + dr;
        const c = col + dc;
        if (board.inBounds(r, c)) out.push({ r, c });
      }
    }
  }
  return out;
}
