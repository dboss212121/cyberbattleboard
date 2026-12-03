/**
 * CyberBattleBoard — Trading Post & Shield Market Systems
 */

import { GAME_CONFIG } from '../core/constants.js';
import {
  buildShieldPool,
  buildTradingPostPool,
  createCardInstance,
  shuffleArray,
} from '../core/cardsData.js';

export class MarketSystem {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.tradingPostOffers = [];
    this.shieldDraftOptions = [];
    this.refillTradingPost();
    this.rollShieldOffers();
  }

  /**
   * Keeps 3 distinct rotating Elite Blueprints stocked in the Trading Post.
   */
  refillTradingPost() {
    const pool = shuffleArray(buildTradingPostPool(), this.rng);
    while (this.tradingPostOffers.length < GAME_CONFIG.TRADING_POST_SLOTS) {
      const existingKeys = new Set(this.tradingPostOffers.map((c) => c.key));
      const candidateKey = pool.find((k) => !existingKeys.has(k)) || pool[0];
      this.tradingPostOffers.push(createCardInstance(candidateKey));
    }
  }

  /**
   * Computes a player's current Trading Post sacrifice cost:
   * Base 3 cards, -1 with Trade Optimizer, -1 if controlling any Trading Post tile on board (min 1).
   */
  getTradingPostCost(board, player) {
    let cost = GAME_CONFIG.TRADING_POST_BASE_COST;
    if (player.hasUpgrade('trade_optimizer')) cost -= 1;
    if (board.controlsTradingPost(player.id)) cost -= 1;
    return Math.max(1, cost);
  }

  /**
   * Executes a Trading Post purchase: sacrifices `sacrificeUids` and grants `offerUid`.
   */
  purchaseFromTradingPost(board, player, offerUid, sacrificeUids) {
    const cost = this.getTradingPostCost(board, player);
    const offerIdx = this.tradingPostOffers.findIndex((c) => c.uid === offerUid);
    if (offerIdx < 0) return { ok: false, error: 'Blueprint no longer available.' };

    const uniqueSac = [...new Set(sacrificeUids)];
    if (uniqueSac.length !== cost) {
      return { ok: false, error: `Select exactly ${cost} card${cost > 1 ? 's' : ''} to trade.` };
    }
    for (const uid of uniqueSac) {
      if (!player.findHandCard(uid)) {
        return { ok: false, error: 'Selected sacrifice card not in hand.' };
      }
    }

    const sacrificed = uniqueSac.map((uid) => player.removeFromHand(uid));
    const [acquired] = this.tradingPostOffers.splice(offerIdx, 1);
    player.hand.push(acquired);
    this.refillTradingPost();

    return { ok: true, acquired, sacrificed, cost };
  }

  /**
   * Prepares 2 distinct Shield cards in the Shield Market for tactical drafting.
   */
  rollShieldOffers() {
    const pool = shuffleArray(buildShieldPool(), this.rng);
    const first = pool[0];
    const second = pool.find((k) => k !== first) || pool[1] || first;
    this.shieldDraftOptions = [createCardInstance(first), createCardInstance(second)];
  }

  /**
   * Purchases a Shield card from the Shield Market.
   * Cost: 2 cards from hand.
   * Consumes turn action UNLESS player owns Shield Accelerator and hasn't used their free buy this turn.
   */
  purchaseShield(player, shieldUid, sacrificeUids) {
    const cost = GAME_CONFIG.SHIELD_MARKET_COST;
    if (player.shields.length >= GAME_CONFIG.MAX_SHIELDS) {
      return { ok: false, error: `Shield Reserve full (max ${GAME_CONFIG.MAX_SHIELDS}).` };
    }

    const uniqueSac = [...new Set(sacrificeUids)];
    if (uniqueSac.length !== cost) {
      return { ok: false, error: `Select exactly ${cost} cards to purchase a Shield.` };
    }
    for (const uid of uniqueSac) {
      if (!player.findHandCard(uid)) {
        return { ok: false, error: 'Selected card not in hand.' };
      }
    }

    // If shieldUid is provided pick that offer, otherwise grant random shield from pool
    let acquired = null;
    if (shieldUid) {
      const idx = this.shieldDraftOptions.findIndex((s) => s.uid === shieldUid);
      if (idx >= 0) acquired = this.shieldDraftOptions[idx];
    }
    if (!acquired) {
      const pool = shuffleArray(buildShieldPool(), this.rng);
      acquired = createCardInstance(pool[0]);
    }

    const sacrificed = uniqueSac.map((uid) => player.removeFromHand(uid));
    player.addShield(acquired);
    this.rollShieldOffers();

    const freeAction = player.hasUpgrade('shield_accelerator') && !player.usedFreeShieldThisTurn;
    if (freeAction) {
      player.usedFreeShieldThisTurn = true;
    }

    return {
      ok: true,
      acquired,
      sacrificed,
      consumesAction: !freeAction,
    };
  }

  serialize() {
    return {
      tradingPostOffers: this.tradingPostOffers,
      shieldDraftOptions: this.shieldDraftOptions,
    };
  }

  hydrate(data) {
    this.tradingPostOffers = data.tradingPostOffers || [];
    this.shieldDraftOptions = data.shieldDraftOptions || [];
  }
}
