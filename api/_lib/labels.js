// Human-readable names for the PDF. Keep in step with PLANS / RW / CARS in public/index.html.
export const PLANS = {
  a1: ['Type A · 1', "25' x 50'"],
  a2: ['Type A · 2', "25' x 50' + 7' bump-out"],
  b1: ['Type B · 1', "20' x 50'"],
  b2: ['Type B · 2', "20' x 50'"],
  c:  ['Type C',     "17' x 50'"],
};
export const WALLS = {
  slats: 'Black slats', woodslat: 'Walnut acoustic slats', panels: 'Smooth panels', trowel: 'Troweled concrete',
  concrete: 'Architectural concrete', brick: 'Painted brick', shiplap: 'Wood planks', ribbed: 'Ribbed metal', carbon: 'Carbon fibre',
};
export const CARS = {
  f50: 'Ferrari F50', p911: 'Porsche 911 Turbo', g63: 'Mercedes-AMG G 63', mbss: 'Mercedes-Benz SS Roadster',
  f40: 'Ferrari F40 Liberty Walk', revu: 'Lamborghini Revuelto', cuda: "Plymouth Hemi 'Cuda 1971", huay: 'Pagani Huayra', mf1: 'McLaren F1',
};
export const PARTS = {
  leftWall: 'Left wall colour', feature: 'Back wall concrete', backWhite: 'Back wall (no mezzanine)', rightWall: 'Right wall colour',
  frontWall: 'Front & side walls', ceiling: 'Ceiling', restroom: 'Restroom walls', metal: 'Steel, beams & railings',
  cabinets: 'Cabinets', counters: 'Counters & bar top', stools: 'Bar stools', sofa: 'Sofa', table: 'Coffee table',
};
export const INCLUDED = [
  "14' motorized commercial door, obscure glass",
  "4' x 8' skylight",
  'Private finished restroom',
  '150A, 120/208V, individually metered',
  "Electric heat pump + 60\" paddle fan",
  '6" reinforced slab, epoxy finish',
  'Wet-pipe sprinklers',
  'Cable and internet conduit',
  'Gated, 24/7 controlled access',
  'Fee-simple commercial condominium',
];
export const DISCLAIMER =
  "Terminal One Motor + Yacht Club is offered by Cantera Development Group. Exclusively represented by Realogics Sotheby's " +
  'International Realty. Renderings are artist\'s concepts; furnishings, vehicles, artwork and finishes shown are for illustration ' +
  'and are not included unless stated in the purchase agreement. Owner build-outs are subject to association rules, architectural ' +
  'review, available electrical capacity and permits. Prices, plans, specifications and availability are subject to change without ' +
  'notice. This is not an offer to sell, or a solicitation of an offer to buy, any unit; an offer can be made only with the public ' +
  'offering statement. Saving a build does not reserve a unit or create a purchase agreement.';
export const CONTACTS = [
  ['Jay Kipp', '206.853.9153', 'jay.kipp@rsir.com'],
  ['Neda Perrina', '206.218.8589', 'neda.perrina@rsir.com'],
];

// selections table rows from a saved config
export function selections(cfg = {}) {
  const r = cfg.room || {}, c = cfg.cars || {}, L = cfg.lift || {};
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
  const cars = (c.bays || []).slice(0, c.layout === 4 ? 4 : 2).map((id) => (id ? CARS[id] || id : null)).filter(Boolean);
  const rows = [
    ['Floor plan', (PLANS[cfg.plan] || [cfg.plan])[0] + (PLANS[cfg.plan] ? ` · ${PLANS[cfg.plan][1]}` : '')],
    ['Mezzanine', r.mezz === false ? 'None (open double-height room)' : 'Yes · deck at 10\''],
    ['Floor', `${cap(cfg.floor?.finish || 'polished')} concrete, ${cfg.floor?.color || 'Gray'}`],
  ];
  if (r.mezz !== false && cfg.mezzWood) rows.push(['Mezzanine floor', `${cfg.mezzWood} wood`]);
  rows.push(['Left wall', WALLS[cfg.walls?.left] || cfg.walls?.left || '-']);
  rows.push(['Right wall', WALLS[cfg.walls?.right] || cfg.walls?.right || '-']);
  rows.push(['Parking layout', c.layout === 4 ? 'Four-car layout' : 'Two-car layout']);
  if (cars.length) rows.push(['Vehicles shown', cars.join(', ')]);
  if (L.on) rows.push(['Car lift', `4-post, 8,000 lb, over bay ${(L.bay || 0) + 1}${L.under && CARS[L.under] ? ` · ${CARS[L.under]} beneath` : ''}`]);
  const extras = [r.furn && 'Lounge, bar & kitchenette', r.art && 'Feature artwork', r.fans && 'Ceiling fans', cfg.bike && 'Motorcycle display'].filter(Boolean);
  if (extras.length) rows.push(['Interior package', extras.join(', ')]);
  if (r.accent) rows.push(['Accent lighting', r.accent]);
  return rows;
}
