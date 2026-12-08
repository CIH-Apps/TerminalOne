// Builds the letter-size spec sheet for one saved build.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { selections, INCLUDED, DISCLAIMER, CONTACTS } from './labels.js';

const INK = rgb(0.10, 0.10, 0.09), MUTE = rgb(0.43, 0.42, 0.38), GOLD = rgb(0.54, 0.44, 0.18), RULE = rgb(0.87, 0.85, 0.80);
// standard PDF fonts only cover WinAnsi: map the few characters the tool uses
const clean = (s = '') => String(s).replace(/[′‘’]/g, "'").replace(/[″“”]/g, '"').replace(/[–—]/g, '-').replace(/×/g, 'x')
  .replace(/[^\x20-\x7E -ÿ]/g, '');

function wrap(text, font, size, width) {
  const words = clean(text).split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > width && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}

export async function buildPdf({ build, profile, images = {} }) {
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`Terminal One - ${build.name}`)); doc.setAuthor('Terminal One Motor + Yacht Club'); doc.setCreator('Terminal One Garage Builder');
  const sans = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), serif = await doc.embedFont(StandardFonts.TimesRoman);
  const img = {}; for (const [k, bytes] of Object.entries(images)) { if (bytes) try { img[k] = await doc.embedJpg(bytes); } catch { /* skip bad image */ } }
  const W = 612, H = 792, M = 48, CW = W - 2 * M;
  const text = (p, s, x, y, o = {}) => p.drawText(clean(s), { x, y, size: o.size || 10, font: o.font || sans, color: o.color || INK });
  const fit = (p, im, x, yTop, maxW, maxH) => { const sc = Math.min(maxW / im.width, maxH / im.height), w = im.width * sc, h = im.height * sc;
    p.drawImage(im, { x: x + (maxW - w) / 2, y: yTop - h, width: w, height: h }); return h; };
  const header = (p) => {
    text(p, 'T E R M I N A L   O N E', M, H - M - 4, { font: bold, size: 13 });
    text(p, 'MOTOR + YACHT CLUB  ·  SEATTLE', M, H - M - 18, { size: 7.5, color: MUTE });
    const who = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || profile?.email || '';
    const date = new Date(build.updated_at || Date.now()).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    [who && `Prepared for ${who}`, `Saved ${date}`].filter(Boolean).forEach((s, i) => { const t = clean(s); text(p, t, W - M - sans.widthOfTextAtSize(t, 8.5), H - M - 4 - i * 12, { size: 8.5, color: MUTE }); });
    p.drawLine({ start: { x: M, y: H - M - 26 }, end: { x: W - M, y: H - M - 26 }, thickness: 0.8, color: INK });
    return H - M - 38;
  };
  const footer = (p, n) => { text(p, `Terminal One Garage Builder  ·  2737-2805 W Commodore Way, Seattle, WA 98199  ·  Page ${n}`, M, 22, { size: 7, color: MUTE }); };

  // ── page 1 ──
  const p1 = doc.addPage([W, H]); let y = header(p1);
  if (img.entrance) y -= fit(p1, img.entrance, M, y, CW, 225) + 14;
  text(p1, build.name, M, y - 20, { font: serif, size: 24 }); y -= 26;
  const plan = selections(build.config)[0][1];
  text(p1, plan + "  ·  ~20' ceilings", M, y - 14, { size: 9.5, color: MUTE }); y -= 30;

  const colL = 190, xR = M + colL + 22, wR = CW - colL - 22;
  const topY = y;
  text(p1, 'FLOOR PLAN', M, y - 8, { font: bold, size: 7.5, color: GOLD });
  if (img.plan) fit(p1, img.plan, M, y - 16, colL, 175);
  text(p1, 'YOUR SELECTIONS', xR, y - 8, { font: bold, size: 7.5, color: GOLD }); y -= 20;
  for (const [k, v] of selections(build.config)) {
    const lines = wrap(v, sans, 9, wR - 110);
    text(p1, k, xR, y - 9, { size: 9, color: MUTE });
    lines.forEach((ln, i) => text(p1, ln, xR + 110, y - 9 - i * 11, { size: 9 }));
    y -= 8 + lines.length * 11; p1.drawLine({ start: { x: xR, y }, end: { x: W - M, y }, thickness: 0.5, color: RULE }); y -= 4;
  }
  y = Math.min(y, topY - 195) - 16;
  const included = (p, yy) => { text(p, 'INCLUDED IN EVERY GARAGE', M, yy, { font: bold, size: 7.5, color: GOLD }); yy -= 14;
    INCLUDED.forEach((s, i) => text(p, '·  ' + s, M + (i % 2) * (CW / 2), yy - Math.floor(i / 2) * 12, { size: 8.5 }));
    return yy - Math.ceil(INCLUDED.length / 2) * 12 - 10; };
  const incOnP1 = y - 14 - Math.ceil(INCLUDED.length / 2) * 12 > 48;
  if (incOnP1) included(p1, y);
  footer(p1, 1);

  // ── page 2 ──
  const p2 = doc.addPage([W, H]); y = header(p2);
  if (!incOnP1) y = included(p2, y - 8) - 6;
  for (const [k, label] of [['overview', 'CUTAWAY'], ['art', 'FEATURE WALL']]) {
    if (!img[k]) continue;
    text(p2, label, M, y - 8, { font: bold, size: 7.5, color: GOLD }); y -= 14;
    y -= fit(p2, img[k], M, y, CW, incOnP1 ? 245 : 205) + 16;
  }
  text(p2, 'YOUR SALES TEAM', M, y - 8, { font: bold, size: 7.5, color: GOLD }); y -= 24;
  CONTACTS.forEach(([n, ph, em], i) => { const x = M + i * (CW / 2); text(p2, n, x, y, { font: bold, size: 10 }); text(p2, `${ph}  ·  ${em}`, x, y - 13, { size: 9 }); });
  y -= 40;
  wrap(DISCLAIMER, sans, 7.5, CW).forEach((ln, i) => text(p2, ln, M, y - i * 10, { size: 7.5, color: MUTE }));
  footer(p2, 2);
  return doc.save();
}
