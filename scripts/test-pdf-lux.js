// Local preview of the spec book: node scripts/test-pdf-lux.js <imagesDir> <out.pdf>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { buildPdf } from '../api/_lib/pdf.js';
const dir = process.argv[2] || '/home/claude/pdftest', out = process.argv[3] || '/tmp/spec.pdf';
const rd = (f) => (existsSync(`${dir}/${f}`) ? readFileSync(`${dir}/${f}`) : null);
const build = { name: "Collector's Loft - F50 + 911", plan_id: 'a1', updated_at: new Date().toISOString(),
  config: { plan: 'a1', cars: { bays: ['f50', 'p911', null, null], layout: 2 }, lift: { on: false },
    room: { art: true, furn: true, leds: true, mezz: true, time: 'night', accent: 'Ember' },
    floor: { color: 'Gray', finish: 'polished' }, walls: { left: 'panels', right: 'panels' }, mezzWood: 'Natural' } };
const bytes = await buildPdf({ build, profile: { first_name: 'Scott', last_name: 'Hannaman' },
  images: { entrance: rd('entrance.jpg'), overview: rd('overview.jpg'), art: rd('art.jpg'), plan: rd('plan.jpg') },
  photoreal: { entrance: rd('photo-entrance.jpg') } });
writeFileSync(out, bytes); console.log(out, bytes.length);
