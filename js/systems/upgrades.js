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
 * - Has at least 1 Pistol card in hand
 * - Has at least UPGRADE_MIN_HAND (2) total cards in hand (since entire hand is sacrificed)
 * - Does not already own `upgradeKey`
 */
export function canForgeUpgrade(player, upgradeKey) {
  if (!UPGRADE_CARDS[upgradeKey]) {
    return { ok: false, reason: 'Unknown upgrade module.' };
  }
  if (player.hasUpgrade(upgradeKey)) {
    return { ok: false, reason: 'Upgrade already installed.' };
  }
  if (!player.hasPistol()) {
    return { ok: false, reason: 'Requires at least 1 Pistol card in hand.' };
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
export function forgeUpgrade(player, upgradeKey, rng = Math.random) {
  const check = canForgeUpgrade(player, upgradeKey);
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
