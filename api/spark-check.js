// GET /api/spark-check — PREVIEW ONLY (404 in production; previews sit behind Vercel login).
//   ?            → what the Spark key can see: ratings, custom fields, registration sources, note author (names + ids, no secrets)
//   ?test=<email containing +t1test>&tier=known|warm|hot&optin=1&rating=<id to pre-set>
//                → create/update that TEST contact exactly like a real sign-up / tier change, and report what happened
import { sparkEnabled, lookup, upsertContact, addNote, call } from './_lib/spark.js';

export default async function handler(req, res) {
  if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
  if (!sparkEnabled()) return res.status(200).json({ ok: false, error: 'SPARK_API_KEY is not set for this environment' });
  try {
    const m = await lookup(true);
    const q = req.query || {};
    if (!q.test && !q.probe) {
      const missing = [
        !m.rating.warm && 'contact rating "Warm"', !m.rating.hot && 'contact rating "Hot"', !m.source && 'registration source "Garage Builder"',
        ...['score', 'tier', 'consent', 'builds', 'active', 'unit', 'link'].filter((k) => !m.field[k]).map((k) => `custom field for ${k}`),
        !m.noteAuthor && 'a team member to author notes',
      ].filter(Boolean);
      return res.status(200).json({ ok: missing.length === 0, missing, mapping: m });
    }
    if (q.probe) {   // diagnose custom-field formats on a +t1test contact, one field at a time
      const email = String(q.probe);
      if (!/\+t1test[^@]*@/i.test(email)) return res.status(400).json({ error: 'probe email must contain +t1test' });
      const found = await call('GET', `/contacts?email_eq=${encodeURIComponent(email)}&per_page=1`);
      let c = (Array.isArray(found) ? found : found?.data || [])[0];
      if (!c) c = await call('POST', '/contacts', { email, first_name: 'Test', last_name: 'Garage Builder', ...(m.source ? { registration_source_id: m.source.id } : {}) });
      const samples = { score: 38, tier: 'Warm', consent: 'Yes', builds: 2, active: new Date().toISOString().slice(0, 10), unit: 'Type B·1', link: 'https://customizer.terminaloneseattle.com' };
      const tries = {};
      for (const [k, f] of Object.entries(m.field)) {
        tries[k] = {};
        for (const [label, v] of [['native', samples[k]], ['string', String(samples[k])], ['array', [String(samples[k])]]]) {
          try { await call('PUT', `/contacts/${c.id}`, { custom_field_values: [{ custom_field_id: f.id, value: v }] }); tries[k][label] = 'ok'; break; }
          catch (e) { tries[k][label] = String(e.message || e).slice(0, 160); }
        }
      }
      const after = await call('GET', `/contacts/${c.id}`);
      return res.status(200).json({ ok: true, contact_id: c.id, tries, contact_after: after });
    }
    const email = String(q.test);
    if (!/\+t1test[^@]*@/i.test(email)) return res.status(400).json({ error: 'test email must contain +t1test, e.g. scott.hannaman+t1test1@rsir.com' });
    const tier = ['known', 'warm', 'hot'].includes(q.tier) ? q.tier : 'known';
    const profile = { email, first_name: 'Test', last_name: 'Garage Builder', marketing_opt_in: q.optin === '1', opt_in_at: q.optin === '1' ? new Date().toISOString() : null,
      lead_tier: tier, lead_score: { known: 12, warm: 38, hot: 72 }[tier], last_active_at: new Date().toISOString(),
      score_detail: { builds: tier === 'known' ? 0 : 2, top_plan: 'b1' } };
    if (q.rating) {   // simulate Sales having rated this contact already (e.g. Cold), to prove we leave it alone
      const ex = await call('GET', `/contacts?email_eq=${encodeURIComponent(email)}&per_page=1`);
      const c0 = (Array.isArray(ex) ? ex : ex?.data || [])[0];
      if (c0) await call('PUT', `/contacts/${c0.id}`, { rating_id: Number(q.rating) || q.rating });
    }
    const r = await upsertContact(profile, { link: 'https://customizer.terminaloneseattle.com' });
    const after = r.id ? await call('GET', `/contacts/${r.id}`) : null;
    const rt = (after?.ratings || []).map((x) => x.value).join(', ');
    const cf = Object.fromEntries((after?.custom_field_values || []).map((x) => [Object.entries(m.field).find(([, f]) => f.id === x.custom_field_id)?.[0] || x.custom_field_id, x.value]));
    const noted = await addNote(r.id, `TEST from /api/spark-check: tier ${tier}${q.optin === '1' ? ', opted in' : ', no consent'}. Safe to delete.`);
    return res.status(200).json({ ok: true, result: r, noted, sent: { tier, optin: q.optin === '1' }, spark_now: { rating: rt, opted_in_at: after?.projects?.[0]?.opted_in_at ?? after?.opted_in_at ?? null, sources: (after?.registration_sources || []).map((x) => x.name), custom: cf } });
  } catch (e) {
    return res.status(200).json({ ok: false, error: String(e.message || e) });
  }
}
