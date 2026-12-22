// Terminal One Garage Builder — save layer

// UUID v4. crypto.randomUUID only exists on https pages in newer browsers; fall back to getRandomValues.
function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// Sign-in (email + code), Save build, My builds, PDF, and activity tracking.
// Loaded by index.html after the 3D tool:  <script type="module" src="./t1-save.js"></script>
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const T1 = await new Promise((res) => (window.T1 ? res(window.T1) : addEventListener('t1:ready', () => res(window.T1), { once: true })));
const cfg = await fetch('/api/config').then((r) => r.json()).catch(() => null);
if (!cfg?.supabaseUrl) { console.warn('[t1] /api/config missing — save layer disabled'); throw new Error('no config'); }
const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: false, storageKey: 't1-auth' } });

// ───────── ids & context ─────────
const rnd = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };
let anonId = ls.get('t1-anon'); if (!anonId) { anonId = 'anon-' + rnd(); ls.set('t1-anon', anonId); }
const sessionId = rnd();
const qs = new URLSearchParams(location.search);
const utm = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'].filter((k) => qs.get(k)).map((k) => [k, qs.get(k)]));
let user = (await sb.auth.getSession()).data.session?.user || null;
let currentBuild = JSON.parse(ss.get('t1-current') || 'null');   // {id, name}
const setCurrent = (b) => { currentBuild = b; ss.set('t1-current', JSON.stringify(b)); };

// ───────── event logging (batched) ─────────
const queue = [];
function track(type, payload = {}, buildId = null) {
  queue.push({ type, payload, build_id: buildId, session_id: sessionId, ...(user ? { user_id: user.id } : { anon_id: anonId }) });
  if (queue.length >= 20) flush();
}
async function flush() {
  if (!queue.length) return;
  const rows = queue.splice(0, queue.length);
  const { error } = await sb.from('events').insert(rows);
  if (error) console.warn('[t1] event log failed', error.message);
}
setInterval(flush, 4000);
addEventListener('pagehide', flush);
addEventListener('visibilitychange', () => document.hidden && flush());

// option changes: diff the build after the person touches a control
const flat = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o || {})) { const key = p ? `${p}.${k}` : k;
  if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out); else if (Array.isArray(v)) v.forEach((x, i) => (out[`${key}.${i}`] = x)); else out[key] = v; } return out; };
let last = flat(T1.getBuild()), diffT = null;
// not choices: display names (labels.*), the v1 one-lift summary (lift.*, duplicates lifts.*), and sliders
const IGNORE = /^(schemaVersion|labels\.|lift\.|cars\.spots|lifts\.\d+\.raise)/;
function diffSoon() { clearTimeout(diffT); diffT = setTimeout(() => {
  const now = flat(T1.getBuild()); let n = 0;
  for (const k of new Set([...Object.keys(last), ...Object.keys(now)])) {
    if (last[k] !== now[k] && !IGNORE.test(k) && n++ < 20) track('option_change', { path: k, from: last[k] ?? null, to: now[k] ?? null });
  }
  last = now; }, 800); }
// any control in the tool (cars, finishes, lifts, artwork tray…), but not our own dialogs or the welcome/plan screens
['click', 'input', 'change'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.target.closest && !e.target.closest('.t1m,#t1acct,#gate,#tour,#planStart,#planCta')) diffSoon(); }, true));
document.getElementById('views')?.addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.v; if (v) track('view_change', { view: v }); });

const prevPlan = ss.get('t1-last-plan'); ss.set('t1-last-plan', T1.plan);
if (prevPlan && prevPlan !== T1.plan) track('plan_change', { from: prevPlan, to: T1.plan });
track('session_start', { plan: T1.plan, referrer: document.referrer || null, utm, embedded: window.top !== window.self });
if (user) sb.rpc('log_visit');

