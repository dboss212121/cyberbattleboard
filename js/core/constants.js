/**
 * CyberBattleBoard — Core Constants & Presets
 * Pure data definitions with zero DOM/rendering dependencies.
 */

export const PLAYER = {
  NONE: 0,
  P1: 1, // Purple — Rows 1..15 (backline Row 1)
  P2: 2, // Teal   — Rows 36..50 (backline Row 50)
};

export const PLAYER_META = {
  [PLAYER.P1]: {
    id: PLAYER.P1,
    code: 'P1',
    factionName: 'AMETHYST PROTOCOL',
    colorName: 'Purple',
    primary: '#b462ff',
    bright: '#dcadff',
    deep: '#3f1566',
    glow: 'rgba(180, 98, 255, 0.55)',
  },
  [PLAYER.P2]: {
    id: PLAYER.P2,
    code: 'P2',
    factionName: 'CRYO-TEAL SYNDICATE',
    colorName: 'Teal',
    primary: '#14f1d9',
    bright: '#8cfdf0',
    deep: '#074645',
    glow: 'rgba(20, 241, 217, 0.55)',
  },
};

export const CARD_CATEGORY = {
  FLIP: 'flip',
  TECH: 'tech',
  SHIELD: 'shield',
  UPGRADE: 'upgrade',
};

export const PLACEMENT = {
  ADJACENT: 'adjacent',
  FREE: 'free',
  ENEMY_ONLY: 'enemy_only',
};

export const LANDMARK = {
  NONE: 0,
  TRADING_POST: 1,
  RELAY_NODE: 2,
  FORGE_CORE: 3,
};

export const BOARD_PRESETS = {
  classic: {
    id: 'classic',
    label: '50×50 Classic Grid',
    subtitle: 'Full 2,500-tile cyber battlefield • Rows 1–15 / 36–50',
    size: 50,
    homeRowCount: 15, // P1: 0..14 (Rows 1-15), P2: 35..49 (Rows 36-50)
    midRows: [24, 25], // 0-indexed Rows 25 & 26
    homeRowsRequired: 12, // Must control 12 of 15 home rows
    homeRowTileMin: 12, // At least 12 tiles (24%) + more than opponent to control a home row
    majorityThreshold: 26, // Strictly >50% of 50 tiles for Midline & Backline Breach
    relayRadius: 3, // Diamond burst (25 tiles)
    spyMaxTiles: 20, // Captures disconnected enemy pockets without erasing an entire backline
  },
  blitz: {
    id: 'blitz',
    label: '24×24 Blitz Grid',
    subtitle: 'Fast-paced 576-tile tactical skirmish • Rows 1–8 / 17–24',
    size: 24,
    homeRowCount: 8, // P1: 0..7 (Rows 1-8), P2: 16..23 (Rows 17-24)
    midRows: [11, 12], // 0-indexed Rows 12 & 13
    homeRowsRequired: 6, // Must control 6 of 8 home rows
    homeRowTileMin: 6, // At least 6 tiles (25%) + more than opponent
    majorityThreshold: 13, // Strictly >50% of 24 tiles
    relayRadius: 2, // Diamond burst (13 tiles)
    spyMaxTiles: 12,
  },
};

export const GAME_CONFIG = {
  STARTING_HAND_SIZE: 5,
  MAX_HAND_SIZE: 8,
  MAX_SHIELDS: 3,
  TRADING_POST_SLOTS: 3,
  TRADING_POST_BASE_COST: 3,
  SHIELD_MARKET_COST: 2,
  UPGRADE_MIN_HAND: 3,
  RELAY_COOLDOWN_TURNS: 5,
  VIRUS_GROWTH_TURNS: 2,
  VIRUS_GROWTH_TILES: 3,
  ATTACK_BOOSTER_TILES: 2,
  OVERCLOCK_REACH: 2,
  AEGIS_INTERVAL: 3,
};

export const PHASE = {
  LOBBY: 'lobby',
  RAPID_UPLINK_DISCARD: 'rapid_uplink_discard',
  ACTION: 'action',
  SHIELD_REACTION: 'shield_reaction',
  GAME_OVER: 'game_over',
};

export function opponentOf(playerId) {
  return playerId === PLAYER.P1 ? PLAYER.P2 : PLAYER.P1;
}
