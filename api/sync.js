// POST /api/sync — called by Supabase Database Webhooks (header x-webhook-secret).
//   profiles INSERT          → new lead: create the Spark contact.
//   campaign_triggers INSERT → hot lead: update Spark, optional ClickUp task, optional outbound
//                              webhook (Zapier / Make / email platform / ad audiences) for opted-in leads.
import { createClient } from '@supabase/supabase-js';
import { sparkEnabled, upsertContact, logInteraction } from './_lib/spark.js';
import { selections } from './_lib/labels.js';

const admin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.WEBHOOK_SECRET || req.headers['x-webhook-secret'] !== process.env.WEBHOOK_SECRET) return res.status(401).end();
  const { type, table, record } = req.body || {};
  if (type !== 'INSERT' || !record) return res.status(200).json({ skipped: true });
  const sb = admin(), log = [];

  try {
    if (table === 'profiles') {
      if (sparkEnabled()) {
        const id = await upsertContact(record);
        if (id) await sb.from('profiles').update({ spark_contact_id: id }).eq('id', record.id);
        await logInteraction(id, 'Created an account in the Terminal One Garage Builder.');
        log.push(`spark contact ${id}`);
      }
      await outbound('new_lead', { profile: pick(record) }, record.marketing_opt_in);
    }

    if (table === 'campaign_triggers') {
      const { data: p } = await sb.from('profiles').select('*').eq('id', record.user_id).single();
      const { data: s } = await sb.from('lead_summary').select('visit_days,builds,pdfs,score').eq('id', record.user_id).single();
      const { data: b } = await sb.from('builds').select('name,config,updated_at').eq('user_id', record.user_id).order('updated_at', { ascending: false }).limit(1).maybeSingle();
      const sel = b ? selections(b.config).map(([k, v]) => `${k}: ${v}`).join('; ') : 'no saved build';
      const summary = `Hot lead (score ${record.score}): ${s?.visit_days ?? 0} visit days, ${s?.builds ?? 0} builds, ${s?.pdfs ?? 0} PDFs. Latest build "${b?.name ?? '-'}": ${sel}`;

      if (sparkEnabled() && p) {
        const id = p.spark_contact_id || await upsertContact(p);
        if (!p.spark_contact_id && id) await sb.from('profiles').update({ spark_contact_id: id }).eq('id', p.id);
        await logInteraction(id, summary); log.push('spark updated');
      }
      if (process.env.CLICKUP_TOKEN && process.env.CLICKUP_LIST_ID && p) {
        await fetch(`https://api.clickup.com/api/v2/list/${process.env.CLICKUP_LIST_ID}/task`, {
          method: 'POST', headers: { Authorization: process.env.CLICKUP_TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: `Follow up: ${[p.first_name, p.last_name].filter(Boolean).join(' ') || p.email} (Garage Builder)`,
            description: `${p.email}${p.phone ? ' · ' + p.phone : ''}\n\n${summary}`, priority: 2 }),
        }).then((r) => { if (!r.ok) throw new Error('ClickUp ' + r.status); });
        log.push('clickup task');
      }
      await outbound('hot_lead', { profile: pick(p || {}), score: record.score, summary, latest_build: b?.config || null }, p?.marketing_opt_in);
      await sb.from('campaign_triggers').update({ synced_at: new Date().toISOString() }).eq('user_id', record.user_id);
    }
    return res.status(200).json({ ok: true, log });
  } catch (e) {
    console.error('[sync]', e);
    return res.status(500).json({ error: String(e.message || e) });   // non-2xx → Supabase retries the webhook
  }
}

const pick = (p) => ({ email: p.email, first_name: p.first_name, last_name: p.last_name, phone: p.phone, marketing_opt_in: !!p.marketing_opt_in, utm: p.utm });

// marketing automations / ad audiences only receive people who opted in
async function outbound(event, data, optedIn) {
  const url = process.env.OUTBOUND_WEBHOOK_URL;
  if (!url || !optedIn) return;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, ...data }) });
  if (!r.ok) throw new Error('outbound webhook ' + r.status);
}