// ───────── UI ─────────
const css = `
/* desktop: a compact row in the bottom-left dock, right of VIEWS / PLAN (clear of the floating "Add mezzanine" label) */
#t1acct{position:fixed;left:226px;bottom:18px;top:auto;display:flex;flex-wrap:nowrap;gap:6px;z-index:10;max-width:calc(100vw - 240px)}
#t1acct .card{position:static!important}
#t1acct button{padding:8px 12px;color:var(--text);font:600 11.5px 'Space Grotesk',system-ui,sans-serif;letter-spacing:.03em;cursor:pointer;border-radius:10px;white-space:nowrap}
html.t-open #t1acct,html.at-open #t1acct,html.g-open #t1acct,html.ps-open #t1acct{visibility:hidden}
#t1acct .gold{background:var(--acc);border-color:var(--acc);color:#fff}
.t1m{position:fixed;inset:0;z-index:70;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);padding:16px}
.t1m.open{display:flex}
.t1c{position:relative!important;inset:auto!important;width:420px;max-width:100%;max-height:86vh;overflow:auto;padding:22px}
.t1c h2{margin:0 0 6px;font:600 20px 'Space Grotesk',sans-serif}.t1c p{margin:0 0 14px;color:var(--mute);font-size:13px;line-height:1.5}
.t1c label{display:block;font:500 11px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin:10px 0 4px}
.t1c input[type=text],.t1c input[type=email],.t1c input[type=tel]{width:100%;box-sizing:border-box;padding:12px;border-radius:9px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--text);font:400 15px 'Space Grotesk',sans-serif}
.t1c .row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.t1c label.chk{display:flex;gap:9px;align-items:flex-start;margin:12px 0;font:400 12px/1.45 'Space Grotesk',system-ui,sans-serif;letter-spacing:normal;text-transform:none;color:var(--text)}
.t1c .go{width:100%;margin-top:12px;padding:13px;border:0;border-radius:10px;background:var(--acc);color:#fff;font:600 14px 'Space Grotesk',sans-serif;cursor:pointer}
.t1c .ghost{width:100%;margin-top:6px;padding:10px;border:0;background:transparent;color:var(--mute);font:500 13px 'Space Grotesk',sans-serif;cursor:pointer}
.t1c .x{position:absolute;top:10px;right:12px;background:transparent;border:0;color:var(--text);font-size:24px;cursor:pointer}
.t1c .err{color:#ff8a7a;font-size:12px;min-height:16px;margin-top:8px}
.t1c .fine{font-size:10.5px;color:var(--mute);line-height:1.45;margin-top:12px}
.t1b{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}
.t1b img{width:96px;height:62px;object-fit:cover;border-radius:6px;background:#111;flex:none}
.t1b .meta{flex:1;min-width:0}.t1b b{display:block;font:600 14px 'Space Grotesk',sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t1b small{color:var(--mute);font:400 11px 'JetBrains Mono',monospace}
.t1b .acts{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.t1b .acts button{padding:7px 9px;border-radius:8px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--text);font:500 12px 'Space Grotesk',sans-serif;cursor:pointer}
#t1render{border-color:var(--acc)!important}
.t1lbc{width:min(1100px,94vw)!important}
#t1lbBody img{display:block;width:100%;max-height:68vh;object-fit:contain;border-radius:10px;background:#111}
.t1wait{display:flex;flex-direction:column;align-items:center;gap:14px;padding:40px 10px;color:var(--mute);font-size:13px;text-align:center}
.t1wait img{max-height:46vh;object-fit:contain;opacity:.55;filter:blur(1px)}
.t1spin{width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.15);border-top-color:var(--acc);animation:t1s 1s linear infinite}
@keyframes t1s{to{transform:rotate(360deg)}}
.t1lbA{display:flex;gap:8px;align-items:center}.t1lbA .go,.t1lbA .ghost{width:auto;flex:1}
#t1toast{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:80;padding:11px 16px;display:none;font-size:13px}
#t1disc{display:block;margin-top:6px;font:400 9.5px/1.35 'Space Grotesk',sans-serif;color:var(--mute);max-width:260px}
/* phones: a small column on the right, under the parking (2 / 4 cars) bar — the left side belongs to "+ Add mezzanine" */
@media (max-width:760px){#t1acct{bottom:auto;left:auto;top:calc(62px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));flex-direction:column;align-items:flex-end;gap:5px;max-width:none}
  #t1acct button{padding:6px 10px;font-size:11px}#t1disc{display:none}
  html.pnl-open #t1acct{visibility:hidden}}
`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="t1acct"><button class="card gold" id="t1save">Save build</button><button class="card" id="t1pdf" hidden>PDF</button><button class="card" id="t1mine">My builds</button><button class="card" id="t1render" title="Turn this exact view into a photoreal image">Render photo</button></div>
<div class="t1m" id="t1auth" role="dialog" aria-modal="true" aria-labelledby="t1authH"><div class="card t1c">
  <button class="x" data-close aria-label="Close">×</button>
  <div id="t1s1">
    <h2 id="t1authH">Save your garage</h2>
    <p>We'll email you a 6-digit code. No password needed. Your builds stay in your account.</p>
    <div class="row2"><div><label for="t1fn">First name</label><input id="t1fn" type="text" autocomplete="given-name"></div>
    <div><label for="t1ln">Last name</label><input id="t1ln" type="text" autocomplete="family-name"></div></div>
    <label for="t1em">Email</label><input id="t1em" type="email" autocomplete="email" required>
    <label for="t1ph">Phone (optional)</label><input id="t1ph" type="tel" autocomplete="tel">
    <label class="chk"><input id="t1opt" type="checkbox"> Send me Terminal One updates and availability. Unsubscribe anytime.</label>
    <button class="go" id="t1send">Email me a code</button>
    <div class="err" id="t1e1"></div>
  </div>
  <div id="t1s2" style="display:none">
    <h2>Check your email</h2>
    <p>Enter the code we sent to <b id="t1em2"></b>.</p>
    <label for="t1code">Code</label><input id="t1code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10">
    <button class="go" id="t1verify">Sign in</button>
    <button class="ghost" id="t1back">Use a different email</button>
    <div class="err" id="t1e2"></div>
  </div>
  <div class="fine">Saving a build does not reserve a unit or create a purchase agreement. Exclusively represented by Realogics Sotheby's International Realty.</div>
