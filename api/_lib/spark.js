// Spark.re (new-development CRM). Confirmed from Spark's public API docs:
//   REST v2 at https://api.spark.re/v2 · header  Authorization: Token token="<key>"
//   POST /v2/contacts and PUT /v2/contacts/:id   (writes need a PROJECT-level key)
// NOT publicly documented — confirm with support@spark.re, then switch on with env vars:
//   contact field names beyond email, interactions/notes, custom fields.
const BASE = process.env.SPARK_API_BASE || 'https://api.spark.re/v2';
const KEY = process.env.SPARK_API_KEY;
export const sparkEnabled = () => !!KEY;

async function call(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Token token="${KEY}"`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  if (!r.ok) throw new Error(`Spark ${method} ${path} → ${r.status}: ${text.slice(0, 300)}`);
  return json;
}

// Contact fields. email is confirmed; the rest follow Spark's naming but must be confirmed.
function contactBody(p) {
  const b = { email: p.email };
  if (p.first_name) b.first_name = p.first_name;
  if (p.last_name) b.last_name = p.last_name;
  if (p.phone) b.phone = p.phone;
  if (process.env.SPARK_SOURCE_FIELD) b[process.env.SPARK_SOURCE_FIELD] = 'Garage Builder';   // e.g. a source / registration field
  if (process.env.SPARK_OPTIN_FIELD) b[process.env.SPARK_OPTIN_FIELD] = !!p.marketing_opt_in;
  if (process.env.SPARK_TIER_FIELD && p.lead_tier) b[process.env.SPARK_TIER_FIELD] = p.lead_tier[0].toUpperCase() + p.lead_tier.slice(1);
  if (process.env.SPARK_SCORE_FIELD && p.lead_score != null) b[process.env.SPARK_SCORE_FIELD] = p.lead_score;
  return b;
}

export async function upsertContact(profile) {
  if (profile.spark_contact_id) { await call('PUT', `/contacts/${profile.spark_contact_id}`, contactBody(profile)); return profile.spark_contact_id; }
  try {
    const c = await call('POST', '/contacts', contactBody(profile));
    return String(c?.id ?? c?.data?.id ?? '');
  } catch (e) {
    // already in Spark → find by email (filter syntax follows Spark's documented `_eq` style filters)
    const found = await call('GET', `/contacts?email_eq=${encodeURIComponent(profile.email)}&per_page=1`).catch(() => null);
    const c = Array.isArray(found) ? found[0] : found?.data?.[0];
    if (c?.id) { await call('PUT', `/contacts/${c.id}`, contactBody(profile)); return String(c.id); }
    throw e;
  }
}

// Optional: log activity on the contact. Set SPARK_INTERACTION_PATH (e.g. "/interactions") and
// SPARK_INTERACTION_TYPE_ID once Spark support confirms the endpoint and body.
export async function logInteraction(contactId, description) {
  const path = process.env.SPARK_INTERACTION_PATH;
  if (!path || !contactId) return false;
  await call('POST', path, { contact_id: Number(contactId) || contactId, interaction_type_id: process.env.SPARK_INTERACTION_TYPE_ID || undefined, description });
  return true;
}

// Optional: a follow-up task for the sales team. Set SPARK_TASK_PATH (e.g. "/tasks") once Spark support
// confirms the endpoint; otherwise the note is logged as an interaction (if enabled) and the email alert still goes out.
export async function createTask(contactId, title, description) {
  const path = process.env.SPARK_TASK_PATH;
  if (!path || !contactId) return false;
  const due = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  await call('POST', path, { contact_id: Number(contactId) || contactId, name: title, description, due_date: due });
  return true;
}
