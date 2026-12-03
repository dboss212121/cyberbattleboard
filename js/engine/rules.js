/**
 * CyberBattleBoard — Placement Validation, Flip Resolution, Cascades, & Victory Rules
 * Pure headless rule engine completely separated from UI/rendering.
 */

import { GAME_CONFIG, LANDMARK, PLACEMENT, PLAYER, opponentOf } from '../core/constants.js';
import { deduplicateCells, generateBasePattern, generateDiamondBurst } from './patterns.js';

/**
 * Checks whether a given coordinate (r, c) is within Chebyshev distance `reach`
 * of any tile owned by `playerId`.
 */
export function isNearFriendlyTerritory(board, playerId, r, c, reach = 1) {
  for (let dr = -reach; dr <= reach; dr++) {
    for (let dc = -reach; dc <= reach; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (board.inBounds(nr, nc) && board.getOwner(nr, nc) === playerId) {
        return true;
      }
    }
  }
  return board.getOwner(r, c) === playerId;
}

/**
 * Validates whether `player` can deploy `card` at `(row, col)` with `rotation`.
 * Returns `{ valid: boolean, reason?: string, cells: Array<{r,c}> }`.
 */
export function validateFlipPlacement(board, player, card, row, col, rotation = 0) {
  if (!board.inBounds(row, col)) {
    return { valid: false, reason: 'Out of bounds', cells: [] };
  }

  const enemyId = opponentOf(player.id);
  const cells = generateBasePattern(board, card, row, col, rotation, player.id);

  if (card.placement === PLACEMENT.ENEMY_ONLY) {
    if (board.getOwner(row, col) !== enemyId) {
      return {
        valid: false,
        reason: 'Spy must target an enemy-controlled tile.',
        cells: [],
      };
    }
    return { valid: cells.length > 0, cells };
  }

  if (card.placement === PLACEMENT.FREE) {
    // Contested Center Forge Core is immune to Free-Placement drops — must be captured with Adjacent cards!
    const allowedCells = cells.filter(
      ({ r, c }) => board.getLandmark(r, c) !== LANDMARK.FORGE_CORE
    );
    if (allowedCells.length === 0) {
      return {
        valid: false,
        reason: 'Center Forge Core is immune to Free-Placement cards — capture with an Adjacent card!',
        cells: [],
      };
    }
    return { valid: true, cells: allowedCells };
  }

  // ADJACENT placement: at least one tile of the pattern must be within `reach` of friendly turf
  const reach = player.hasUpgrade('neural_overclock') ? 1 + GAME_CONFIG.OVERCLOCK_REACH : 1;
  const touchesFriendly = cells.some(({ r, c }) =>
    isNearFriendlyTerritory(board, player.id, r, c, reach)
  );

  if (!touchesFriendly) {
    return {
      valid: false,
      reason:
        reach > 1
          ? `Must deploy within ${reach} tiles of your territory.`
          : 'Must be adjacent to your territory.',
      cells,
    };
  }

  return { valid: true, cells };
}

/**
 * Computes Flip-on-Touch bonus tiles when a pattern touches enemy territory.
 * Expands organically into adjacent enemy tiles up to `card.chainBonus`.
 */
export function computeFlipOnTouchBonus(board, card, baseCells, attackerId) {
  if (!card.flipOnTouch || !card.chainBonus) return [];
  const enemyId = opponentOf(attackerId);
  const baseSet = new Set(baseCells.map(({ r, c }) => `${r},${c}`));

  // Find base cells that directly hit or touch enemy territory
  let touchedEnemy = false;
  const frontier = [];

  for (const { r, c } of baseCells) {
    if (board.getOwner(r, c) === enemyId) touchedEnemy = true;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      const key = `${nr},${nc}`;
      if (board.inBounds(nr, nc) && !baseSet.has(key) && board.getOwner(nr, nc) === enemyId) {
        touchedEnemy = true;
        frontier.push({ r: nr, c: nc });
      }
    }
  }

  if (!touchedEnemy) return [];

  const uniqueFrontier = deduplicateCells(frontier);
  return uniqueFrontier.slice(0, card.chainBonus);
}

