/**
 * CyberBattleBoard — Player State (Decks, Hands, Shields, Upgrades, Status Flags)
 */

import { GAME_CONFIG, PLAYER_META } from '../core/constants.js';
import { buildMainDeckRecipe, createCardInstance, shuffleArray } from '../core/cardsData.js';

export class PlayerState {
  constructor(id, { name, isAI = false, personalityId = null, rng = Math.random } = {}) {
    this.id = id;
    this.meta = PLAYER_META[id];
    this.name = name || this.meta.factionName;
    this.isAI = isAI;
    this.personalityId = personalityId;

    this.deck = [];
    this.hand = [];
    this.discard = [];
    this.shields = [];
    this.upgrades = new Set();

    // Turn & disruption status flags
    this.skipDraw = false;
    this.skipAction = false;
    this.freezeImmune = false;
    this.handRevealedTurns = 0;
    this.usedFreeShieldThisTurn = false;
    this.usedFreeTechThisTurn = false;
    this.turnsTaken = 0;

    this._initDeck(rng);
  }

  _initDeck(rng) {
    const recipe = shuffleArray(buildMainDeckRecipe(), rng);
    this.deck = recipe.map((key) => createCardInstance(key));
  }

  /**
   * Deals the starting hand, guaranteeing at least 1 Pistol and 1 multi-tile Flip card
   * so Turn 1 always feels tactical.
   */
  dealOpeningHand(rng = Math.random) {
    const pullMatching = (predicate) => {
      const idx = this.deck.findIndex(predicate);
      if (idx >= 0) return this.deck.splice(idx, 1)[0];
      return null;
    };

    const pistol = pullMatching((c) => c.key === 'pistol');
    const opener = pullMatching((c) => ['shotgun', 'trident', 'longshot', 'crossfire'].includes(c.key));
    if (pistol) this.hand.push(pistol);
    if (opener) this.hand.push(opener);

    while (this.hand.length < GAME_CONFIG.STARTING_HAND_SIZE) {
      this.drawOne(rng);
    }
  }

  /**
   * Draws 1 card from deck, automatically reshuffling discard pile if deck runs dry.
   */
  drawOne(rng = Math.random) {
    let reshuffled = false;
    if (this.deck.length === 0) {
      if (this.discard.length === 0) return { card: null, reshuffled: false };
      this.deck = shuffleArray(this.discard, rng);
      this.discard = [];
      reshuffled = true;
    }

    const card = this.deck.pop();
    if (!card) return { card: null, reshuffled };

    if (this.hand.length >= GAME_CONFIG.MAX_HAND_SIZE) {
      // Buffer full — discard oldest drawn or overflow card cleanly
      this.discard.push(card);
      return { card: null, overflowCard: card, reshuffled };
    }

    this.hand.push(card);
    return { card, reshuffled };
  }

  findHandCard(uid) {
    return this.hand.find((c) => c.uid === uid) || null;
  }

  removeFromHand(uid, { sendToDiscard = true } = {}) {
    const idx = this.hand.findIndex((c) => c.uid === uid);
    if (idx < 0) return null;
    const [card] = this.hand.splice(idx, 1);
    if (sendToDiscard) this.discard.push(card);
    return card;
  }

  discardHandAll() {
    const removed = [...this.hand];
    this.discard.push(...removed);
    this.hand = [];
    return removed;
  }

  addShield(shieldCard) {
    if (this.shields.length >= GAME_CONFIG.MAX_SHIELDS) return false;
    this.shields.push(shieldCard);
    return true;
  }

  removeShield(uid) {
    const idx = this.shields.findIndex((s) => s.uid === uid);
    if (idx < 0) return null;
    const [shield] = this.shields.splice(idx, 1);
    return shield;
  }

  hasUpgrade(upgradeKey) {
    return this.upgrades.has(upgradeKey);
  }

  hasPistol() {
    return this.hand.some((c) => c.isUpgradeKey);
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      isAI: this.isAI,
      personalityId: this.personalityId,
      deck: this.deck,
      hand: this.hand,
      discard: this.discard,
      shields: this.shields,
      upgrades: Array.from(this.upgrades),
      skipDraw: this.skipDraw,
      skipAction: this.skipAction,
      freezeImmune: this.freezeImmune,
      handRevealedTurns: this.handRevealedTurns,
      usedFreeShieldThisTurn: this.usedFreeShieldThisTurn,
      usedFreeTechThisTurn: this.usedFreeTechThisTurn,
      turnsTaken: this.turnsTaken,
    };
  }

  hydrate(data) {
    this.name = data.name;
    this.isAI = Boolean(data.isAI);
    this.personalityId = data.personalityId || null;
    this.deck = data.deck || [];
    this.hand = data.hand || [];
    this.discard = data.discard || [];
    this.shields = data.shields || [];
    this.upgrades = new Set(data.upgrades || []);
    this.skipDraw = Boolean(data.skipDraw);
    this.skipAction = Boolean(data.skipAction);
    this.freezeImmune = Boolean(data.freezeImmune);
    this.handRevealedTurns = data.handRevealedTurns || 0;
    this.usedFreeShieldThisTurn = Boolean(data.usedFreeShieldThisTurn);
    this.usedFreeTechThisTurn = Boolean(data.usedFreeTechThisTurn);
    this.turnsTaken = data.turnsTaken || 0;
  }
}
