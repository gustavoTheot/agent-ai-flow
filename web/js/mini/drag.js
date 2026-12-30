/* Pointer-based vertical card reordering for the mini panel (works in both Document PiP and macOS WKWebView). */

const DRAG_THRESHOLD = 5;

/**
 * Enables dragging cards inside `.mini-list` to set a custom priority order.
 * @param {HTMLElement} root
 * @param {{ onReorder: (ids: string[]) => void, onDragChange?: (dragging: boolean) => void }} callbacks
 */
export function enableMiniDrag(root, { onReorder, onDragChange }) {
  const doc = root.ownerDocument;
  /** @type {{ item: HTMLLIElement, list: HTMLElement, pointerId: number, startY: number, active: boolean, moved: boolean } | null} */
  let drag = null;
  let suppressClick = false;

  /** @param {HTMLElement} list */
  const orderOf = (list) =>
    [.../** @type {HTMLCollectionOf<HTMLElement>} */ (list.children)]
      .map((el) => el.dataset.key)
      .filter((id) => typeof id === 'string');

  /** @param {PointerEvent} e */
  function onDown(e) {
    if (e.button !== 0) return;
    const target = /** @type {Element | null} */ (e.target);
    const item = /** @type {HTMLLIElement | null} */ (target?.closest('.mini-list > li'));
    const list = /** @type {HTMLElement | null} */ (item?.parentElement);
    if (!item || !list || list.children.length < 2) return;
    const fromHandle = Boolean(target?.closest('.mini-handle'));
    drag = { item, list, pointerId: e.pointerId, startY: e.clientY, active: fromHandle, moved: false };
    if (fromHandle) {
      e.preventDefault();
      activate();
    }
  }

  function activate() {
    if (!drag) return;
    drag.active = true;
    drag.item.classList.add('dragging');
    drag.list.classList.add('reordering');
    onDragChange?.(true);
  }

  /** @param {PointerEvent} e */
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.abs(e.clientY - drag.startY) < DRAG_THRESHOLD) return;
      activate();
    }
    e.preventDefault();
    const { item, list } = drag;
    const siblings = [.../** @type {HTMLCollectionOf<HTMLLIElement>} */ (list.children)].filter((el) => el !== item);
    let target = null;
    for (const sibling of siblings) {
      const box = sibling.getBoundingClientRect();
      if (e.clientY < box.top + box.height / 2) {
        target = sibling;
        break;
      }
    }
    if (target !== item.nextElementSibling) {
      list.insertBefore(item, target);
      drag.moved = true;
    }
  }

  /** @param {PointerEvent} e */
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { item, list, active, moved } = drag;
    drag = null;
    if (!active) return;
    item.classList.remove('dragging');
    list.classList.remove('reordering');
    onDragChange?.(false);
    if (moved) {
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
      onReorder(orderOf(list));
    }
  }

  /** @param {MouseEvent} e */
  function onClickCapture(e) {
    if (!suppressClick) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClick = false;
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('click', onClickCapture, true);
  doc.addEventListener('pointermove', onMove);
  doc.addEventListener('pointerup', onUp);
  doc.addEventListener('pointercancel', onUp);

  return () => {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('click', onClickCapture, true);
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onUp);
  };
}