</div></div>
<div class="t1m" id="t1savedlg" role="dialog" aria-modal="true" aria-labelledby="t1saveH"><div class="card t1c">
  <button class="x" data-close aria-label="Close">×</button>
  <h2 id="t1saveH">Name this build</h2>
  <label for="t1name">Build name</label><input id="t1name" type="text" maxlength="80">
  <button class="go" id="t1dosave">Save</button>
  <button class="ghost" id="t1saveas" style="display:none">Save as a new build</button>
  <div class="err" id="t1e3"></div>
</div></div>
<div class="t1m" id="t1list" role="dialog" aria-modal="true" aria-labelledby="t1listH"><div class="card t1c" style="width:560px">
  <button class="x" data-close aria-label="Close">×</button>
  <h2 id="t1listH">My builds</h2>
  <p id="t1who"></p>
  <div id="t1rows"></div>
  <button class="ghost" id="t1out">Sign out</button>
</div></div>
<div class="t1m" id="t1lb" role="dialog" aria-modal="true" aria-labelledby="t1lbH"><div class="card t1c t1lbc">
  <button class="x" data-close aria-label="Close">×</button>
  <h2 id="t1lbH">Photoreal render</h2>
  <div id="t1lbBody"></div>
  <div class="t1lbA" id="t1lbA" style="display:none"><button class="go" id="t1lbDl">Download photo</button><button class="ghost" data-close>Back to my garage</button></div>
  <div class="fine">Artist's concept created with AI from your 3D view. Finishes, furnishings, vehicles and artwork are illustrative.</div>
</div></div>
<div id="t1toast" class="card" role="status"></div>`);
document.getElementById('brand')?.insertAdjacentHTML('beforeend', `<span id="t1disc">Renderings are artist's concepts. Owner build-outs subject to association rules and approvals.</span>`);

// keep the account buttons just under the logo card, whatever its height
// desktop: sit just right of the PLAN dock (or VIEWS); phones: just under the logo card
const placeAcct = () => { const a = document.getElementById('t1acct'); if (!a) return;
  const vis = (el) => el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden';
  if (innerWidth > 760) {
    const dock = [document.getElementById('planBtn'), document.getElementById('viewsDock')].find(vis);
    a.style.top = ''; a.style.left = dock ? Math.round(dock.getBoundingClientRect().right + 8) + 'px' : '';
  } else {
    const k = document.getElementById('park'); a.style.left = '';
    a.style.top = vis(k) ? Math.round(k.getBoundingClientRect().bottom + 6) + 'px' : '';
  } };