/**
 * Computes Attack Booster bonus frontier tiles adjacent to the played pattern.
 */
export function computeAttackBoosterTiles(board, baseCells, attackerId, count, rng = Math.random) {
  if (!count || baseCells.length === 0) return [];
  const baseSet = new Set(baseCells.map(({ r, c }) => `${r},${c}`));
  const candidates = [];
  const seen = new Set();

  for (const { r, c } of baseCells) {
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      const key = `${nr},${nc}`;
      if (
        board.inBounds(nr, nc) &&
        !baseSet.has(key) &&
        !seen.has(key) &&
        board.getOwner(nr, nc) !== attackerId
      ) {
        seen.add(key);
        candidates.push({ r: nr, c: nc });
      }
    }
  }

  // Deterministic-compatible Fisher-Yates pick
  const picked = [];
  for (let i = 0; i < count && candidates.length > 0; i++) {
    const idx = Math.floor(rng() * candidates.length);
    picked.push(candidates.splice(idx, 1)[0]);
  }
  return picked;
}

/**
 * Executes territory flip resolution for a finalized list of cells.
 * Handles Bunker armor, Flip-on-Touch chains, Attack Booster surge,
 * Relay Node cascades, and Virus Seed planting.
 * Returns a detailed resolution report for VFX, Audio, and AI Comms.
 */
export function resolveFlipOnBoard(
  board,
  attacker,
  card,
  targetCells,
  { effectiveOwnerId = attacker.id, skipUpgrades = false, rng = Math.random } = {}
) {
  const flipped = [];
  const bunkerStripped = [];
  const chainTiles = [];
  const boosterTiles = [];
  const triggeredRelays = [];
  const cascadeTiles = [];

  const applyCellList = (cells, collector) => {
    for (const { r, c } of cells) {
      if (!board.inBounds(r, c)) continue;
      if (card.placement === PLACEMENT.FREE && board.getLandmark(r, c) === LANDMARK.FORGE_CORE) {
        continue;
      }
      const idx = board.idx(r, c);
      const prevOwner = board.owner[idx];

      // Bunker fortification check (blocks first non-piercing enemy hit)
      if (
        prevOwner !== PLAYER.NONE &&
        prevOwner !== effectiveOwnerId &&
        board.fortified[idx] > 0 &&
        !card.pierceBunkers
      ) {
        board.fortified[idx] = 0;
        bunkerStripped.push({ r, c });
        continue;
      }

      if (prevOwner !== effectiveOwnerId) {
        board.owner[idx] = effectiveOwnerId;
        board.fortified[idx] = 0;
        const entry = { r, c, prevOwner, newOwner: effectiveOwnerId };
        flipped.push(entry);
        if (collector) collector.push(entry);

        // Trigger Relay Node cascade if newly captured and off cooldown
        if (board.isRelayReady(r, c)) {
          board.relayCooldowns.set(idx, GAME_CONFIG.RELAY_COOLDOWN_TURNS);
          triggeredRelays.push({ r, c });
        }
      }
    }
  };

  // 1. Apply primary cells
  applyCellList(targetCells, null);

  // 2. Flip-on-Touch viral chain
  const touchCells = computeFlipOnTouchBonus(board, card, targetCells, effectiveOwnerId);
  if (touchCells.length > 0) {
    applyCellList(touchCells, chainTiles);
  }

  // 3. Attack Booster upgrade surge
  if (!skipUpgrades && effectiveOwnerId === attacker.id && attacker.hasUpgrade('attack_booster')) {
    const boost = computeAttackBoosterTiles(
      board,
      [...targetCells, ...touchCells],
      effectiveOwnerId,
      GAME_CONFIG.ATTACK_BOOSTER_TILES,
      rng
    );
    applyCellList(boost, boosterTiles);
  }

  // 4. Resolve triggered Neural Relay Node cascades (7x7 / 5x5 diamond pulse!)
  for (const relay of triggeredRelays) {
    const burst = generateDiamondBurst(board, relay.r, relay.c, board.preset.relayRadius);
    for (const { r, c } of burst) {
      const idx = board.idx(r, c);
      const prevOwner = board.owner[idx];
      if (prevOwner !== effectiveOwnerId) {
        board.owner[idx] = effectiveOwnerId;
        board.fortified[idx] = 0;
        const entry = { r, c, prevOwner, newOwner: effectiveOwnerId };
        flipped.push(entry);
        cascadeTiles.push(entry);
      }
    }
  }

  // 5. Plant Virus Seed if applicable
  if (card.plantsVirus && targetCells.length > 0) {
    const anchor = targetCells[0];
    board.virusSeeds.push({
      owner: effectiveOwnerId,
      row: anchor.r,
      col: anchor.c,
      turnsLeft: GAME_CONFIG.VIRUS_GROWTH_TURNS,
    });
  }

  // 6. Refresh fortifications for owned bunkers
  board.refreshBunkerFortifications();

  const enemyTilesFlipped = flipped.filter(
    (f) => f.prevOwner !== PLAYER.NONE && f.prevOwner !== effectiveOwnerId
  ).length;

  return {
    effectiveOwnerId,
    flipped,
    bunkerStripped,
    chainTiles,
    boosterTiles,
    triggeredRelays,
    cascadeTiles,
    totalFlipped: flipped.length,
    enemyTilesFlipped,
  };
}

