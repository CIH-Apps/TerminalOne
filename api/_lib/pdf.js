// Terminal One spec book: 3-page, letter, editorial / luxury-magazine layout.
// Fonts: Cormorant Garamond (serif) + Montserrat (sans), both SIL OFL, subset to Latin in ./assets.
import { readFileSync } from 'node:fs';
import {
  PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, setCharacterSpacing,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { PLANS, selections, INCLUDED, DISCLAIMER, CONTACTS } from './labels.js';

const asset = (f) => readFileSync(new URL(`./assets/${f}`, import.meta.url));
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const PAPER = hex('#FAF7F1'), INK = hex('#1E1C1A'), GOLD = hex('#B8954A'), MUTE = hex('#857D70'), RULE = hex('#DDD5C6'), NIGHT = hex('#141311');

const W = 612, H = 792, M = 54, CW = W - 2 * M;
const FOOT = { a1: 1250, b1: 1000, b2: 1000, c: 850 };   // interior footprint, sq ft (a2 has a bump-out: no figure)

const clean = (s = '') => String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ');
const isPng = (b) => b && b[0] === 0x89 && b[1] === 0x50;

export async function buildPdf({ build, profile, images = {}, photoreal = {} }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(clean(`Terminal One - ${build.name}`)); doc.setAuthor('Terminal One Motor & Yacht Club');
  doc.setCreator('Terminal One Garage Builder'); doc.setSubject('Private garage specification');

  const F = {
    light: await doc.embedFont(asset('serif-light.ttf'), { subset: true }),
    italic: await doc.embedFont(asset('serif-italic.ttf'), { subset: true }),
    serif: await doc.embedFont(asset('serif-medium.ttf'), { subset: true }),
    sans: await doc.embedFont(asset('sans.ttf'), { subset: true }),
    sansM: await doc.embedFont(asset('sans-medium.ttf'), { subset: true }),
  };
  const logo = await doc.embedPng(asset('logo-dark.png'));
  const logoLight = await doc.embedPng(asset('logo-light.png'));
  const mono = await doc.embedPng(asset('monogram.png'));
  let planImg = null; try { planImg = await doc.embedPng(asset(`plans/${build.config?.plan || build.plan_id}.png`)); } catch {}

  // photoreal images win over the raw 3D shots, view by view
  const img = {};
  for (const k of ['entrance', 'overview', 'art', 'plan']) {
    const bytes = photoreal[k] || images[k]; if (!bytes) continue;
    try { img[k] = isPng(bytes) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes); } catch {}
  }

  // ── drawing helpers ──
  const tw = (s, f, size, track = 0) => f.widthOfTextAtSize(clean(s), size) + track * Math.max(0, clean(s).length - 1);
  const text = (p, s, x, y, { f = F.sans, size = 9, color = INK, track = 0, align = 'left', opacity } = {}) => {
    s = clean(s); const w = tw(s, f, size, track);
    const xx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    if (track) p.pushOperators(setCharacterSpacing(track));
    p.drawText(s, { x: xx, y, size, font: f, color, opacity });
    if (track) p.pushOperators(setCharacterSpacing(0));
    return w;
  };
  const label = (p, s, x, y, o = {}) => text(p, s.toUpperCase(), x, y, { f: F.sansM, size: 6.6, color: GOLD, track: 1.6, ...o });
  const wrap = (s, f, size, width) => {
    const words = clean(s).split(/\s+/), out = []; let line = '';
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (f.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out;
  };
  const rule = (p, x1, x2, y, color = RULE, t = 0.5) => p.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color });
  // fill a box with an image, cropping the overflow (like CSS object-fit: cover)
  const cover = (p, im, x, y, w, h) => {
    const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
    p.pushOperators(pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath());
    p.drawImage(im, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
    p.pushOperators(popGraphicsState());
  };
  const contain = (p, im, x, y, w, h) => {
    const s = Math.min(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
    p.drawImage(im, { x: x + (w - iw) / 2, y: y + (h - ih) / 2, width: iw, height: ih });
  };
  const page = () => { const p = doc.addPage([W, H]); p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: PAPER }); return p; };
  const runningHead = (p, n, section) => {
    p.drawImage(mono, { x: M, y: H - 44, width: 18, height: 18 * mono.height / mono.width });
    label(p, `Terminal One  ·  ${section}`, M + 28, H - 36, { color: MUTE });
    text(p, String(n).padStart(2, '0'), W - M, H - 37, { f: F.italic, size: 11, color: MUTE, align: 'right' });
    rule(p, M, W - M, H - 52);
  };
  const folio = (p) => {
    rule(p, M, W - M, 40);
    text(p, 'Terminal One Motor & Yacht Club  ·  2737–2805 W Commodore Way, Seattle', M, 28, { size: 6.4, color: MUTE, track: 0.4 });
    text(p, "Renderings are artist's concepts", W - M, 28, { f: F.italic, size: 8, color: MUTE, align: 'right' });
  };

  const cfg = build.config || {};
  const planId = cfg.plan || build.plan_id;
  const [planName, planSize] = PLANS[planId] || [planId, ''];
  const who = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  const date = new Date(build.updated_at || Date.now()).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const rows = selections(cfg).filter(([k]) => k !== 'Floor plan');

  // ═════════ 1 · COVER ═════════
  const p1 = page();
  const heroH = 468;
  if (img.entrance) cover(p1, img.entrance, 0, H - heroH, W, heroH);
  else p1.drawRectangle({ x: 0, y: H - heroH, width: W, height: heroH, color: NIGHT });
  // masthead: a dark band across the top of the photo carrying the logo
  p1.drawRectangle({ x: 0, y: H - 74, width: W, height: 74, color: NIGHT, opacity: 0.55 });
  const lw = 236; p1.drawImage(logoLight, { x: (W - lw) / 2, y: H - 58, width: lw, height: lw * logoLight.height / logoLight.width });

  let y = H - heroH - 46;
  label(p1, 'The Private Collection', W / 2, y, { align: 'center' });
  y -= 46;
  // title: shrink to fit one or two lines
  let ts = 40; let tl = wrap(build.name, F.light, ts, CW - 20);
  while ((tl.length > 2 || tl.some((l) => F.light.widthOfTextAtSize(l, ts) > CW - 20)) && ts > 24) { ts -= 2; tl = wrap(build.name, F.light, ts, CW - 20); }
  tl.forEach((l, i) => text(p1, l, W / 2, y - i * ts * 1.05, { f: F.light, size: ts, align: 'center' }));
  y -= (tl.length - 1) * ts * 1.05 + 30;
  const deck = `A ${planName} residence${planSize ? `, ${planSize.replace(/'/g, '′').replace(/ x /, ' × ')}` : ''}${who ? `, curated for ${who}` : ''}.`;
  wrap(deck, F.italic, 14, CW - 60).forEach((l, i) => text(p1, l, W / 2, y - i * 17, { f: F.italic, size: 14, color: MUTE, align: 'center' }));
  y -= 40;
  p1.drawLine({ start: { x: W / 2 - 22, y }, end: { x: W / 2 + 22, y }, thickness: 0.8, color: GOLD });

  // three key figures
  const stats = [
    ['Residence', planName],
    ['Footprint', FOOT[planId] ? `${FOOT[planId].toLocaleString()} sq ft` : planSize],
    ['Ceiling', '20 ft clear'],
  ];
  const sy = 104, colW = CW / 3;
  stats.forEach(([k, v], i) => {
    const cx = M + colW * i + colW / 2;
    label(p1, k, cx, sy + 22, { align: 'center', color: MUTE });
    text(p1, v, cx, sy, { f: F.serif, size: 15, align: 'center' });
    if (i) p1.drawLine({ start: { x: M + colW * i, y: sy - 6 }, end: { x: M + colW * i, y: sy + 32 }, thickness: 0.5, color: RULE });
  });
  rule(p1, M, W - M, 66);
  text(p1, 'Seattle  ·  Salmon Bay', M, 48, { size: 6.6, color: MUTE, track: 1.2 });
  text(p1, date, W - M, 48, { f: F.italic, size: 9.5, color: MUTE, align: 'right' });

  // ═════════ 2 · THE SPECIFICATION ═════════
  const p2 = page(); runningHead(p2, 2, 'The Specification');
  y = H - 66;
  const imH = 236;
  if (img.overview) cover(p2, img.overview, M, y - imH, CW, imH);
  y -= imH + 14;
  text(p2, 'The full residence, seen in cutaway.', M, y, { f: F.italic, size: 10, color: MUTE });
  y -= 40;

  // left: selections · right: floor plan
  const leftW = 268, gap = 30, rx = M + leftW + gap, rw = CW - leftW - gap;
  const topY = y;
  text(p2, 'Your Selections', M, y, { f: F.light, size: 26 }); y -= 22;
  // rows run down the left column; anything that doesn't fit continues under the floor plan
  const ph = Math.min(topY - 24 - 92, rows.length > 9 ? Math.max(150, 300 - (rows.length - 9) * 52) : 300);
  let cx = M, cw = leftW, spill = false;
  for (const [k, v] of rows) {
    const ls = wrap(v, F.serif, 11, cw), need = 13 + ls.length * 12.5 + 14;
    if (y - need < 58) { if (spill) break; spill = true; cx = rx; cw = rw; y = topY - 16 - (planImg ? ph : 280) - 44; }
    label(p2, k, cx, y);
    wrap(v, F.serif, 11, cw).forEach((l, i) => text(p2, l, cx, y - 13 - i * 12.5, { f: F.serif, size: 11 }));
    y -= 13 + wrap(v, F.serif, 11, cw).length * 12.5 + 5; rule(p2, cx, cx + cw, y + 2); y -= 9;
  }
  label(p2, 'Floor Plan', rx, topY - 4);
  if (planImg) {
    p2.drawRectangle({ x: rx, y: topY - 16 - ph, width: rw, height: ph, borderColor: RULE, borderWidth: 0.5 });
    contain(p2, planImg, rx + 8, topY - 12 - ph, rw - 16, ph - 8);
    text(p2, `${planName}  ·  ${planSize.replace(/'/g, '′').replace(/ x /, ' × ')}`, rx, topY - 32 - ph, { f: F.italic, size: 10, color: MUTE });
  } else if (img.plan) {
    contain(p2, img.plan, rx, topY - 300, rw, 280);
  }
  folio(p2);

  // ═════════ 3 · THE RESIDENCE ═════════
  const p3 = page(); runningHead(p3, 3, 'The Residence');
  y = H - 66;
  const fh = 236;
  if (img.art) cover(p3, img.art, M, y - fh, CW, fh);
  y -= fh + 14;
  if (img.art) { text(p3, 'The feature wall, gallery-lit.', M, y, { f: F.italic, size: 10, color: MUTE }); y -= 40; }

  text(p3, 'Included in Every Residence', M, y, { f: F.light, size: 24 }); y -= 26;
  const half = Math.ceil(INCLUDED.length / 2), cw2 = (CW - 30) / 2;
  INCLUDED.forEach((s, i) => {
    const col = i < half ? 0 : 1, row = i % half, x = M + col * (cw2 + 30), yy = y - row * 21;
    p3.drawLine({ start: { x, y: yy + 3.2 }, end: { x: x + 8, y: yy + 3.2 }, thickness: 0.7, color: GOLD });
    text(p3, s, x + 16, yy, { f: F.serif, size: 11 });
  });
  y -= half * 21 + 22;

  // private viewings panel
  const panH = 92;
  p3.drawRectangle({ x: M, y: y - panH, width: CW, height: panH, color: NIGHT });
  label(p3, 'Private Viewings', M + 22, y - 24);
  text(p3, 'By appointment with your Terminal One advisors.', M + 22, y - 44, { f: F.italic, size: 12, color: PAPER });
  CONTACTS.forEach(([n, ph, em], i) => {
    const x = M + 22 + i * ((CW - 44) / 2);
    text(p3, n, x, y - 66, { f: F.serif, size: 12.5, color: PAPER });
    text(p3, `${ph}   ${em}`, x, y - 80, { size: 7.4, color: hex('#C9C1B2'), track: 0.3 });
  });
  y -= panH + 22;

  const dl = wrap(DISCLAIMER, F.sans, 6.2, CW);
  const lgw = 150, lgh = lgw * logo.height / logo.width;
  const discTop = Math.min(y, 70 + dl.length * 8.2);
  dl.forEach((l, i) => text(p3, l, M, discTop - i * 8.2, { size: 6.2, color: MUTE }));
  p3.drawImage(logo, { x: (W - lgw) / 2, y: 30, width: lgw, height: lgh });

  return doc.save();
}
