/* Draws the mini panel on a canvas, for the browsers that can only float a video. Only presentation. */
import { STAGE_LABEL } from '../lib/format.js';

/** @import { MiniDigest, MiniRow } from '../lib/mini.js' */
/** @typedef {Record<string, string>} Palette resolved colors of the theme, by token name without `--` */

/** Logical size; the canvas has twice the pixels so text stays sharp in the floating window. */
export const VIDEO_SIZE = { width: 360, height: 280, scale: 2 };
export const VIDEO_ROWS = 3;
const FONT = 'Roboto, Arial, "Helvetica Neue", Helvetica, sans-serif';
const HEAD = 44;
const ROW = 68;

/** @type {Record<MiniRow['state'], { color: string, soft: string, text: string }>} */
const STATE = {
  needs_you: { color: 'sun', soft: 'sun-soft', text: 'sun-text' },
  error: { color: 'coral', soft: 'coral-soft', text: 'coral' },
  working: { color: 'sky', soft: 'sky-soft', text: 'sky' },
  unseen: { color: 'leaf', soft: 'leaf-soft', text: 'leaf' },
  idle: { color: 'mist', soft: 'mist-soft', text: 'ink-2' },
};
const TONE = { alert: 'sun', busy: 'sky', calm: 'mist' };

/**
 * Cuts `text` with an ellipsis so it fits in `max` pixels.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} max
 */
function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= max) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, low)}…`;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {string} label
 * @param {string} bg
 * @param {string} fg
 * @param {boolean} dim
 * @returns {number} where the next pill starts
 */
function pill(ctx, x, y, label, bg, fg, dim) {
  ctx.font = `700 12px ${FONT}`;
  const w = ctx.measureText(label).width + 16;
  ctx.globalAlpha = dim ? 0.4 : 1;
  ctx.fillStyle = bg;
  rounded(ctx, x, y, w, 20, 10);
  ctx.fillStyle = fg;
  ctx.fillText(label, x + 8, y + 10);
  ctx.globalAlpha = 1;
  return x + w + 6;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {MiniRow} row
 * @param {number} y top of the card
 * @param {Palette} c
 */
function drawRow(ctx, row, y, c) {
  const { width: W } = VIDEO_SIZE;
  const look = STATE[row.state];
  const x = 10;
  const cardW = W - 20;
  const cardH = ROW - 6;

  ctx.fillStyle = c.card;
  rounded(ctx, x, y, cardW, cardH, 10);
  ctx.fillStyle = c[look.color];
  rounded(ctx, x, y, 4, cardH, 2);

  // Status badge on the top-right
  ctx.font = `700 11px ${FONT}`;
  const badgeW = ctx.measureText(row.statusLabel).width + 14;
  const badgeX = x + cardW - badgeW - 8;
  ctx.fillStyle = c[look.soft];
  rounded(ctx, badgeX, y + 7, badgeW, 18, 9);
  ctx.fillStyle = c[look.text];
  ctx.fillText(row.statusLabel, badgeX + 7, y + 16);

  // Title
  ctx.fillStyle = c.ink;
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText(fit(ctx, row.title, badgeX - x - 18), x + 12, y + 16);

  // Progress bar + stage + project
  for (let i = 0; i < 6; i += 1) {
    const active = i === row.stageIndex;
    const passed = i < row.stageIndex || row.reached[i];
    ctx.fillStyle = active || passed ? c.path : c.line;
    ctx.globalAlpha = passed && !active ? 0.55 : 1;
    rounded(ctx, x + 12 + i * 16, y + 31, 13, 4, 2);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = c['ink-2'];
  ctx.font = `700 11px ${FONT}`;
  const stageText = row.stage ? STAGE_LABEL[row.stage] : 'Início';
  const meta = [stageText, row.project, row.when].filter(Boolean).join(' · ');
  ctx.fillText(fit(ctx, meta, cardW - 122), x + 112, y + 33);

  // Detail
  ctx.fillStyle = c.ink;
  ctx.font = `400 12px ${FONT}`;
  ctx.fillText(fit(ctx, row.detail, cardW - 20), x + 12, y + 50);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {MiniDigest} digest
 * @param {Palette} c
 */
export function drawPanel(ctx, digest, c) {
  const { width: W, height: H, scale } = VIDEO_SIZE;
  const { counts, rows, hidden, tone } = digest;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c.card;
  ctx.fillRect(0, 0, W, HEAD);
  ctx.fillStyle = c[TONE[tone]];
  ctx.fillRect(0, 0, W, 4);

  let x = 10;
  x = pill(ctx, x, 13, `! ${counts.asking}`, c['sun-soft'], c['sun-text'], !counts.asking);
  x = pill(ctx, x, 13, `… ${counts.working}`, c['sky-soft'], c.sky, !counts.working);
  pill(ctx, x, 13, `✓ ${counts.unseen}`, c['leaf-soft'], c.leaf, !counts.unseen);
  ctx.font = `800 13px ${FONT}`;
  ctx.fillStyle = c.ink;
  ctx.textAlign = 'right';
  ctx.fillText('Torre', W - 10, 23);
  ctx.textAlign = 'left';
  ctx.fillStyle = c.line;
  ctx.fillRect(0, HEAD - 2, W, 2);

  if (!rows.length) {
    ctx.fillStyle = c['ink-2'];
    ctx.font = `400 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(counts.total ? 'Tudo tranquilo por aqui.' : 'Nenhuma sessão acompanhada.', W / 2, (H + HEAD) / 2);
    ctx.textAlign = 'left';
    return;
  }
  rows.forEach((row, i) => {
    drawRow(ctx, row, HEAD + 8 + i * ROW, c);
  });
  if (hidden > 0) {
    ctx.fillStyle = c['ink-2'];
    ctx.font = `400 11px ${FONT}`;
    ctx.fillText(`+${hidden} sessões ativas na Torre`, 12, H - 10);
  }
}