/**
 * Advances living Virus Seeds owned by `playerId` at start of their turn.
 */
export function growVirusSeeds(board, playerId, rng = Math.random) {
  const grown = [];
  const remaining = [];

  for (const seed of board.virusSeeds) {
    if (seed.owner !== playerId) {
      remaining.push(seed);
      continue;
    }

    // Only grow if seed anchor is still owned by this player
    if (board.getOwner(seed.row, seed.col) === playerId && seed.turnsLeft > 0) {
      // Find nearby non-friendly tiles within radius 3 of seed
      const candidates = [];
      for (let dr = -3; dr <= 3; dr++) {
        for (let dc = -3; dc <= 3; dc++) {
          const r = seed.row + dr;
          const c = seed.col + dc;
          if (
            board.inBounds(r, c) &&
            board.getOwner(r, c) !== playerId &&
            isNearFriendlyTerritory(board, playerId, r, c, 1)
          ) {
            candidates.push({ r, c });
          }
        }
      }

      for (let i = 0; i < GAME_CONFIG.VIRUS_GROWTH_TILES && candidates.length > 0; i++) {
        const pickIdx = Math.floor(rng() * candidates.length);
        const { r, c } = candidates.splice(pickIdx, 1)[0];
        const prevOwner = board.getOwner(r, c);
        board.setOwner(r, c, playerId);
        grown.push({ r, c, prevOwner, newOwner: playerId });
      }

      seed.turnsLeft -= 1;
      if (seed.turnsLeft > 0) remaining.push(seed);
    }
  }

  board.virusSeeds = remaining;
  return grown;
}

/**
 * Evaluates full victory progress & row-by-row telemetry for both players.
 *
 * Victory requires BOTH:
 *   Condition 1: Control >= homeRowsRequired of your Home Sector rows
 *                (P1: Rows 1..15, P2: Rows 36..50 on 50x50).
 *                A home row is controlled when you hold >= homeRowTileMin tiles
 *                AND strictly more tiles than your opponent in that row.
 *   Condition 2: EITHER
 *     2A (Midline Supremacy): Hold majority (>= majorityThreshold) on BOTH Midline rows (25 & 26)
 *     2B (Backline Breach):   Hold majority (>= majorityThreshold) on Opponent's Back Row.
 */
