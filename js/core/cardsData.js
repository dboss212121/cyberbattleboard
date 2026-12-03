/**
 * CyberBattleBoard — Card, Shield, & Permanent Upgrade Definitions
 * Includes all cards from the project specification plus tactical expansions.
 */

import { CARD_CATEGORY, PLACEMENT } from './constants.js';

export const FLIP_CARDS = {
  pistol: {
    key: 'pistol',
    name: 'Pistol',
    code: 'PST',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'single',
    rotatable: false,
    flipOnTouch: false,
    isUpgradeKey: true,
    accent: '#5be9ff',
    tagline: 'Precision 1-tile ping • Upgrade Forge Key',
    description:
      'Deploy on any single tile to snipe a Relay or Trading Post. Hold at least one Pistol to unlock the Upgrade Forge.',
    deckCopies: 7,
  },
  drone: {
    key: 'drone',
    name: 'Drone',
    code: 'DRN',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'single',
    rotatable: false,
    flipOnTouch: false,
    drawOnPlay: 1,
    accent: '#39f0cf',
    tagline: 'Recon 1-tile strike • Draw +1 card',
    description:
      'Free placement on any tile. Immediately cycles your uplink by drawing 1 fresh card.',
    deckCopies: 5,
  },
  trident: {
    key: 'trident',
    name: 'Trident',
    code: 'TRD',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'line3',
    rotatable: true,
    flipOnTouch: true,
    chainBonus: 2,
    accent: '#28e7d5',
    tagline: '3-tile lance • Flip-on-Touch (+2 surge)',
    description:
      'Rotatable 3-tile line anchored to friendly turf. Touching enemy tiles arcs +2 viral tiles into their flank.',
    deckCopies: 6,
  },
  longshot: {
    key: 'longshot',
    name: 'Longshot',
    code: 'LNG',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'line5',
    rotatable: true,
    flipOnTouch: true,
    chainBonus: 3,
    accent: '#23d4ff',
    tagline: '5-tile vector • Flip-on-Touch (+3 surge)',
    description:
      'Long-range 5-tile beam rotatable across 4 axes. Pierces +3 bonus enemy tiles on contact.',
    deckCopies: 5,
  },
  crossfire: {
    key: 'crossfire',
    name: 'Crossfire',
    code: 'XFR',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'cross',
    rotatable: true,
    flipOnTouch: false,
    accent: '#49f7b7',
    tagline: '9-tile + / × cross burst',
    description:
      'Projects a balanced 9-tile cross pattern (+ or ×). Ideal for sweeping through Home Sector rows.',
    deckCopies: 5,
  },
  shotgun: {
    key: 'shotgun',
    name: 'Shotgun',
    code: 'SHG',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'box3',
    rotatable: false,
    flipOnTouch: false,
    accent: '#1be6c9',
    tagline: '3×3 dense blast (9 tiles)',
    description:
      'Heavy close-quarters 3×3 capture block adjacent to your territory. Reliable frontline muscle.',
    deckCopies: 6,
  },
  grenade: {
    key: 'grenade',
    name: 'Grenade',
    code: 'GRN',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'box3',
    rotatable: false,
    flipOnTouch: false,
    accent: '#ff9654',
    tagline: '3×3 drop anywhere (9 tiles)',
    description:
      'Free-placement 3×3 blast. Drop behind enemy lines, contest the Midline, or seize a distant Relay.',
    deckCopies: 4,
  },
  emp_wave: {
    key: 'emp_wave',
    name: 'EMP Wave',
    code: 'EMP',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'line7',
    rotatable: true,
    flipOnTouch: false,
    pierceBunkers: true,
    accent: '#63b8ff',
    tagline: '7-tile sweeping wave • Breaks Bunkers',
    description:
      'Wide 7-tile electromagnetic arc that strips fortified Midline Bunkers in a single strike.',
    deckCopies: 4,
  },
  prism_fork: {
    key: 'prism_fork',
    name: 'Prism Fork',
    code: 'PFK',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'fork',
    rotatable: true,
    flipOnTouch: true,
    chainBonus: 2,
    accent: '#3be8f5',
    tagline: '8-tile Y-conduit • Flip-on-Touch',
    description:
      'Branched cyber-conduit that forks around obstacles and leaps onto adjacent enemy clusters.',
    deckCopies: 4,
  },
  virus_seed: {
    key: 'virus_seed',
    name: 'Virus Seed',
    code: 'VRS',
    tier: 'core',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'box2',
    rotatable: false,
    flipOnTouch: true,
    chainBonus: 2,
    plantsVirus: true,
    accent: '#82ff75',
    tagline: '2×2 living malware • Grows for 2 turns',
    description:
      'Free placement. Plants a living 2×2 core that spreads +3 adjacent tiles automatically at the start of your next 2 turns.',
    deckCopies: 3,
  },

  // --- Trading Post Elite Flip Cards ---
  nova_grid: {
    key: 'nova_grid',
    name: 'Nova Grid',
    code: 'NVA',
    tier: 'elite',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'box5',
    rotatable: false,
    flipOnTouch: false,
    accent: '#30fff0',
    tagline: '5×5 sector surge (25 tiles)',
    description:
      'Elite Trading Post payload. Claims an entire 5×5 sector adjacent to your front.',
    marketWeight: 3,
  },
  carpet_bomb: {
    key: 'carpet_bomb',
    name: 'Carpet Bomb',
    code: 'CRB',
    tier: 'elite',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'box5',
    rotatable: false,
    flipOnTouch: false,
    accent: '#ff7066',
    tagline: '5×5 orbital strike anywhere (25 tiles)',
    description:
      'Elite free-placement 5×5 devastation. Shatters enemy home rows or locks down the Midline.',
    marketWeight: 3,
  },
  railgun: {
    key: 'railgun',
    name: 'Railgun',
    code: 'RLG',
    tier: 'elite',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ADJACENT,
    pattern: 'railgun',
    rotatable: true,
    flipOnTouch: false,
    pierceBunkers: true,
    accent: '#ffe169',
    tagline: 'ENTIRE ROW OR COLUMN • Pierces all',
    description:
      'Apex weapon. Fires a hyper-velocity plasma beam across an entire row or column, instantly contesting a full lane.',
    marketWeight: 3,
  },
  spy: {
    key: 'spy',
    name: 'Spy',
    code: 'SPY',
    tier: 'elite',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.ENEMY_ONLY,
    pattern: 'spy',
    rotatable: false,
    flipOnTouch: false,
    pierceBunkers: true,
    accent: '#d27bff',
    tagline: 'Hijack disconnected enemy cluster (up to 20 tiles)',
    description:
      'Infiltrate any enemy tile and flood-flip their connected territory pocket (up to 20 tiles) from the inside out.',
    marketWeight: 3,
  },
  orbital_ion: {
    key: 'orbital_ion',
    name: 'Orbital Ion',
    code: 'ION',
    tier: 'elite',
    category: CARD_CATEGORY.FLIP,
    placement: PLACEMENT.FREE,
    pattern: 'ring7',
    rotatable: false,
    flipOnTouch: false,
    pierceBunkers: true,
    accent: '#5ce8ff',
    tagline: '7×7 hollow plasma ring + core (29 tiles)',
    description:
      'Drops a high-altitude ion corona anywhere on the grid, piercing bunkers and encircling targets.',
    marketWeight: 2,
  },
};

