/**
 * CyberBattleBoard — Tech Card & Action Resolution Helpers
 */

import { GAME_CONFIG } from '../core/constants.js';

/**
 * Resolves a Tech card's effect from `caster` onto `target`.
 * Supports `minimized` (via Minimize shield) and `reflected` (caster/target already swapped).
 */
export function resolveTechEffect(card, caster, target, { minimized = false, rng = Math.random } = {}) {
  const details = {
    effect: card.effect,
    casterId: caster.id,
    targetId: target.id,
    discardedCards: [],
    stolenCard: null,
    drawnCards: [],
    shatteredShield: null,
    summary: '',
  };

  switch (card.effect) {
    case 'force_discard': {
      const count = minimized ? 1 : card.amount || 2;
      for (let i = 0; i < count && target.hand.length > 0; i++) {
        const idx = Math.floor(rng() * target.hand.length);
        const removed = target.removeFromHand(target.hand[idx].uid);
        if (removed) details.discardedCards.push(removed);
      }
      details.summary =
        details.discardedCards.length > 0
          ? `${card.name} purged ${details.discardedCards.length} card(s) from ${target.name}.`
          : `${card.name} found ${target.name}'s hand already empty.`;
      break;
    }

    case 'steal_card': {
      if (minimized) {
        // Minimized steal degrades into a single random discard instead of transfer
        if (target.hand.length > 0) {
          const idx = Math.floor(rng() * target.hand.length);
          const removed = target.removeFromHand(target.hand[idx].uid);
          if (removed) details.discardedCards.push(removed);
        }
        details.summary = `Minimized ${card.name} failed to siphon — purged 1 card instead.`;
      } else if (target.hand.length > 0) {
        const idx = Math.floor(rng() * target.hand.length);
        const [stolen] = target.hand.splice(idx, 1);
        if (caster.hand.length < GAME_CONFIG.MAX_HAND_SIZE) {
          caster.hand.push(stolen);
        } else {
          caster.discard.push(stolen);
        }
        details.stolenCard = stolen;
        details.summary = `${card.name} hijacked a card from ${target.name}!`;
      } else {
        details.summary = `${card.name} found nothing to siphon.`;
      }
      break;
    }

    case 'reveal_hand': {
      const turns = minimized ? 1 : card.duration || 3;
      target.handRevealedTurns = Math.max(target.handRevealedTurns, turns);
      if (card.drawOnPlay && !minimized) {
        const d = caster.drawOne(rng);
        if (d.card) details.drawnCards.push(d.card);
      }
      details.summary = `${card.name} decrypted ${target.name}'s hand for ${turns} turn(s).`;
      break;
    }

    case 'skip_draw': {
      if (minimized) {
        // Minimized jam forces 1 discard instead of full skip
        if (target.hand.length > 0) {
          const idx = Math.floor(rng() * target.hand.length);
          const removed = target.removeFromHand(target.hand[idx].uid);
          if (removed) details.discardedCards.push(removed);
        }
        details.summary = `Minimized ${card.name} disrupted 1 card instead of jamming draw.`;
      } else {
        target.skipDraw = true;
        details.summary = `${card.name} severed ${target.name}'s next Draw uplink!`;
      }
      break;
    }

    case 'skip_action': {
      if (minimized) {
        target.skipDraw = true;
        details.summary = `Minimized ${card.name} downgraded to an Uplink Jam (Skip Draw).`;
      } else if (target.freezeImmune) {
        details.summary = `${target.name}'s Firewall Immunity resisted ${card.name}!`;
      } else {
        target.skipAction = true;
        if (card.drawOnPlay) {
          const d = caster.drawOne(rng);
          if (d.card) details.drawnCards.push(d.card);
        }
        details.summary = `${card.name} locked down ${target.name}'s next primary action!`;
      }
      break;
    }

    case 'shield_breaker': {
      if (target.shields.length > 0) {
        const idx = Math.floor(rng() * target.shields.length);
        const [shattered] = target.shields.splice(idx, 1);
        details.shatteredShield = shattered;
      }
      if (card.drawOnPlay && !minimized) {
        const d = caster.drawOne(rng);
        if (d.card) details.drawnCards.push(d.card);
      }
      details.summary = details.shatteredShield
        ? `${card.name} shattered ${target.name}'s ${details.shatteredShield.name} shield!`
        : `${card.name} scanned no active shields to shatter.`;
      break;
    }

    default:
      details.summary = `${card.name} executed.`;
  }

  return details;
}