placeAcct(); addEventListener('resize', placeAcct); [500, 1500, 4000].forEach((t) => setTimeout(placeAcct, t));

const $ = (id) => document.getElementById(id);
const open = (id) => $(id).classList.add('open');
const close = (id) => $(id).classList.remove('open');
document.querySelectorAll('.t1m').forEach((m) => { m.addEventListener('click', (e) => { if (e.target === m || e.target.hasAttribute('data-close')) m.classList.remove('open'); }); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.t1m.open').forEach((m) => m.classList.remove('open')); });
let toastT; function toast(msg, ms = 3500) { const t = $('t1toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = 'none'), ms); }
// remember what the saved build looked like, so PDF can skip re-saving when nothing changed
const snap = () => ss.set('t1-current-snap', JSON.stringify(flat(T1.getBuild())));
const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = label; };

// ───────── sign-in ─────────
let pendingAction = null;
function needSignIn(action, why) { pendingAction = action;
  $('t1authH').textContent = why === 'plan' ? 'Get your garage plan' : why === 'account' ? 'Create your account' : 'Save your garage';
  $('t1s1').style.display = ''; $('t1s2').style.display = 'none'; open('t1auth'); setTimeout(() => $('t1fn').focus(), 50); }
$('t1send').onclick = async () => {
  const email = $('t1em').value.trim(); $('t1e1').textContent = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('t1e1').textContent = 'Enter a valid email.'; return; }
  busy($('t1send'), true, 'Sending…');
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: {
    first_name: $('t1fn').value.trim(), last_name: $('t1ln').value.trim(), phone: $('t1ph').value.trim(),
    marketing_opt_in: $('t1opt').checked, utm } } });
  busy($('t1send'), false, 'Email me a code');
  if (error) { $('t1e1').textContent = error.message; return; }
  $('t1em2').textContent = email; $('t1s1').style.display = 'none'; $('t1s2').style.display = ''; $('t1code').focus();
};
$('t1back').onclick = () => { $('t1s1').style.display = ''; $('t1s2').style.display = 'none'; };
$('t1verify').onclick = async () => {
  const token = $('t1code').value.replace(/\D/g, ''); $('t1e2').textContent = '';
  if (token.length < 6) { $('t1e2').textContent = 'Enter the code from the email.'; return; }
  busy($('t1verify'), true, 'Checking…');
  const { data, error } = await sb.auth.verifyOtp({ email: $('t1em2').textContent, token, type: 'email' });
  busy($('t1verify'), false, 'Sign in');
  if (error) { $('t1e2').textContent = 'That code didn\'t work. Check it or request a new one.'; return; }
  user = data.user; close('t1auth');
  // returning users: fill in name / phone / opt-in if they gave them now
  const upd = {}; if ($('t1fn').value.trim()) upd.first_name = $('t1fn').value.trim(); if ($('t1ln').value.trim()) upd.last_name = $('t1ln').value.trim();
  if ($('t1ph').value.trim()) upd.phone = $('t1ph').value.trim(); if ($('t1opt').checked) upd.marketing_opt_in = true;
  if (Object.keys(upd).length) await sb.from('profiles').update(upd).eq('id', user.id);
  await sb.rpc('claim_anon_events', { p_anon: anonId });
  queue.forEach((r) => { delete r.anon_id; r.user_id = user.id; });
  track('signin'); await sb.rpc('log_visit');
  toast('Signed in.');
  const a = pendingAction; pendingAction = null; if (a) a();
};
sb.auth.onAuthStateChange((_e, session) => { user = session?.user || null; });

