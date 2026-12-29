/* Sortable cards. The card you grab floats with the pointer, its empty slot travels with it and the other
   cards slide out of the way. Pointer events cover mouse and touch. */
import { calm, SLIDE, slide } from './slide.js';

/**
 * A card being pressed. `lifted` appears once the pointer moves far enough to be a drag.
 * @typedef {object} Drag
 * @property {HTMLElement} card
 * @property {HTMLElement} grid
 * @property {number} startX
 * @property {number} startY
 * @property {number} x
 * @property {number} y
 * @property {Lifted | null} lifted
 * @property {() => void} onOrder
 * @property {() => void} done
 */

/**
 * @typedef {object} Lifted
 * @property {HTMLElement} ghost the copy that floats with the pointer
 * @property {number} offsetX where in the card it was grabbed
 * @property {number} offsetY
 * @property {Element | null} home the card that followed it before the drag
 * @property {number} from its place before the drag
 * @property {number} frame
 * @property {{ x: number, y: number } | null} moved where the pointer was at the last change of place
 */

/** Pixels the pointer travels before a press becomes a drag. */
const START_AFTER = 4;
/** Distance from the edge of the window where the page starts to scroll. */
const EDGE = 90;
const LANDING_MS = 200;

/** @type {Drag | null} */
let drag = null;

/** True from the moment a card lifts until it has landed. */
export const isDragging = () => Boolean(drag?.lifted);

/**
 * @param {HTMLElement} view
 * @param {{ onOrder: () => void, done: () => void }} callbacks `onOrder` when a card changed place, `done` always
 */
export function enableReorder(view, { onOrder, done }) {
  view.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    const card = grabbed(event);
    if (!card?.parentElement) return;
    const { clientX: x, clientY: y } = event;
    drag = { card, grid: card.parentElement, startX: x, startY: y, x, y, lifted: null, onOrder, done };
    listen(true);
  });
}

/**
 * The card a press is meant to drag, if it is meant to drag one.
 * @param {PointerEvent} event
 * @returns {HTMLElement | null}
 */
function grabbed(event) {
  const target = /** @type {Element} */ (event.target);
  const card = /** @type {HTMLElement | null} */ (target.closest('.sortable > .card'));
  if (!card || target.closest('.handle')) return card;
  // A finger scrolls the page, so on touch only the handle drags.
  return event.pointerType === 'touch' || target.closest('button, a, input, textarea, select') ? null : card;
}

/** @param {boolean} on */
function listen(on) {
  const change = on ? window.addEventListener : window.removeEventListener;
  change('pointermove', /** @type {EventListener} */ (onMove));
  change('pointerup', onUp);
  change('pointercancel', onCancel);
  change('keydown', /** @type {EventListener} */ (onKey));
}

/** @param {PointerEvent} event */
function onMove(event) {
  if (!drag) return;
  drag.x = event.clientX;
  drag.y = event.clientY;
  if (drag.lifted) follow(drag, drag.lifted);
  else if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= START_AFTER) lift(drag);
}

/** @param {Drag} held */
function lift(held) {
  const { card, grid } = held;
  const box = card.getBoundingClientRect();
  const ghost = /** @type {HTMLElement} */ (card.cloneNode(true));
  ghost.removeAttribute('data-key');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('floating');
  ghost.style.width = `${box.width}px`;
  ghost.style.height = `${box.height}px`;
  document.body.append(ghost);

  held.lifted = {
    ghost,
    offsetX: held.startX - box.left,
    offsetY: held.startY - box.top,
    home: card.nextElementSibling,
    from: [...grid.children].indexOf(card),
    frame: 0,
    moved: null,
  };
  card.classList.add('placeholder');
  document.body.classList.add('dragging');
  follow(held, held.lifted);
  held.lifted.frame = requestAnimationFrame(tick);
}

/**
 * @param {Drag} held
 * @param {Lifted} lifted
 */