export const TECH_CARDS = {
  force_discard: {
    key: 'force_discard',
    name: 'Data Purge',
    code: 'PRG',
    tier: 'core',
    category: CARD_CATEGORY.TECH,
    effect: 'force_discard',
    amount: 2,
    freeAction: true,
    accent: '#ffb94d',
    tagline: '⚡ FREE ACTION • Opponent discards 2 cards',
    description:
      'Quick-Cast (1 free Tech/turn): Injects corrupt packets forcing the opponent to discard 2 cards — you still keep your board Action!',
    deckCopies: 3,
  },
  steal_card: {
    key: 'steal_card',
    name: 'Packet Siphon',
    code: 'SPH',
    tier: 'core',
    category: CARD_CATEGORY.TECH,
    effect: 'steal_card',
    amount: 1,
    freeAction: true,
    accent: '#ffcf54',
    tagline: '⚡ FREE ACTION • Steal 1 enemy card',
    description:
      'Quick-Cast (1 free Tech/turn): Hijacks a live tactical card straight from your opponent’s hand without costing your board Action!',
    deckCopies: 3,
  },
  reveal_hand: {
    key: 'reveal_hand',
    name: 'Deep Scan',
    code: 'SCN',
    tier: 'core',
    category: CARD_CATEGORY.TECH,
    effect: 'reveal_hand',
    duration: 3,
    drawOnPlay: 1,
    freeAction: true,
    accent: '#68f0ff',
    tagline: '⚡ FREE ACTION • Reveal hand (3T) + Draw 1',
    description:
      'Quick-Cast (1 free Tech/turn): Decrypts enemy hand & shields for 3 turns and draws 1 card without ending your turn!',
    deckCopies: 3,
  },
  skip_draw: {
    key: 'skip_draw',
    name: 'Uplink Jam',
    code: 'JAM',
    tier: 'core',
    category: CARD_CATEGORY.TECH,
    effect: 'skip_draw',
    freeAction: true,
    accent: '#ff8a5b',
    tagline: '⚡ FREE ACTION • Enemy skips next Draw',
    description:
      'Quick-Cast (1 free Tech/turn): Severs the enemy’s next draw uplink while still letting you deploy a Flip card this turn!',
    deckCopies: 3,
  },
  skip_action: {
    key: 'skip_action',
    name: 'System Freeze',
    code: 'FRZ',
    tier: 'elite',
    category: CARD_CATEGORY.TECH,
    effect: 'skip_action',
    drawOnPlay: 1,
    freeAction: false,
    accent: '#7ce7ff',
    tagline: 'Enemy loses next Action + Draw 1',
    description:
      'Elite lockdown: Freezes the opponent’s next primary action (cannot chain twice in a row) and draws you 1 fresh card.',
    deckCopies: 1,
    marketWeight: 2,
  },
  shield_breaker: {
    key: 'shield_breaker',
    name: 'EMP Scramble',
    code: 'BRK',
    tier: 'core',
    category: CARD_CATEGORY.TECH,
    effect: 'shield_breaker',
    drawOnPlay: 1,
    freeAction: true,
    accent: '#ff6e9c',
    tagline: '⚡ FREE ACTION • Shatter 1 Shield + Draw 1',
    description:
      'Quick-Cast (1 free Tech/turn): Strips an enemy Shield and draws 1 card — combo directly into your Railgun or Nova Grid on the same turn!',
    deckCopies: 2,
  },
};