// ───────── save ─────────
const planName = () => (T1.plans[T1.plan] || T1.plan).split(' · ')[0];
function openSave(then) {
  if (!user) return needSignIn(() => openSave(then));
  $('t1name').value = currentBuild?.name || `${planName()} · ${new Date().toLocaleDateString()}`;
  $('t1saveas').style.display = currentBuild ? '' : 'none';
  $('t1dosave').textContent = currentBuild ? 'Update this build' : 'Save';
  $('t1dosave').onclick = () => doSave(false, then); $('t1saveas').onclick = () => doSave(true, then);
  open('t1savedlg'); setTimeout(() => $('t1name').select(), 50);
}
async function doSave(asNew, then) {
  const btn = $('t1dosave'); $('t1e3').textContent = ''; busy(btn, true, 'Saving…');
  try {
    const id = !asNew && currentBuild ? currentBuild.id : newId();
    const name = $('t1name').value.trim() || `${planName()} build`;
    const config = T1.getBuild();
    const shots = await T1.capture();
    const paths = [];
    for (const [view, blob] of Object.entries(shots)) {
      if (!blob) continue;
      const path = `${user.id}/${id}/${view}.jpg`;
      const { error } = await sb.storage.from('build-shots').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (error) throw error; paths.push(path);
    }
    const { error } = await sb.from('builds').upsert({ id, name, plan_id: config.plan, schema_version: config.schemaVersion, config, shots: paths });
    if (error) throw error;
    setCurrent({ id, name }); snap(); track('build_saved', { plan: config.plan }, id); flush();
    close('t1savedlg'); toast('Saved to My builds.');
    if (then) then(id);
  } catch (e) { $('t1e3').textContent = 'Could not save: ' + (e.message || e); }
  busy(btn, false, currentBuild ? 'Update this build' : 'Save');
}
$('t1save').onclick = () => openSave();

