// Renders a sample PDF without Supabase:  node scripts/test-pdf.js [entrance.jpg] [plan.jpg] [overview.jpg] [art.jpg]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildPdf } from '../api/_lib/pdf.js';
const [entrance, plan, overview, art] = process.argv.slice(2).map((p) => (p ? readFileSync(p) : null));
const build = { name: 'Unit A · Curator', updated_at: new Date().toISOString(), config: {
  schemaVersion: 1, plan: 'a1', room: { mezz: true, art: true, furn: true, fans: false, door: false, leds: true, time: 'night', accent: 'Ember' },
  floor: { finish: 'polished', color: 'Dark gray' }, mezzWood: 'Natural', walls: { left: 'woodslat', right: 'panels' }, parts: {},
  cars: { layout: 2, bays: ['f50', 'p911', null, null], paint: {}, spots: [60, 60, 60, 60] }, lift: { on: true, bay: 0, raise: 80, under: 'g63' }, bike: true } };
const bytes = await buildPdf({ build, profile: { first_name: 'Pat', last_name: 'Buyer', email: 'pat@example.com' }, images: { entrance, plan, overview, art } });
mkdirSync('scripts/out', { recursive: true }); writeFileSync('scripts/out/sample.pdf', bytes); console.log('wrote scripts/out/sample.pdf', bytes.length, 'bytes');
