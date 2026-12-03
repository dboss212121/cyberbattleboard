/**
 * CyberBattleBoard — 3D Translucent Glass Holographic Card Renderer
 * Directly inspired by Forty-Five's tactile 3D playing card architecture
 * (.card-3d, .card-inner, .card-face, corner indices, framed emblem, SVG back filigree)
 * reimagined in translucent cryo-teal future-tech optical glass.
 */

import { CARD_CATEGORY, PLACEMENT } from '../core/constants.js';
import { getCardPreviewOffsets } from '../engine/patterns.js';

const CATEGORY_ICONS = {
  [CARD_CATEGORY.FLIP]:
    'M50 12 L50 30 M50 70 L50 88 M12 50 L30 50 M70 50 L88 50 M50 34 A16 16 0 1 0 50 66 A16 16 0 1 0 50 34 Z',
  [CARD_CATEGORY.TECH]:
    'M58 10 L26 54 L48 54 L42 90 L74 46 L52 46 Z',
  [CARD_CATEGORY.SHIELD]:
    'M50 10 L84 24 L84 52 C84 72 68 85 50 92 C32 85 16 72 16 52 L16 24 Z',
  [CARD_CATEGORY.UPGRADE]:
    'M50 10 L86 30 L86 70 L50 90 L14 70 L14 30 Z M50 28 L50 72 M32 50 L68 50',
};

const TECH_GLYPHS = {
  force_discard:
    'M20 26 L80 26 M32 26 L36 78 L64 78 L68 26 M42 18 L58 18 M44 40 L44 64 M56 40 L56 64',
  steal_card:
    'M22 66 L50 38 L50 54 L78 26 M60 26 L78 26 L78 44 M22 76 L78 76',
  reveal_hand:
    'M12 50 C26 26 74 26 88 50 C74 74 26 74 12 50 Z M50 37 A13 13 0 1 0 50 63 A13 13 0 1 0 50 37 Z',
  skip_draw:
    'M20 50 A30 30 0 1 0 80 50 A30 30 0 1 0 20 50 M28 28 L72 72',
  skip_action:
    'M50 14 L50 86 M14 50 L86 50 M26 26 L74 74 M74 26 L26 74 M42 22 L50 30 L58 22 M42 78 L50 70 L58 78',
  shield_breaker:
    'M50 14 L80 26 L80 52 C80 70 66 82 50 88 C34 82 20 70 20 52 L20 26 Z M56 20 L42 50 L58 54 L44 82',
};

const SHIELD_GLYPHS = {
  minimize: 'M24 24 L42 42 M76 24 L58 42 M24 76 L42 58 M76 76 L58 58 M40 40 L60 40 L60 60 L40 60 Z',
  deflect: 'M20 72 L50 42 L78 42 M66 28 L80 42 L66 56 M26 26 L26 52',
  reflect: 'M20 64 L52 32 M20 32 L52 64 M56 22 L56 78 M68 34 L84 50 L68 66',
  cancel: 'M50 14 L82 28 L82 54 C82 72 67 84 50 90 C33 84 18 72 18 54 L18 28 Z M35 38 L65 66 M65 38 L35 66',
};

function cornerGlyphSvg(category, cls = 'corner-glyph') {
  const path = CATEGORY_ICONS[category] || CATEGORY_ICONS[CARD_CATEGORY.FLIP];
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/**
 * Renders the holographic center emblem of a card — mimicking Forty-Five's
 * ornate court frame / pip matrix in translucent future-tech glass.
 */
function renderCardCenter(card) {
  if (card.category === CARD_CATEGORY.FLIP) {
    const offsets = getCardPreviewOffsets(card.pattern);
    const cellSet = new Set(offsets.map(([r, c]) => `${r},${c}`));
    const isRail = card.pattern === 'railgun';
    let cellsSvg = '';

    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const x = 14 + (c + 2) * 15;
        const y = 14 + (r + 2) * 15;
        const active = cellSet.has(`${r},${c}`);
        cellsSvg += `<rect x="${x}" y="${y}" width="12" height="12" rx="2.5" fill="${
          active ? 'currentColor' : 'rgba(130, 240, 235, 0.11)'
        }" fill-opacity="${active ? '0.92' : '1'}" stroke="${
          active ? 'rgba(255,255,255,0.65)' : 'rgba(120,235,230,0.18)'
        }" stroke-width="${active ? '1.1' : '0.6'}"/>`;
      }
    }

    const railOverlay = isRail
      ? `<line x1="6" y1="50" x2="94" y2="50" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.9"/>
         <polygon points="94,50 86,45 86,55" fill="#ffffff"/>
         <polygon points="6,50 14,45 14,55" fill="#ffffff"/>`
      : '';

    const placementBadge =
      card.placement === PLACEMENT.FREE
        ? 'FREE'
        : card.placement === PLACEMENT.ENEMY_ONLY
          ? 'INFILTRATE'
          : 'ADJ';
    const subTag = card.flipOnTouch
      ? ' • VIRAL'
      : card.isUpgradeKey
        ? ' • KEY'
        : card.drawOnPlay
          ? ' • +1'
          : card.plantsVirus
            ? ' • GROW'
            : card.pierceBunkers
              ? ' • PIERCE'
              : '';

    return `
      <div class="card-center">
        <div class="holo-frame">
          <svg class="pattern-matrix-svg" viewBox="0 0 100 100" aria-hidden="true">
            ${cellsSvg}
            ${railOverlay}
          </svg>
          <div class="holo-card-name">${card.name}</div>
          <div class="holo-card-meta">${placementBadge}${subTag}</div>
        </div>
      </div>
    `;
  }

  if (card.category === CARD_CATEGORY.TECH) {
    const path = TECH_GLYPHS[card.effect] || CATEGORY_ICONS[CARD_CATEGORY.TECH];
    const metaLabel = card.freeAction ? '⚡ FREE ACTION' : 'ELITE LOCK';
    return `
      <div class="card-center">
        <div class="holo-frame holo-frame-tech">
          <div class="holo-orb">
            <svg class="emblem-svg" viewBox="0 0 100 100" aria-hidden="true">
              <path d="${path}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <div class="holo-card-name">${card.name}</div>
          <div class="holo-card-meta">${metaLabel}</div>
        </div>
      </div>
    `;
  }

  if (card.category === CARD_CATEGORY.SHIELD) {
    const path = SHIELD_GLYPHS[card.effect] || CATEGORY_ICONS[CARD_CATEGORY.SHIELD];
    return `
      <div class="card-center">
        <div class="holo-frame holo-frame-shield">
          <div class="holo-orb holo-orb-hex">
            <svg class="emblem-svg" viewBox="0 0 100 100" aria-hidden="true">
              <path d="${path}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <div class="holo-card-name">${card.name}</div>
          <div class="holo-card-meta">AEGIS REACT</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="card-center">
      <div class="holo-frame">
        <div class="holo-card-name">${card.name}</div>
        <div class="holo-card-meta">MODULE</div>
      </div>
    </div>
  `;
}

