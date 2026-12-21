// Human-readable names for the PDF. Keep in step with PLANS / RW / CARS in public/index.html.
export const PLANS = {
  a1: ['Type A · 1', "25' x 50'"],
  a2: ['Type A · 2', "25' x 50' + 7' bump-out"],
  b1: ['Type B · 1', "20' x 50'"],
  b2: ['Type B · 2', "20' x 50'"],
  c:  ['Type C',     "17' x 50'"],
};
export const WALLS = {
  // fallback only: v2 builds carry their own wall names in config.labels
  drywall: 'White drywall', slats: 'Black slats', woodslat: 'Walnut acoustic slats', panels: 'Smooth panels', trowel: 'Troweled concrete',
  concrete: 'Architectural concrete', brick: 'Painted brick', shiplap: 'Wood planks', ribbed: 'Ribbed metal', carbon: 'Carbon fibre',
};
export const CARS = {
  p930: "Porsche 911 Turbo (930) 1975",
  p918v: "Porsche 918 Spyder",
  gt3: "Porsche 911 GT3",
  p914: "Porsche 914/6 GT",
  p550: "Porsche 550 Spyder",
  p911b: "Porsche 911 Turbo (992)",
  g63: "Mercedes-AMG G 63",
  revu: "Lamborghini Revuelto",
  huay: "Pagani Huayra",
  f40n: "Ferrari F40",
  lafa: "Ferrari LaFerrari Aperta",
  roma: "Ferrari Roma",
  f50v: "Ferrari F50",
  f250: "Ferrari 250 GT SWB Berlinetta",
  must: "Ford Mustang 1969 (John Bowe)",
  mf1: "McLaren F1",
  cam69: "Chevrolet Camaro SS",
  sf90xx: "Ferrari SF90 XX Stradale",
  jesko: "Koenigsegg Jesko Absolut",
  cc850k: "Koenigsegg CC850 (alt)",
  cc850: "Koenigsegg CC850",
  sls: "Mercedes-Benz SLS AMG",
  sl300: "Mercedes-Benz 300 SL Gullwing",
  mart: "McLaren Artura",
  m720: "McLaren 720S Spider",
  lcnt: "Lamborghini Countach (1989)",
  lgal: "Lamborghini Gallardo (2010)",
  lrev: "Lamborghini Revent\u00f3n",
  lven: "Lamborghini Veneno",
  aval: "Aston Martin Valour (2024)",
  adbr: "Aston Martin DBR1",
  adb11: "Aston Martin DB11 (2017)",
  adb5f: "Aston Martin DB5",
  puto: "Pagani Utopia (2023)",
  pzon: "Pagani Zonda C12",
  f288: "Ferrari 288 GTO",
  gtr: "Nissan GT-R (R35)",
  nsx: "Honda NSX (1990)",
  svj: "Lamborghini Aventador SVJ Roadster",
  // ids used by builds saved before the 12-18 catalogue
  f50: 'Ferrari F50', p911: 'Porsche 911 Turbo', f40: 'Ferrari F40', mbss: 'Mercedes-Benz SS Roadster', cuda: "Plymouth Hemi 'Cuda",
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

// selections table rows from a saved config (v1 and v2 builds)
export function selections(cfg = {}) {
  const r = cfg.room || {}, c = cfg.cars || {}, lb = cfg.labels || {};
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
  const car = (id) => (id ? lb.cars?.[id] || CARS[id] || id : null);
  const wall = (side) => lb.walls?.[side] || WALLS[cfg.walls?.[side]] || cfg.walls?.[side] || '-';
  const cars = (c.bays || []).slice(0, c.layout === 4 ? 4 : 2).map(car).filter(Boolean);
  const lifts = Array.isArray(cfg.lifts) ? cfg.lifts : (cfg.lift?.on ? [cfg.lift] : []);
  const finish = cfg.floor?.finish === 'epoxy' ? 'Epoxy' : `${cap(cfg.floor?.finish || 'polished')} concrete`;
  const rows = [
    ['Floor plan', (PLANS[cfg.plan] || [cfg.plan])[0] + (PLANS[cfg.plan] ? ` · ${PLANS[cfg.plan][1]}` : '')],
    ['Mezzanine', r.mezz === false ? 'None (open double-height room)' : 'Yes · deck at 10\''],
    ['Floor', `${finish}, ${cfg.floor?.color || 'Gray'}`],
  ];
  if (r.mezz !== false && lb.mezzFloor) rows.push(['Mezzanine floor', lb.mezzFloor]);
  else if (r.mezz !== false && cfg.mezzWood) rows.push(['Mezzanine floor', `${cfg.mezzWood} wood`]);
  rows.push(['Left wall', wall('left')]);
  rows.push(['Right wall', wall('right')]);
  if (cfg.walls?.back) rows.push(['Back wall', wall('back')]);
  rows.push(['Parking layout', c.layout === 4 ? 'Four-car layout' : 'Two-car layout']);
  if (cars.length) rows.push(['Vehicles shown', cars.join(', ')]);
  if (lifts.length) rows.push([lifts.length > 1 ? 'Car lifts' : 'Car lift',
    `4-post, 8,000 lb, ${lifts.map((L) => `bay ${(L.bay || 0) + 1}${L.under ? ` (${car(L.under)} beneath)` : ''}`).join(', ')}`]);
  const extras = [r.furn && 'Lounge, bar & kitchenette', r.art && 'Feature artwork', r.fans && 'Ceiling fans', cfg.bike && 'Motorcycle display'].filter(Boolean);
  if (extras.length) rows.push(['Interior package', extras.join(', ')]);
  if (r.art && lb.artwork) rows.push(['Artwork', lb.artwork]);
  if (r.accent) rows.push(['Accent lighting', r.accent]);
  return rows;
}
