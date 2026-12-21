// Spark.re (new-development CRM) — REST v2, https://api.spark.re/v2, header  Authorization: Token token="<key>"
// Writes need a PROJECT-level key (Terminal One project). Endpoints used (from Spark's API reference):
//   GET  /contact-ratings · /custom-fields · /registration-sources · /team-members     (lookups, cached per instance)
//   GET  /contacts?email_eq=…   POST /contacts   PUT /contacts/:id                         (contact upsert)
//   POST /notes  { contact_id, team_member_id, text }                                     (activity log)
// Body fields on a contact: rating_id, registration_source_id, opted_in_at, custom_field_values:[{custom_field_id,value}]
//
// Everything is matched BY NAME in Spark, so Heather can create/rename things in Spark without a code change:
//   ratings              "Warm", "Hot"                       (override: SPARK_RATING_WARM / SPARK_RATING_HOT = name or id)
//   registration source  "Garage Builder" or "Customizer"    (override: SPARK_SOURCE)
//   custom fields        names containing the words below   (see FIELDS)
//   note author          SPARK_NOTE_AUTHOR (team member email or id); default: first team member
const BASE = process.env.SPARK_API_BASE || 'https://api.spark.re/v2';
const KEY = process.env.SPARK_API_KEY;
export const sparkEnabled = () => !!KEY;

export async function call(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Token token="${KEY}"`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  if (!r.ok) throw new Error(`Spark ${method} ${path} → ${r.status}: ${text.slice(0, 300)}`);
  return json;
}
const list = (j) => (Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : Array.isArray(j?.results) ? j.results : []);
const label = (x) => String(x?.name ?? x?.value ?? x?.title ?? x?.label ?? '').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
async function all(path) {   // first few pages are plenty for settings lists
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const rows = list(await call('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`));
    out.push(...rows); if (rows.length < 100) break;
  }
  return out;
}

// custom fields we fill, matched by the words in the field's name in Spark
const FIELDS = {
  score:   ['lead score'],
  tier:    ['tier'],
  consent: ['marketing consent', 'consent'],
  builds:  ['builds saved', 'builds'],
  active:  ['last active'],
  unit:    ['unit interest', 'unit'],
  link:    ['view build', 'build link'],
};