function follow({ x, y }, { ghost, offsetX, offsetY }) {
  ghost.style.transform = `translate3d(${x - offsetX}px, ${y - offsetY}px, 0) rotate(0.8deg)`;
}

/** Once per frame: scroll near the edges and keep the empty slot under the floating card. */
function tick() {
  if (!drag?.lifted) return;
  const up = EDGE - drag.y;
  const down = drag.y - (window.innerHeight - EDGE);
  const step = up > 0 ? -Math.min(24, up / 3) : down > 0 ? Math.min(24, down / 3) : 0;
  if (step) window.scrollBy(0, step);
  arrange(drag, drag.lifted);
  drag.lifted.frame = requestAnimationFrame(tick);
}

/**
 * Moves the slot to the place nearest to the floating card. Layout positions are used, so cards that are
 * still sliding do not confuse it.
 * @param {Drag} held
 * @param {Lifted} lifted
 */
function arrange({ card, grid, x: pointerX, y: pointerY }, lifted) {
  const { ghost, offsetX, offsetY, moved } = lifted;
  const area = grid.getBoundingClientRect();
  const x = pointerX - offsetX + ghost.offsetWidth / 2 - area.left;
  const y = pointerY - offsetY + ghost.offsetHeight / 2 - area.top;
  // Without this, two places of very different sizes could swap back and forth under a still pointer.
  if (moved && Math.hypot(x - moved.x, y - moved.y) < 16) return;

  const distance = (/** @type {HTMLElement} */ el) =>
    Math.hypot(el.offsetLeft + el.offsetWidth / 2 - x, el.offsetTop + el.offsetHeight / 2 - y);
  const places = /** @type {HTMLElement[]} */ ([...grid.children]);
  let best = card;
  for (const other of places) if (distance(other) < distance(best)) best = other;
  if (best === card || distance(best) > distance(card) - 12) return;

  const forward = places.indexOf(card) < places.indexOf(best);
  slide(grid, () => grid.insertBefore(card, forward ? best.nextElementSibling : best), card);
  lifted.moved = { x, y };
}

function onUp() {
  if (!drag?.lifted) return release();
  arrange(drag, drag.lifted);
  land(drag, drag.lifted, false);
}

function onCancel() {
  if (!drag?.lifted) return release();
  land(drag, drag.lifted, true);
}

/** @param {KeyboardEvent} event */
function onKey(event) {
  if (event.key === 'Escape' && drag?.lifted) land(drag, drag.lifted, true);
}

/** Forgets a press that never became a drag. */
function release() {
  listen(false);
  drag = null;
}

/** Letting go over a button must not count as clicking it. */
function swallowNextClick() {
  const swallow = (/** @type {Event} */ event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
}

/**
 * The floating card flies into its slot (or back home) and only then the order is saved.
 * @param {Drag} held
 * @param {Lifted} lifted
 * @param {boolean} cancelled
 */
function land(held, { ghost, home, from, frame }, cancelled) {
  const { card, grid, onOrder, done } = held;
  listen(false);
  cancelAnimationFrame(frame);
  if (cancelled) slide(grid, () => grid.insertBefore(card, home), card);
  swallowNextClick();

  const to = card.getBoundingClientRect();
  const duration = calm() ? 0 : LANDING_MS;
  ghost.animate([{ transform: ghost.style.transform }, { transform: `translate3d(${to.left}px, ${to.top}px, 0)` }], {
    duration,
    easing: SLIDE.easing,
    fill: 'forwards',
  });
  // A timer, not the animation's end: a hidden tab does not finish animations.
  setTimeout(() => {
    ghost.remove();
    card.classList.remove('placeholder');
    document.body.classList.remove('dragging');
    const moved = !cancelled && [...grid.children].indexOf(card) !== from;
    drag = null;
    if (moved) onOrder();
    done();
  }, duration + 20);
}
