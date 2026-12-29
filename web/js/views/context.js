/* What the views can read and do. main.js provides it. */

/**
 * @typedef {object} ViewContext
 * @property {(id: string, draft?: string) => void} open opens a session in the drawer
 * @property {(id: string) => void} openTask
 * @property {(id: string) => unknown} openSession opens a session in its agent
 * @property {string[]} order the order the person gave to the cards
 * @property {boolean} manual whether the cards follow that order
 * @property {(manual: boolean) => void} setManual
 * @property {(id: string, step: number) => void} nudge
 * @property {(id: string) => void} raise
 * @property {Set<string>} freshIds sessions that have just started calling
 * @property {Set<string>} openGroups folded groups the person opened
 * @property {number} period days shown on the board; 0 is all
 * @property {(days: number) => void} setPeriod
 */

export {};