let META = null, META_AT = 0;
export async function lookup(force = false) {
  if (META && !force && Date.now() - META_AT < 10 * 60e3) return META;
  let teamErr = null;
  const [ratings, fields, sources, team] = await Promise.all([
    all('/contact-ratings'), all('/custom-fields'), all('/registration-sources'), all('/team-members').catch((e) => { teamErr = String(e.message || e); return []; }),
  ]);
  const byName = (rows, want) => {
    if (want == null) return null;
    if (/^\d+$/.test(String(want))) return rows.find((r) => String(r.id) === String(want)) || null;
    return rows.find((r) => norm(label(r)) === norm(want)) || null;
  };
  const gbFields = fields.filter((f) => /garage builder/i.test(label(f)));
  const pool = gbFields.length ? gbFields : fields;
  const field = {};
  for (const [k, words] of Object.entries(FIELDS)) {
    const find = (rows) => words.map((w) => rows.find((x) => norm(label(x)).includes(norm(w)))).find(Boolean);
    const f = find(pool) || find(fields.filter((x) => !/^email status/i.test(label(x))));
    if (f) field[k] = { id: f.id, name: label(f), input_type: f.input_type || f.type || null, options: f.options || f.values || null };
  }
  const author = process.env.SPARK_NOTE_AUTHOR;
  const tm = author ? team.find((t) => String(t.id) === author || norm(t.email) === norm(author)) : team[0];
  META = {
    rating: { warm: byName(ratings, process.env.SPARK_RATING_WARM || 'Warm'), hot: byName(ratings, process.env.SPARK_RATING_HOT || 'Hot') },
    ratings: ratings.map((r) => ({ id: r.id, name: label(r) })),
    source: [process.env.SPARK_SOURCE, 'Garage Builder', 'Customizer', 'Garage Customizer'].filter(Boolean).map((n) => byName(sources, n)).find(Boolean) || null,
    field,
    noteAuthor: tm ? { id: tm.id, name: [tm.first_name, tm.last_name].filter(Boolean).join(' ') || tm.email || String(tm.id) } : null,
    counts: { ratings: ratings.length, custom_fields: fields.length, registration_sources: sources.length, team_members: team.length },
    all_custom_fields: fields.map((f) => ({ id: f.id, name: label(f), category: f.category || null })),
    all_sources: sources.map((r) => ({ id: r.id, name: label(r), category: r.category || null })),
    team_error: teamErr,
  };
  META_AT = Date.now();
  return META;
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const PLAN_NAMES = { a1: 'Type A·1', a2: 'Type A·2', b1: 'Type B·1', b2: 'Type B·2', c: 'Type C' };

// value for a dropdown: the option whose label matches, else the text
function optionValue(f, text) {
  const opts = Array.isArray(f?.options) ? f.options : null;
  if (!opts || text == null) return text;
  const o = opts.find((x) => norm(typeof x === 'object' ? label(x) : x) === norm(text));
  return o == null ? text : typeof o === 'object' ? (o.value ?? label(o)) : o;
}

function customValues(m, p, extra) {
  const d = p.score_detail || {}, v = [];
  // Spark wants dropdown / multi-select values as an array of option labels
  const put = (k, val) => { const f = m.field[k]; if (!f || val == null || val === '') return;
    v.push({ custom_field_id: f.id, value: /dropdown|select|checkbox|multi/i.test(f.input_type || '') && !Array.isArray(val) ? [String(val)] : val }); };
  put('score', p.lead_score ?? null);
  put('tier', p.lead_tier ? optionValue(m.field.tier, cap(p.lead_tier)) : null);
  const yn = /bool|check|toggle|yes.?no/i.test(m.field.consent?.input_type || '');
  put('consent', yn ? !!p.marketing_opt_in : optionValue(m.field.consent, p.marketing_opt_in ? 'Yes' : 'No'));
  put('builds', d.builds ?? extra?.builds ?? null);
  put('active', (p.last_active_at || d.last_active_at || '').slice(0, 10) || null);
  put('unit', d.top_plan ? optionValue(m.field.unit, PLAN_NAMES[d.top_plan] || d.top_plan) : null);
  put('link', extra?.link || null);
  return v;
}

const RANK = { warm: 1, hot: 2 };
// Spark gives every new contact a default rating ("New"); we may replace those. Anything else Sales set is left alone.
const REPLACEABLE = (process.env.SPARK_REPLACEABLE_RATINGS || 'New').split(',').map(norm);
// Spark rating to set, or undefined to leave it alone. Only ever RAISES a rating we own (none → Warm → Hot);
// a rating Sales picked that isn't ours (e.g. "Reserved", "Purchaser", "Cold") is never touched, and we never lower Hot→Warm.
function ratingFor(m, tier, currentRatingId) {
  const want = RANK[tier] ? m.rating[tier] : null;
  if (!want) return undefined;
  if (currentRatingId == null || currentRatingId === '') return want.id;
  const cur = m.ratings.find((r) => String(r.id) === String(currentRatingId));
  if (cur && REPLACEABLE.includes(norm(cur.name))) return want.id;
  const ours = Object.entries(m.rating).find(([, r]) => r && String(r.id) === String(currentRatingId));
  if (!ours) return undefined;                                   // Sales' own rating: leave it
  return RANK[tier] > RANK[ours[0]] ? want.id : undefined;      // raise only
}

async function findByEmail(email) {
  const j = await call('GET', `/contacts?email_eq=${encodeURIComponent(email)}&per_page=1`);
  return list(j)[0] || null;
}
// a contact's rating lives in c.ratings[] (one per project); take Terminal One's
function ratingIdOf(c, m) {
  const pid = m?.rating?.warm?.project_id ?? m?.rating?.hot?.project_id;
  const r = (c?.ratings || []).find((x) => pid == null || String(x.project_id) === String(pid)) || (c?.ratings || [])[0];
  return r?.id ?? c?.rating_id ?? c?.rating?.id ?? null;
}

// Create or update the contact. Returns { id, created, rating_set }.
export async function upsertContact(profile, extra = {}) {
  const m = await lookup();
  let existing = null;
  if (profile.spark_contact_id) existing = await call('GET', `/contacts/${profile.spark_contact_id}`).catch(() => null);
  if (!existing) existing = await findByEmail(profile.email);
  const body = {
    email: profile.email,
    ...(profile.first_name ? { first_name: profile.first_name } : {}),
    ...(profile.last_name ? { last_name: profile.last_name } : {}),
    ...(profile.phone ? { phone: profile.phone } : {}),
    custom_field_values: customValues(m, profile, extra),
  };
  if (profile.marketing_opt_in) body.opted_in_at = profile.opt_in_at || profile.created_at || new Date().toISOString();
  if (existing?.id && !existing.ratings) existing = (await call('GET', `/contacts/${existing.id}`).catch(() => null)) || existing;   // list rows may omit ratings
  const rating = ratingFor(m, profile.lead_tier, ratingIdOf(existing, m));
  if (rating !== undefined) body.rating_id = rating;
  if (existing?.id) {
    // keep the contact's own registration source and never clear an opt-in another source recorded
    await call('PUT', `/contacts/${existing.id}`, body);
    return { id: String(existing.id), created: false, rating_set: rating !== undefined };
  }
  if (m.source) body.registration_source_id = m.source.id;
  if (rating === undefined && m.rating[profile.lead_tier]) body.rating_id = m.rating[profile.lead_tier].id;
  const c = await call('POST', '/contacts', body);
  return { id: String(c?.id ?? c?.data?.id ?? ''), created: true, rating_set: rating !== undefined };
}

// Activity on the contact, as a Spark note (Spark requires a team member as the note's author).
export async function addNote(contactId, text) {
  if (!contactId) return false;
  const m = await lookup();
  if (!m.noteAuthor) return false;
  await call('POST', '/notes', { contact_id: Number(contactId) || contactId, team_member_id: m.noteAuthor.id, text });
  return true;
}