// ───────── PDF ─────────
async function downloadPdf(id, name) {
  toast('Preparing your spec book with photoreal images… about a minute.', 90000);
  const token = (await sb.auth.getSession()).data.session?.access_token;
  const r = await fetch(`/api/pdf?build=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) { toast('PDF failed. Please try again.'); return; }
  const blob = await r.blob(), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `Terminal One - ${(name || 'Garage').replace(/[^\w .-]/g, '')}.pdf`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('PDF downloaded.');
}
$('t1pdf').onclick = () => {
  if (!user) return needSignIn(() => $('t1pdf').onclick(), 'plan');
  if (currentBuild) {
    const now = flat(T1.getBuild()), unchanged = JSON.stringify(now) === ss.get('t1-current-snap');
    if (unchanged) return downloadPdf(currentBuild.id, currentBuild.name);
  }
  openSave((id) => downloadPdf(id, $('t1name').value.trim()));
};

// ───────── Render photo (Gemini) ─────────
const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
let lastRender = null, rendering = false;
async function renderPhoto() {
  if (!user) return needSignIn(renderPhoto);
  if (rendering) return open('t1lb');
  if (!T1.captureCurrent) { toast('Rendering needs the updated 3D tool.'); return; }
  rendering = true; lastRender = null; $('t1lbA').style.display = 'none';
  // show the window straight away; the full-quality capture below blocks the page for a moment
  $('t1lbBody').innerHTML = '';
  const w = document.createElement('div'); w.className = 't1wait';
  w.innerHTML = '<img alt="" hidden><div class="t1spin"></div><div class="t1msg">Capturing your view…</div>';
  $('t1lbBody').appendChild(w); open('t1lb');
  let preview = null;
  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
    const shot = await T1.captureCurrent(2048);
    preview = URL.createObjectURL(shot);
    const im = w.querySelector('img'); im.src = preview; im.hidden = false;
    w.querySelector('.t1msg').innerHTML = 'Developing your photo… this takes about 30–60 seconds.<br>You can keep exploring; we\'ll show it here when it\'s ready.';
    track('photo_render_start', { plan: T1.plan }, currentBuild?.id || null); flush();
    const token = (await sb.auth.getSession()).data.session?.access_token;
    const r = await fetch('/api/render', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ image: await toB64(shot), view: 'custom', build: currentBuild?.id || null }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error(j.error || 'The photo render did not finish. Please try again.');
    const img = new Image(); img.alt = 'Photoreal render of your garage';
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = j.url; });
    lastRender = j.url; $('t1lbBody').innerHTML = ''; $('t1lbBody').appendChild(img); $('t1lbA').style.display = '';
    open('t1lb');
  } catch (e) {
    $('t1lbBody').innerHTML = ''; const m = document.createElement('p'); m.textContent = e.message || String(e); $('t1lbBody').appendChild(m);
  } finally { rendering = false; if (preview) setTimeout(() => URL.revokeObjectURL(preview), 1000); }
}
$('t1render').onclick = renderPhoto;
$('t1lbDl').onclick = async () => {
  if (!lastRender) return;
  const b = await fetch(lastRender).then((r) => r.blob()), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = `Terminal One - ${(currentBuild?.name || 'Garage').replace(/[^\w .-]/g, '')} - photo.${b.type.includes('png') ? 'png' : 'jpg'}`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  track('photo_render_download', {}, currentBuild?.id || null);
};

// ───────── My builds ─────────
async function openList() {
  if (!user) return needSignIn(openList);
  $('t1who').textContent = `Signed in as ${user.email}`; $('t1rows').textContent = 'Loading…'; open('t1list');
  const { data: rows, error } = await sb.from('builds').select('id,name,plan_id,updated_at,shots').order('updated_at', { ascending: false });
  if (error) { $('t1rows').textContent = error.message; return; }
  if (!rows.length) { $('t1rows').textContent = 'No saved builds yet.'; return; }
  const thumbs = rows.map((b) => (b.shots || []).find((p) => p.endsWith('/entrance.jpg'))).filter(Boolean);
  const { data: signed } = thumbs.length ? await sb.storage.from('build-shots').createSignedUrls(thumbs, 3600) : { data: [] };
  const urlOf = Object.fromEntries((signed || []).map((s) => [s.path, s.signedUrl]));
  $('t1rows').innerHTML = '';
  rows.forEach((b) => {
    const el = document.createElement('div'); el.className = 't1b';
    const img = document.createElement('img'); img.alt = ''; const th = (b.shots || []).find((p) => p.endsWith('/entrance.jpg')); if (th && urlOf[th]) img.src = urlOf[th];
    const meta = document.createElement('div'); meta.className = 'meta';
    const nm = document.createElement('b'); nm.textContent = b.name;
    const sm = document.createElement('small'); sm.textContent = `${(T1.plans[b.plan_id] || b.plan_id).split(' · ')[0]} · ${new Date(b.updated_at).toLocaleDateString()}`;
    meta.append(nm, sm);
    const acts = document.createElement('div'); acts.className = 'acts';
    const btn = (label, fn) => { const x = document.createElement('button'); x.textContent = label; x.onclick = fn; acts.appendChild(x); return x; };
    btn('Open', async () => {
      const { data } = await sb.from('builds').select('config,name').eq('id', b.id).single();
      setCurrent({ id: b.id, name: data.name }); close('t1list'); track('build_opened', {}, b.id);
      const r = await T1.applyBuild(data.config); if (r === true) { last = flat(T1.getBuild()); snap(); }
    });
    btn('PDF', () => downloadPdf(b.id, b.name));
    const del = btn('Delete', async () => {
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Confirm delete'; return; }
      const { data: fl } = await sb.storage.from('build-shots').list(`${user.id}/${b.id}`);
      await sb.storage.from('build-shots').remove([...(b.shots || []), ...(fl || []).map((f) => `${user.id}/${b.id}/${f.name}`)]);
      await sb.from('builds').delete().eq('id', b.id);
      if (currentBuild?.id === b.id) setCurrent(null);
      el.remove();
    });
    el.append(img, meta, acts); $('t1rows').appendChild(el);
  });
}
$('t1mine').onclick = openList;
$('t1out').onclick = async () => { await flush(); await sb.auth.signOut(); user = null; setCurrent(null); close('t1list'); toast('Signed out.'); };

// ───────── the 3D tool's "Get my garage plan" button → sign in, save, luxury PDF ─────────
// Runs before the tool's own handler (window, capture phase) and stops it, so its old name/email form never opens.
addEventListener('click', (e) => {
  if (!e.target.closest?.('#planCta')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  track('plan_cta', { plan: T1.plan }); $('t1pdf').onclick();
}, true);
// the welcome tour's "Create account" card: prefill the email, then ask for name / consent and send the code
function account(email) {
  if (user) { toast(`You're signed in as ${user.email}.`); return; }
  needSignIn(null, 'account');
  if (email) $('t1em').value = email;
  track('account_cta', { source: 'tour' });
}
window.T1Save = { pdf: () => $('t1pdf').onclick(), save: () => openSave(), builds: () => openList(), render: () => renderPhoto(), account };
dispatchEvent(new Event('t1:save-ready'));
