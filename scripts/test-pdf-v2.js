// v2 build (multi-lift, labels) through the spec book: node scripts/test-pdf-v2.js <imagesDir> <out.pdf>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { buildPdf } from '../api/_lib/pdf.js';
const dir = process.argv[2] || '/home/claude/pdftest', out = process.argv[3] || '/tmp/spec-v2.pdf';
const rd = (f) => (existsSync(`${dir}/${f}`) ? readFileSync(`${dir}/${f}`) : null);
const build = { name: 'Four-bay collector loft', plan_id: 'a2', updated_at: new Date().toISOString(),
  config: { schemaVersion: 2, plan: 'a2', cars: { bays: ['svj', 'p911b', 'sl300', 'f40n'], layout: 4 },
    lifts: [{ bay: 0, raise: 100, under: 'gt3' }, { bay: 1, raise: 100, under: 'cam69' }],
    room: { art: true, furn: true, fans: true, mezz: true, time: 'night', accent: 'Ember' }, bike: true, artwork: 'f50',
    floor: { color: 'Black', finish: 'epoxy' }, walls: { left: 'woodslat', right: 'brick', back: 'concrete' },
    labels: { walls: { left: 'Walnut acoustic slats', right: 'Painted brick', back: 'Architectural concrete' },
      mezzFloor: 'Hardwood · Walnut', artwork: 'Ferrari F50 · Crimson in motion' } } };
const bytes = await buildPdf({ build, profile: { first_name: 'Scott', last_name: 'Hannaman' },
  images: { entrance: rd('entrance.jpg'), overview: rd('overview.jpg'), art: rd('art.jpg'), plan: rd('plan.jpg') }, photoreal: {} });
writeFileSync(out, bytes); console.log(out, bytes.length);
