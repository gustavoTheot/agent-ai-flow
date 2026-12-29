/* Building and updating the page without a framework. */

/** @typedef {Node | string | number | boolean | null | undefined | readonly Child[]} Child */

/**
 * Attributes of an element. Names starting with `on` are handlers.
 * @template {Element} E
 * @typedef {Record<string, unknown> & {
 *   onclick?: (event: MouseEvent & { currentTarget: E }) => unknown,
 *   onchange?: (event: Event & { target: E }) => unknown,
 *   oninput?: (event: Event & { target: E }) => unknown,
 *   ontoggle?: (event: Event & { target: E }) => unknown,
 *   onkeydown?: (event: KeyboardEvent) => unknown,
 *   onmousedown?: (event: MouseEvent) => unknown,
 * }} Props
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Attributes that must be set on the object to take effect on a live element. */
const PROPERTIES = new Set(['checked', 'disabled', 'value', 'open']);
const HANDLERS = /** @type {const} */ (['onclick', 'onchange', 'oninput', 'ontoggle', 'onkeydown', 'onmousedown']);

/**
 * @param {Child[]} children
 * @returns {(Node | string)[]} the children that show, in one flat list
 */
const present = (children) =>
  /** @type {unknown[]} */ (children)
    .flat(Number.POSITIVE_INFINITY)
    .filter((c) => c !== null && c !== undefined && c !== false)
    .map((c) => (c instanceof Node ? c : String(c)));

/**
 * @template {Element} E
 * @param {E} el
 * @param {Record<string, unknown> | null | undefined} props
 * @param {Child[]} children
 * @returns {E}
 */
function build(el, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    // Handlers are properties so that patch() can carry them over to the element already on screen.
    if (name.startsWith('on') || PROPERTIES.has(name)) Reflect.set(el, name, value);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  el.append(...present(children));
  return el;
}

/**
 * Builds elements. Transcript text only ever becomes text nodes, never HTML.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Props<HTMLElementTagNameMap[K]> | null} [props]
 * @param {...Child} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export const h = (tag, props, ...children) => build(document.createElement(tag), props, children);

/**
 * The same for SVG drawings.
 * @param {string} tag
 * @param {Record<string, unknown> | null} [props]
 * @param {...Child} children
 * @returns {SVGElement}
 */
export const svg = (tag, props, ...children) =>
  build(/** @type {SVGElement} */ (document.createElementNS(SVG_NS, tag)), props, children);

/**
 * An element that is part of index.html.
 * @param {string} id
 */
export const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * Makes `parent` show `children` while keeping the elements already there. Live updates arrive every
 * second or two, and replacing the elements would drop clicks, focus, hover and animations. An element
 * with `data-key` is moved to its new place instead of being rebuilt.
 * @param {Element} parent
 * @param {...Child} children
 */
export function patch(parent, ...children) {
  const next = present(children).map((c) => (c instanceof Node ? c : document.createTextNode(c)));
  const keyed = new Map();
  for (const child of /** @type {HTMLCollectionOf<HTMLElement>} */ (parent.children)) {
    if (child.dataset.key) keyed.set(child.dataset.key, child);
  }

  next.forEach((want, i) => {
    const have = parent.childNodes[i] ?? null;
    const key = keyOf(want);
    const match = key ? keyed.get(key) : keyOf(have) ? null : have;
    if (match && match.nodeName === want.nodeName) {
      if (match !== have) parent.insertBefore(match, have);
      morph(match, want);
    } else if (!key && have && !keyOf(have)) have.replaceWith(want);
    else parent.insertBefore(want, have);
  });
  while (parent.childNodes.length > next.length) parent.lastChild?.remove();
}

/** @param {Node | null} node */
const keyOf = (node) => /** @type {HTMLElement | null} */ (node)?.dataset?.key;

/**
 * Turns the element on screen into the wanted one.
 * @param {ChildNode} have
 * @param {Node} want
 */
function morph(have, want) {
  if (have instanceof Text) {
    const { data } = /** @type {Text} */ (want);
    if (have.data !== data) have.data = data;
    return;
  }
  // Only inputs and selects have the last two, so the casts name the widest case.
  const to = /** @type {HTMLInputElement} */ (have);
  const from = /** @type {HTMLInputElement} */ (want);
  for (const { name } of [...to.attributes]) if (!from.hasAttribute(name)) to.removeAttribute(name);
  for (const { name, value } of from.attributes) if (to.getAttribute(name) !== value) to.setAttribute(name, value);
  for (const handler of HANDLERS) Reflect.set(to, handler, from[handler]);
  // Read before the children are moved out of `want`.
  const { value, checked } = from;
  patch(to, [...from.childNodes]);
  if (to.tagName === 'SELECT' && document.activeElement !== to) to.value = value;
  if (to.tagName === 'INPUT') to.checked = checked;
}

/**
 * A link to somewhere outside; anything that is not a web address stays as text.
 * @param {string | undefined} url
 * @param {string} label
 */
export const link = (url, label) =>
  /^https?:\/\//.test(url ?? '')
    ? h('a', { href: url, target: '_blank', rel: 'noreferrer', onclick: (e) => e.stopPropagation() }, label)
    : h('span', null, label);
