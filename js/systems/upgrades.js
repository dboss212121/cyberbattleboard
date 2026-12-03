/**
 * CyberBattleBoard — Permanent Upgrade Forge System
 */

import { GAME_CONFIG } from '../core/constants.js';
import { UPGRADE_CARDS } from '../core/cardsData.js';

export function getAvailableUpgrades(player) {
  return Object.values(UPGRADE_CARDS).filter((u) => !player.hasUpgrade(u.key));
}

/**
 * Checks whether `player` meets the Upgrade Forge requirement:
 * - Controls at least 1 tile of the Contested Center Forge Core on the Midline
 * - Holds at least UPGRADE_MIN_HAND (3) total cards in hand (entire hand is sacrificed)
 * - Does not already own `upgradeKey`
 */
export function canForgeUpgrade(board, player, upgradeKey) {
  if (!UPGRADE_CARDS[upgradeKey]) {
    return { ok: false, reason: 'Unknown upgrade module.' };
  }
  if (player.hasUpgrade(upgradeKey)) {
    return { ok: false, reason: 'Upgrade already installed.' };
  }
  if (!board.controlsForgeCore(player.id)) {
    return {
      ok: false,
      reason: 'Control the Center Forge Core (Midline) with an Adjacent card to unlock.',
    };
  }
  if (player.hand.length < GAME_CONFIG.UPGRADE_MIN_HAND) {
    return {
      ok: false,
      reason: `Requires at least ${GAME_CONFIG.UPGRADE_MIN_HAND} cards in hand (entire hand is sacrificed).`,
    };
  }
  return { ok: true };
}

/**
 * Forges a permanent Upgrade:
 * Discards player's entire hand, permanently activates upgrade, and draws 1 reboot card.
 */
export function forgeUpgrade(board, player, upgradeKey, rng = Math.random) {
  const check = canForgeUpgrade(board, player, upgradeKey);
  if (!check.ok) return { ok: false, error: check.reason };

  const discarded = player.discardHandAll();
  player.upgrades.add(upgradeKey);
  const rebootDraw = player.drawOne(rng);

  return {
    ok: true,
    upgrade: UPGRADE_CARDS[upgradeKey],
    discarded,
    rebootCard: rebootDraw.card || null,
  };
}