export const SHIELD_CARDS = {
  minimize: {
    key: 'minimize',
    name: 'Minimize',
    code: 'MIN',
    category: CARD_CATEGORY.SHIELD,
    effect: 'minimize',
    accent: '#42f5c5',
    tagline: 'Shrinks incoming attack by ~50%',
    description:
      'Compresses an enemy Flip pattern to half scale (clips Railguns to 12 tiles) or halves Tech discard.',
    weight: 4,
  },
  deflect: {
    key: 'deflect',
    name: 'Deflect',
    code: 'DFL',
    category: CARD_CATEGORY.SHIELD,
    effect: 'deflect',
    accent: '#3ad9ff',
    tagline: 'Rotates 90° & shifts attack off-target',
    description:
      'Bends an incoming trajectory 90° and pushes it away from your vulnerable rows (turns row Railguns vertical!).',
    weight: 3,
  },
  reflect: {
    key: 'reflect',
    name: 'Reflect',
    code: 'RFL',
    category: CARD_CATEGORY.SHIELD,
    effect: 'reflect',
    accent: '#e485ff',
    tagline: 'Mirrors attack right back at attacker',
    description:
      'Bounces a Flip assault across the Midline onto the attacker’s own turf — or reverses a Tech card back onto its caster!',
    weight: 2,
  },
  cancel: {
    key: 'cancel',
    name: 'Cancel',
    code: 'CNL',
    category: CARD_CATEGORY.SHIELD,
    effect: 'cancel',
    accent: '#7dffe8',
    tagline: 'Null Barrier • Negates attack completely',
    description:
      'Deploys an absolute cryptographic firewall, completely vaporizing any incoming Flip or Tech card.',
    weight: 2,
  },
};

