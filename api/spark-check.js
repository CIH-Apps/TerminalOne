// GET /api/spark-check — PREVIEW ONLY (404 in production; previews sit behind Vercel login).
//   ?            → what the Spark key can see: ratings, custom fields, registration sources, note author (names + ids, no secrets)
//   ?test=<email containing +t1test>&tier=known|warm|hot&optin=1&rating=<id to pre-set>
//                → create/update that TEST contact exactly like a real sign-up / tier change, and report what happened
import { sparkEnabled, lookup, upsertContact, addNote } from './_lib/spark.js';

export default async function handler(req, res) {
  if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
  if (!sparkEnabled()) return res.status(200).json({ ok: false, error: 'SPARK_API_KEY is not set for this environment' });
  try {
    const m = await lookup(true);
    const q = req.query || {};
    if (!q.test) {
      const missing = [
        !m.rating.warm && 'contact rating "Warm"', !m.rating.hot && 'contact rating "Hot"', !m.source && 'registration source "Garage Builder"',
        ...['score', 'tier', 'consent', 'builds', 'active', 'unit', 'link'].filter((k) => !m.field[k]).map((k) => `custom field for ${k}`),
        !m.noteAuthor && 'a team member to author notes',
      ].filter(Boolean);
      return res.status(200).json({ ok: missing.length === 0, missing, mapping: m });
    }
    const email = String(q.test);
    if (!/\+t1test[^@]*@/i.test(email)) return res.status(400).json({ error: 'test email must contain +t1test, e.g. scott.hannaman+t1test1@rsir.com' });
    const tier = ['known', 'warm', 'hot'].includes(q.tier) ? q.tier : 'known';
    const profile = { email, first_name: 'Test', last_name: 'Garage Builder', marketing_opt_in: q.optin === '1', opt_in_at: q.optin === '1' ? new Date().toISOString() : null,
      lead_tier: tier, lead_score: { known: 12, warm: 38, hot: 72 }[tier], last_active_at: new Date().toISOString(),
      score_detail: { builds: tier === 'known' ? 0 : 2, top_plan: 'b1' } };
    const r = await upsertContact(profile, { link: 'https://customizer.terminaloneseattle.com' });
    const noted = await addNote(r.id, `TEST from /api/spark-check: tier ${tier}${q.optin === '1' ? ', opted in' : ', no consent'}. Safe to delete.`);
    return res.status(200).json({ ok: true, result: r, noted, sent: { tier, optin: q.optin === '1' } });
  } catch (e) {
    return res.status(200).json({ ok: false, error: String(e.message || e) });
  }
}
