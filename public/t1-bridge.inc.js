// ─────────────────────────────────────────────────────────────────────────────
// T1 BRIDGE v2 — pasted into index.html, INSIDE the <script type="module">,
// immediately ABOVE the final line `frame();`.  It must live in that script because it
// uses the tool's own variables (state, bays, setBay, setWallFinish, goView, renderer…).
// It exposes window.T1 for public/t1-save.js.  It changes nothing until it is called.
// v2 (12-18 build): up to 4 lifts each with a car underneath, mezzanine floor finish/colour,
// feature-wall artwork piece, back wall finish, and old car IDs mapped to the new catalogue.
// ─────────────────────────────────────────────────────────────────────────────
{
  const SCHEMA = 2;
  const $ = (s) => document.querySelector(s);
  const clickIf = (sel) => { const el = $(sel); if (el) el.click(); return !!el; };
  const setToggle = (key, on) => { if (!!state[key] !== !!on) clickIf(`.tg[data-tg="${key}"]`); };
  const setRange = (id, v) => { const el = document.getElementById(id); if (!el || v == null) return;
    el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  const onTitle = (wrap) => document.querySelector(`#${wrap} .sw.on`)?.title || null;
  const SPOT_IDS = ['spotF', 'spotP', 'spot3', 'spot4'];
  // car IDs from builds saved before the 12-18 catalogue
  const CAR_ALIAS = { f50: 'f50v', p911: 'p911b', f40: 'f40n', mbss: 'sl300', cuda: 'cam69', mclaren: 'mf1', porsche: 'p911b' };
  const carId = (id) => { if (!id) return null; const k = CARS[id] ? id : CAR_ALIAS[id]; return k && CARS[k] ? k : null; };
  const hasLifts = () => typeof LIFTS !== 'undefined' && Array.isArray(LIFTS);

  function getBuild() {
    const parts = {};
    PARTS.forEach(([id]) => { const v = document.querySelector(`[data-part="${id}"] .pick`)?.value; if (v) parts[id] = v; });
    const lifts = hasLifts() ? [0, 1, 2, 3].filter(liftOn).map((k) => ({ bay: k, raise: Math.round(LIFTS[k].t * 100), under: LIFTS[k].under || null })) : [];
    return {
      schemaVersion: SCHEMA,
      plan: PLAN_ID,
      room: { mezz: !!state.mezz, art: !!state.art, furn: !!state.furn, fans: !!state.fans,
              door: !!state.door, leds: !!state.leds, time: state.time, accent: onTitle('sws') },
      floor: { finish: state.floorFinish, color: (state.floorFinish === 'epoxy' ? EPOXY[state.epoxy]?.[0] : FLOORS[state.floorColor]?.[0]) || state.floorColor },
      mezzFloor: { finish: typeof mezzFinish !== 'undefined' ? mezzFinish : null, color: typeof mezzColor !== 'undefined' ? mezzColor : 0 },
      mezzWood: onTitle('msw'),                       // stair treads
      walls: { left: WALLS.left.cur, right: WALLS.right.cur, ...(WALLS.back ? { back: WALLS.back.cur } : {}) },
      parts,
      artwork: typeof artPick !== 'undefined' ? artPick : null,
      cars: { layout: state.cars4 ? 4 : 2, bays: bays.map((b) => b.car || null),
              paint: { ...carPaint }, spots: SPOT_IDS.map((id) => +(document.getElementById(id)?.value ?? 60)) },
      lifts,
      lift: { on: lifts.length > 0, bay: lifts[0]?.bay ?? 0, raise: lifts[0]?.raise ?? 0, under: lifts[0]?.under ?? null },   // v1 summary
      bike: !!state.bike,
      // human-readable names, so the PDF / Spark never depend on a copy of the catalogue
      labels: (() => { const ids = [...new Set([...bays.map((b) => b.car), ...lifts.map((l) => l.under)].filter(Boolean))];
        const a = typeof ART_LIB !== 'undefined' && typeof artPick !== 'undefined' ? ART_LIB.find((x) => x[0] === artPick) : null;
        return { cars: Object.fromEntries(ids.map((id) => [id, CARS[id]?.name || id])),
                 walls: Object.fromEntries(['left', 'right', 'back'].filter((s) => WALLS[s]).map((s) => [s, RW[WALLS[s].cur]?.name || WALLS[s].cur])),
                 floor: document.getElementById('flab')?.textContent || null,
                 mezzFloor: typeof MZF !== 'undefined' && MZF[mezzFinish] ? `${MZF[mezzFinish][0]} · ${MZC[mezzFinish][mezzColor]?.[0] || ''}` : null,
                 artwork: a ? `${a[1]} · ${a[2]}` : null }; })(),
    };
  }

  // Apply a saved build.  A different floor plan needs a page reload (the tool rebuilds the
  // room per plan), so the build is parked in sessionStorage and applied after the reload.
  async function applyBuild(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    if (cfg.plan && cfg.plan !== PLAN_ID && PLANS[cfg.plan]) {
      try { sessionStorage.setItem('t1PendingBuild', JSON.stringify(cfg)); sessionStorage.setItem('plan', cfg.plan); } catch (e) {}
      location.hash = 'plan-' + cfg.plan; location.reload(); return 'reloading';
    }
    const r = cfg.room || {};
    ['mezz', 'art', 'furn', 'fans', 'door', 'leds'].forEach((k) => { if (k in r) setToggle(k, r[k]); });
    if (r.time) clickIf(`#time button[data-t="${r.time}"]`);
    if (r.accent) clickIf(`#sws .sw[title="${r.accent}"]`);
    if (cfg.floor?.finish) clickIf(`#ffin button[data-f="${cfg.floor.finish}"]`);
    if (cfg.floor?.color) clickIf(`#fsw .sw[title="${cfg.floor.color}"]`);
    if (cfg.mezzFloor?.finish && typeof MZF !== 'undefined' && MZF[cfg.mezzFloor.finish]) {
      applyMezzFloor(cfg.mezzFloor.finish);
      const i = +cfg.mezzFloor.color || 0; if (MZC[cfg.mezzFloor.finish][i]) applyMezzColor(i);
    }
    if (cfg.mezzWood) clickIf(`#msw .sw[title="${cfg.mezzWood}"]`);
    // walls first (a finish resets its colour), then colours
    ['left', 'right', 'back'].forEach((side) => { const k = cfg.walls?.[side]; if (k && RW[k] && WALLS[side]) setWallFinish(side, k); });
    Object.entries(cfg.parts || {}).forEach(([id, hex]) => {
      if (!PARTS.find((p) => p[0] === id) || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      const preset = PRESETS.find((p) => p[1].toLowerCase() === hex.toLowerCase());
      setPart(id, hex, preset ? preset[0] : hex.toUpperCase());
    });
    if (r.art && cfg.artwork && typeof ART_LIB !== 'undefined' && ART_LIB.some((a) => a[0] === cfg.artwork)) chooseArt(cfg.artwork);
    // cars: paint first (applied as each model loads), then layout and bays
    const c = cfg.cars || {};
    Object.entries(c.paint || {}).forEach(([id, hex]) => { const k = carId(id); if (k) setCarPaint(k, hex); });
    if (c.layout === 2 || c.layout === 4) setCarsMode(c.layout);
    const ids = (c.bays || []).map(carId);                                   // unknown cars → empty bay
    for (let i = 0; i < 4; i++) { if ((bays[i].car || null) !== (ids[i] ?? null)) await setBay(i, ids[i] ?? null); }
    (c.spots || []).forEach((v, i) => setRange(SPOT_IDS[i], v));
    // lifts (v2 list; v1 builds have a single `lift`)
    const want = Array.isArray(cfg.lifts) ? cfg.lifts : (cfg.lift?.on ? [{ bay: cfg.lift.bay || 0, raise: cfg.lift.raise || 0, under: cfg.lift.under || null }] : []);
    if (hasLifts()) {
      [0, 1, 2, 3].forEach((k) => { if (LIFTS[k].on && !want.some((w) => w.bay === k)) setLift(false, k); });
      for (const w of want) {
        const k = +w.bay; if (!(k >= 0 && k < 4)) continue;
        if (!LIFTS[k].on && !setLift(true, k)) continue;                     // doesn't fit this layout: skipped (tool shows why)
        LIFT.bay = k;
        const u = carId(w.under);
        if ((LIFTS[k].under || null) !== u) await setLiftUnder(u);
        LIFT.bay = k; LIFT.t = Math.max(0, Math.min(1, (+w.raise || 0) / 100)); applyLift();
      }
    }
    setToggle('bike', !!cfg.bike);
    goView('entrance');
    return true;
  }

  // Screenshots from the tool's own camera presets, rendered at full quality.
  async function capture(views = ['entrance', 'overview', 'plan', 'art'], width = 1600) {
    const keep = { p: camera.position.clone(), t: controls.target.clone() };
    if (state.mode === 'walk') setMode('orbit', true);
    const shots = {};
    for (const v of views) {
      if (!VIEWS[v]) continue;
      goView(v);
      if (tween) { camera.position.copy(tween.p1); controls.target.copy(tween.t1); tween = null; }
      controls.update();
      const p = camera.position;
      syncMirrorLights(); G.ceil.visible = p.y < H + .2; G.right.visible = MX(p.x) < XMAX + .2; G.front.visible = p.z < Z1 + .2;
      if (envDirty) { envDirty = false; captureEnv(); }
      renderHQ();
      // copy the WebGL canvas in the same task as the render (its buffer is not preserved)
      const src = renderer.domElement, h = Math.round(width * src.height / src.width);
      const c2 = document.createElement('canvas'); c2.width = width; c2.height = h;
      c2.getContext('2d').drawImage(src, 0, 0, width, h);
      shots[v] = await new Promise((res) => c2.toBlob(res, 'image/jpeg', 0.86));
      await new Promise((r) => setTimeout(r, 30));
    }
    camera.position.copy(keep.p); controls.target.copy(keep.t); controls.update();
    document.querySelectorAll('#views button').forEach((b) => b.classList.remove('on'));
    kick(6);
    return shots;
  }

  // The view exactly as the person has framed it, rendered at full quality.
  async function captureCurrent(width = 2048) {
    const p = camera.position;
    syncMirrorLights(); G.ceil.visible = p.y < H + .2; G.right.visible = MX(p.x) < XMAX + .2; G.front.visible = p.z < Z1 + .2;
    if (envDirty) { envDirty = false; captureEnv(); }
    renderHQ();
    const src = renderer.domElement, h = Math.round(width * src.height / src.width);
    const c2 = document.createElement('canvas'); c2.width = width; c2.height = h;
    c2.getContext('2d').drawImage(src, 0, 0, width, h);
    const blob = await new Promise((res) => c2.toBlob(res, 'image/jpeg', 0.9));
    kick(6);
    return blob;
  }

  window.T1 = { schemaVersion: SCHEMA, plan: PLAN_ID, plans: Object.fromEntries(Object.entries(PLANS).map(([k, d]) => [k, d.name + ' · ' + d.size])),
                cars: Object.fromEntries(Object.entries(CARS).map(([k, d]) => [k, d.name])),
                walls: Object.fromEntries(Object.entries(RW).map(([k, d]) => [k, d.name])),
                getBuild, applyBuild, capture, captureCurrent, goView,
                spec: typeof garageSpec === 'function' ? garageSpec : null };

  // a build parked before a plan-change reload
  let pending = null; try { pending = JSON.parse(sessionStorage.getItem('t1PendingBuild') || 'null'); sessionStorage.removeItem('t1PendingBuild'); } catch (e) {}
  if (pending && pending.plan === PLAN_ID) setTimeout(() => applyBuild(pending), 0);
  window.dispatchEvent(new Event('t1:ready'));
}
