/* Cards that change place slide there instead of jumping. */

export const SLIDE = { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', id: 'slide' };

/** True when the person asked for less motion. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Runs `change` and slides every card inside `container` from where it was to where it ends up.
 * @param {Element} container
 * @param {() => void} change
 * @param {Element} [except] a card that moves by itself
 */
export function slide(container, change, except) {
  const before = new Map([...container.querySelectorAll('.card')].map((card) => [card, card.getBoundingClientRect()]));
  change();
  if (calm()) return;
  for (const card of container.querySelectorAll('.card')) {
    const from = before.get(card);
    if (!from || card === except) continue;
    for (const running of card.getAnimations()) if (running.id === SLIDE.id) running.cancel();
    const to = card.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (dx || dy) card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], SLIDE);
  }
}