export const UPGRADE_CARDS = {
  rapid_uplink: {
    key: 'rapid_uplink',
    name: 'Rapid Uplink',
    code: 'UPL',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#28f0e0',
    tagline: 'Draw 2 cards each turn, discard 1',
    description:
      'Filters your deck every single turn so you hit Railgun fuel, Pistols, and Tech counters consistently.',
  },
  attack_booster: {
    key: 'attack_booster',
    name: 'Attack Booster',
    code: 'BST',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#ff8a65',
    tagline: 'Every Flip card gains +3 frontier tiles',
    description:
      'Supercharges every territory strike with +3 additional adjacent frontier tiles automatically.',
  },
  trade_optimizer: {
    key: 'trade_optimizer',
    name: 'Trade Optimizer',
    code: 'OPT',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#ffd466',
    tagline: 'Trading Post cost reduced from 3 → 2',
    description:
      'Slashes Trading Post exchange cost by 1 card (stacks with on-board Trading Post control down to 1!).',
  },
  shield_accelerator: {
    key: 'shield_accelerator',
    name: 'Shield Accelerator',
    code: 'ACC',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#5cffc4',
    tagline: 'Shield Market no longer costs an Action',
    description:
      'Purchase Shields as a free action once per turn while still attacking or trading on the same turn.',
  },
  neural_overclock: {
    key: 'neural_overclock',
    name: 'Neural Overclock',
    code: 'OVC',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#78b7ff',
    tagline: 'Adjacent cards reach +2 tiles further',
    description:
      'Extends deployment range of all Adjacent cards by 2 tiles, letting you vault over enemy barricades.',
  },
  aegis_capacitor: {
    key: 'aegis_capacitor',
    name: 'Aegis Capacitor',
    code: 'AEG',
    category: CARD_CATEGORY.UPGRADE,
    accent: '#c88cff',
    tagline: 'Free Minimize Shield every 3 turns',
    description:
      'Passively fabricates a free Minimize shield every 3 turns whenever you have an open shield slot.',
  },
};

export const ALL_CARDS = {
  ...FLIP_CARDS,
  ...TECH_CARDS,
  ...SHIELD_CARDS,
  ...UPGRADE_CARDS,
};

let nextInstanceUid = 1;

export function createCardInstance(cardKey) {
  const def = ALL_CARDS[cardKey];
  if (!def) {
    throw new Error(`Unknown card key: ${cardKey}`);
  }
  return {
    ...def,
    uid: `c_${nextInstanceUid++}_${cardKey}`,
  };
}

export function buildMainDeckRecipe() {
  const keys = [];
  for (const def of Object.values(FLIP_CARDS)) {
    if (def.deckCopies) {
      for (let i = 0; i < def.deckCopies; i++) keys.push(def.key);
    }
  }
  for (const def of Object.values(TECH_CARDS)) {
    if (def.deckCopies) {
      for (let i = 0; i < def.deckCopies; i++) keys.push(def.key);
    }
  }
  return keys;
}

export function buildTradingPostPool() {
  const pool = [];
  for (const def of [...Object.values(FLIP_CARDS), ...Object.values(TECH_CARDS)]) {
    if (def.marketWeight) {
      for (let i = 0; i < def.marketWeight; i++) pool.push(def.key);
    }
  }
  return pool;
}

export function buildShieldPool() {
  const pool = [];
  for (const def of Object.values(SHIELD_CARDS)) {
    for (let i = 0; i < def.weight; i++) pool.push(def.key);
  }
  return pool;
}

export function shuffleArray(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