/**
 * Translucent Cryo-Teal Cyber Circuit Card Back (Future-Tech evolution of Forty-Five's diamond filigree).
 */
let backPatternUid = 1;

function renderCardBack() {
  const pid = `hex-lattice-${backPatternUid++}`;
  return `
    <div class="card-face card-back">
      <div class="card-back-border">
        <div class="card-back-pattern">
          <svg class="back-filigree" viewBox="0 0 120 176" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <pattern id="${pid}" width="16" height="16" patternUnits="userSpaceOnUse">
                <path d="M8 0 L16 8 L8 16 L0 8 Z" fill="none" stroke="rgba(20, 241, 217, 0.24)" stroke-width="0.75"/>
                <circle cx="8" cy="8" r="1.2" fill="rgba(140, 253, 240, 0.35)"/>
              </pattern>
            </defs>
            <rect x="4" y="4" width="112" height="168" rx="6" fill="url(#${pid})"/>
            <rect x="8" y="8" width="104" height="160" rx="4" fill="none" stroke="rgba(20, 241, 217, 0.55)" stroke-width="1"/>
            <path d="M16 26 L16 16 L26 16 M104 26 L104 16 L94 16 M16 150 L16 160 L26 160 M104 150 L104 160 L94 160" fill="none" stroke="rgba(140,253,240,0.85)" stroke-width="1.5"/>
            <polygon points="60,58 84,72 84,104 60,118 36,104 36,72" fill="rgba(5, 24, 32, 0.86)" stroke="rgba(20, 241, 217, 0.8)" stroke-width="1.4"/>
            <circle cx="60" cy="88" r="18" fill="none" stroke="rgba(140, 253, 240, 0.45)" stroke-width="0.85" stroke-dasharray="3 2"/>
            <text x="60" y="92" text-anchor="middle" fill="#8cfdf0" font-family="Orbitron, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.4">CBB</text>
          </svg>
        </div>
      </div>
    </div>
  `;
}

/**
 * Creates a full 3D flippable holographic glass card element.
 */
export function createCardElement(
  card,
  { faceUp = true, size = 'normal', interactive = true } = {}
) {
  const el = document.createElement('div');
  const tierClass = card?.tier === 'elite' ? ' is-elite-card' : '';
  const catClass = card ? ` card-cat-${card.category}` : '';
  el.className = `card-3d card-size-${size}${catClass}${tierClass}${faceUp ? '' : ' is-facedown'}`;

  if (card) {
    el.dataset.cardUid = card.uid || '';
    el.dataset.cardKey = card.key || '';
    el.dataset.category = card.category || '';
    el.style.setProperty('--card-accent', card.accent || '#14f1d9');
    if (interactive) {
      el.title = `${card.name} — ${card.description || card.tagline || ''}`;
    }
  }

  const cornerTag = card?.tier === 'elite' ? '★' : card?.isUpgradeKey ? '🔑' : '';

  const frontHtml = card
    ? `
      <div class="card-face card-front${catClass}${tierClass}">
        <div class="card-corner card-corner-tl">
          <span class="corner-rank">${card.code || 'CBB'}</span>
          ${cornerGlyphSvg(card.category, 'corner-suit')}
        </div>
        ${cornerTag ? `<span class="card-tier-pip">${cornerTag}</span>` : ''}
        ${renderCardCenter(card)}
        <div class="card-corner card-corner-br">
          <span class="corner-rank">${card.code || 'CBB'}</span>
          ${cornerGlyphSvg(card.category, 'corner-suit')}
        </div>
        <div class="card-circuit-lines"></div>
        <div class="card-sheen"></div>
      </div>
    `
    : `<div class="card-face card-front"></div>`;

  el.innerHTML = `<div class="card-inner">${frontHtml}${renderCardBack()}</div>`;
  return el;
}
