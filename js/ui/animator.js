/**
 * CyberBattleBoard — 3D Parabolic Flying Card Animation Layer
 * Adapted from Forty-Five's fluid 3D card flight engine with holographic motion glow.
 */

import { createCardElement } from './cardRenderer.js';

export function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getRelativeRect(el, container) {
  const r = el.getBoundingClientRect();
  const c = container.getBoundingClientRect();
  return {
    left: r.left - c.left,
    top: r.top - c.top,
    width: r.width,
    height: r.height,
    cx: r.left - c.left + r.width / 2,
    cy: r.top - c.top + r.height / 2,
  };
}

/**
 * Animates a 3D translucent holographic card smoothly along an elevated parabolic arc,
 * flipping between card back and card front mid-flight.
 */
export async function flyCard({
  fxLayer,
  card = null,
  fromRect,
  toRect,
  startFaceUp = false,
  endFaceUp = true,
  duration = 440,
  startRot = 0,
  endRot = 0,
  arcLift = 34,
  size = 'normal',
}) {
  if (!fxLayer || !fromRect || !toRect) return;

  const el = createCardElement(card, {
    faceUp: startFaceUp,
    size,
    interactive: false,
  });
  el.classList.add('fx-flying-card');

  const cardW = toRect.width || fromRect.width || 92;
  const cardH = toRect.height || fromRect.height || 130;
  el.style.width = `${cardW}px`;
  el.style.height = `${cardH}px`;
  el.style.left = `${fromRect.cx - cardW / 2}px`;
  el.style.top = `${fromRect.cy - cardH / 2}px`;

  fxLayer.appendChild(el);

  const dx = toRect.cx - fromRect.cx;
  const dy = toRect.cy - fromRect.cy;
  const midX = dx * 0.5;
  const midY = dy * 0.5 - arcLift;
  const midRot = (startRot + endRot) * 0.5 + (dx >= 0 ? 5 : -5);

  if (startFaceUp !== endFaceUp) {
    setTimeout(() => {
      el.classList.toggle('is-facedown', !endFaceUp);
    }, Math.max(40, duration * 0.24));
  }

  const anim = el.animate(
    [
      {
        transform: `translate3d(0px, 0px, 0px) rotate(${startRot}deg) scale(0.92)`,
        filter: 'drop-shadow(0 0 10px rgba(20, 241, 217, 0.38))',
      },
      {
        transform: `translate3d(${midX}px, ${midY}px, 0px) rotate(${midRot}deg) scale(1.08)`,
        filter: 'drop-shadow(0 18px 28px rgba(20, 241, 217, 0.52))',
        offset: 0.48,
      },
      {
        transform: `translate3d(${dx}px, ${dy}px, 0px) rotate(${endRot}deg) scale(0.98)`,
        filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.5))',
      },
    ],
    {
      duration,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );

  try {
    await anim.finished;
  } catch {
    // Cancelled safely
  }

  el.remove();
}
