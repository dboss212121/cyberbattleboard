/**
 * CyberBattleBoard — Shield Intercept Detection & Reaction Transformations
 */

import { CARD_CATEGORY, LANDMARK, PLAYER } from '../core/constants.js';
import { deduplicateCells, generateBasePattern } from '../engine/patterns.js';

/**
 * Determines whether a pending Flip or Tech action warrants triggering a
 * defensive Shield Intercept window for `defender`.
 */
export function shouldTriggerShieldIntercept(board, defender, pendingAction) {
  if (!defender || defender.shields.length === 0) return false;

  if (pendingAction.type === 'tech') {
    return true;
  }

  if (pendingAction.type === 'flip') {
    const { card, cells } = pendingAction;
    if (card.tier === 'elite') return true;
    const defHomeZone = defender.id === PLAYER.P1 ? 'p1_home' : 'p2_home';
    const defBackZone = defender.id === PLAYER.P1 ? 'p1_backline' : 'p2_backline';

    for (const { r, c } of cells) {
      if (board.getOwner(r, c) === defender.id) return true;
      const zone = board.getRowZone(r);
      if (zone === defHomeZone || zone === defBackZone || zone === 'midline') return true;
      const lm = board.getLandmark(r, c);
      if (lm === LANDMARK.TRADING_POST || lm === LANDMARK.RELAY_NODE || lm === LANDMARK.FORGE_CORE) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Applies a chosen Shield card ('minimize' | 'deflect' | 'reflect' | 'cancel')
 * to a pending Flip action. Returns `{ cancelled, effectiveOwnerId, cells, anchorRow, anchorCol, rotation, summary }`.
 */
export function transformFlipWithShield(board, pendingAction, shieldCard, defenderId) {
  const { attackerId, card, row, col, rotation, cells } = pendingAction;

  if (!shieldCard) {
    return {
      cancelled: false,
      shieldKey: null,
      effectiveOwnerId: attackerId,
      cells,
      anchorRow: row,
      anchorCol: col,
      rotation,
      summary: null,
    };
  }

  switch (shieldCard.effect) {
    case 'cancel': {
      return {
        cancelled: true,
        shieldKey: 'cancel',
        effectiveOwnerId: attackerId,
        cells: [],
        anchorRow: row,
        anchorCol: col,
        rotation,
        summary: `${card.name} completely nullified by CANCEL barrier!`,
      };
    }

    case 'minimize': {
      // Keep closest ~45% of cells to anchor (clipped to max 12 for Railgun/large patterns)
      const sorted = [...cells].sort((a, b) => {
        const da = Math.abs(a.r - row) + Math.abs(a.c - col);
        const db = Math.abs(b.r - row) + Math.abs(b.c - col);
        return da - db;
      });
      const targetCount =
        card.pattern === 'railgun'
          ? Math.max(6, Math.round(board.size * 0.24))
          : Math.max(1, Math.ceil(sorted.length * 0.45));
      const shrunk = sorted.slice(0, targetCount);

      return {
        cancelled: false,
        shieldKey: 'minimize',
        effectiveOwnerId: attackerId,
        cells: shrunk,
        anchorRow: row,
        anchorCol: col,
        rotation,
        summary: `MINIMIZE compressed ${card.name} (${cells.length} → ${shrunk.length} tiles).`,
      };
    }

    case 'deflect': {
      // Rotate pattern 90° and push anchor 5 rows back toward attacker's side
      const newRot = (rotation + 1) % 4;
      const pushDir = attackerId === PLAYER.P1 ? -1 : 1;
      const shiftAmt = Math.max(3, Math.round(board.size * 0.12));
      const newRow = Math.max(0, Math.min(board.size - 1, row + pushDir * shiftAmt));
      const newCol = Math.max(0, Math.min(board.size - 1, col + (col < board.size / 2 ? 3 : -3)));

      let deflectedCells;
      if (card.pattern === 'spy') {
        // Deflected Spy glances off to a small 3-tile neutral blip near shifted anchor
        deflectedCells = generateBasePattern(board, { pattern: 'line3' }, newRow, newCol, newRot, attackerId);
      } else {
        deflectedCells = generateBasePattern(board, card, newRow, newCol, newRot, attackerId);
      }

      return {
        cancelled: false,
        shieldKey: 'deflect',
        effectiveOwnerId: attackerId,
        cells: deflectedCells,
        anchorRow: newRow,
        anchorCol: newCol,
        rotation: newRot,
        summary: `DEFLECT redirected ${card.name} 90° to R${newRow + 1}:C${newCol + 1}!`,
      };
    }

    case 'reflect': {
      // Mirror cells across horizontal midline back onto the attacker's half, owned by defender!
      const n = board.size;
      const mirrored = deduplicateCells(
        cells
          .map(({ r, c }) => ({
            r: n - 1 - r,
            c,
          }))
          .filter(({ r, c }) => board.inBounds(r, c))
      );

      return {
        cancelled: false,
        shieldKey: 'reflect',
        effectiveOwnerId: defenderId,
        cells: mirrored,
        anchorRow: n - 1 - row,
        anchorCol: col,
        rotation,
        summary: `REFLECT bounced ${card.name} straight back into enemy territory!`,
      };
    }

    default:
      return {
        cancelled: false,
        shieldKey: null,
        effectiveOwnerId: attackerId,
        cells,
        anchorRow: row,
        anchorCol: col,
        rotation,
        summary: null,
      };
  }
}

/**
 * Applies a chosen Shield card to an incoming Tech card.
 * Returns `{ cancelled, reflected, minimized, summary }`.
 */
export function transformTechWithShield(card, shieldCard) {
  if (!shieldCard) {
    return { cancelled: false, reflected: false, minimized: false, shieldKey: null, summary: null };
  }

  switch (shieldCard.effect) {
    case 'cancel':
      return {
        cancelled: true,
        reflected: false,
        minimized: false,
        shieldKey: 'cancel',
        summary: `CANCEL firewall completely blocked ${card.name}!`,
      };
    case 'deflect':
      return {
        cancelled: true,
        reflected: false,
        minimized: false,
        shieldKey: 'deflect',
        summary: `DEFLECT grounded ${card.name} into empty cyberspace!`,
      };
    case 'reflect':
      return {
        cancelled: false,
        reflected: true,
        minimized: false,
        shieldKey: 'reflect',
        summary: `REFLECT mirrored ${card.name} right back at its sender!`,
      };
    case 'minimize':
      return {
        cancelled: false,
        reflected: false,
        minimized: true,
        shieldKey: 'minimize',
        summary: `MINIMIZE damped ${card.name}'s cyber payload.`,
      };
    default:
      return { cancelled: false, reflected: false, minimized: false, shieldKey: null, summary: null };
  }
}