export function evaluateVictoryState(board) {
  const n = board.size;
  const { homeRowCount, homeRowsRequired, homeRowTileMin, midRows, majorityThreshold } =
    board.preset;

  const rowControl = new Uint8Array(n); // 0 = contested/neutral, 1 = P1 controls, 2 = P2 controls
  const rowStats = [];

  let p1HomeControlled = 0;
  let p2HomeControlled = 0;
  let p1TotalTiles = 0;
  let p2TotalTiles = 0;

  for (let r = 0; r < n; r++) {
    const st = board.getRowStats(r);
    rowStats.push(st);
    p1TotalTiles += st.p1;
    p2TotalTiles += st.p2;

    const isMid = midRows.includes(r);
    const isBack = r === 0 || r === n - 1;
    const minNeeded = isMid || isBack ? majorityThreshold : homeRowTileMin;

    if (st.p1 >= minNeeded && st.p1 > st.p2) {
      rowControl[r] = PLAYER.P1;
    } else if (st.p2 >= minNeeded && st.p2 > st.p1) {
      rowControl[r] = PLAYER.P2;
    }

    if (r < homeRowCount && rowControl[r] === PLAYER.P1) {
      p1HomeControlled++;
    }
    if (r >= n - homeRowCount && rowControl[r] === PLAYER.P2) {
      p2HomeControlled++;
    }
  }

  const midA = rowStats[midRows[0]];
  const midB = rowStats[midRows[1]];
  const p1Back = rowStats[0];
  const p2Back = rowStats[n - 1];

  const p1Status = {
    playerId: PLAYER.P1,
    totalTiles: p1TotalTiles,
    homeControlled: p1HomeControlled,
    homeRequired: homeRowsRequired,
    homeTotal: homeRowCount,
    cond1Met: p1HomeControlled >= homeRowsRequired,
    midRowATiles: midA.p1,
    midRowBTiles: midB.p1,
    majorityThreshold,
    cond2AMet: midA.p1 >= majorityThreshold && midB.p1 >= majorityThreshold,
    enemyBackTiles: p2Back.p1,
    cond2BMet: p2Back.p1 >= majorityThreshold,
    controlsTradingPost: board.controlsTradingPost(PLAYER.P1),
  };
  p1Status.cond2Met = p1Status.cond2AMet || p1Status.cond2BMet;
  p1Status.won = p1Status.cond1Met && p1Status.cond2Met;
  p1Status.winType = p1Status.won
    ? p1Status.cond2BMet
      ? 'BACKLINE_BREACH'
      : 'MIDLINE_DOMINATION'
    : null;

  const p2Status = {
    playerId: PLAYER.P2,
    totalTiles: p2TotalTiles,
    homeControlled: p2HomeControlled,
    homeRequired: homeRowsRequired,
    homeTotal: homeRowCount,
    cond1Met: p2HomeControlled >= homeRowsRequired,
    midRowATiles: midA.p2,
    midRowBTiles: midB.p2,
    majorityThreshold,
    cond2AMet: midA.p2 >= majorityThreshold && midB.p2 >= majorityThreshold,
    enemyBackTiles: p1Back.p2,
    cond2BMet: p1Back.p2 >= majorityThreshold,
    controlsTradingPost: board.controlsTradingPost(PLAYER.P2),
  };
  p2Status.cond2Met = p2Status.cond2AMet || p2Status.cond2BMet;
  p2Status.won = p2Status.cond1Met && p2Status.cond2Met;
  p2Status.winType = p2Status.won
    ? p2Status.cond2BMet
      ? 'BACKLINE_BREACH'
      : 'MIDLINE_DOMINATION'
    : null;

  let winner = PLAYER.NONE;
  let winType = null;
  if (p1Status.won && !p2Status.won) {
    winner = PLAYER.P1;
    winType = p1Status.winType;
  } else if (p2Status.won && !p1Status.won) {
    winner = PLAYER.P2;
    winType = p2Status.winType;
  } else if (p1Status.won && p2Status.won) {
    // Rare simultaneous trigger (e.g. Reflect): tie-break by total tiles
    winner = p1TotalTiles >= p2TotalTiles ? PLAYER.P1 : PLAYER.P2;
    winType = winner === PLAYER.P1 ? p1Status.winType : p2Status.winType;
  }

  return {
    winner,
    winType,
    rowControl,
    rowStats,
    players: {
      [PLAYER.P1]: p1Status,
      [PLAYER.P2]: p2Status,
    },
  };
}
