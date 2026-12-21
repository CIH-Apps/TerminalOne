// POST /api/sync — called by Supabase webhooks (header x-webhook-secret).
//   profiles INSERT          → new lead: create the Spark contact (everyone; marketing consent is sent as a field).
//   lead_transitions INSERT  → tier change (Known → Warm → Hot, or Hot → Warm):
//        update Spark (tier, score, note) · Warm/Hot opted-in leads → outbound marketing webhook
//        Hot → AI lead brief, email alert to the sales team, Spark task, optional ClickUp task.
import { createClient } from '@supabase/supabase-js';
import { sparkEnabled, upsertContact, addNote } from './_lib/spark.js';
import { facts, aiBrief } from './_lib/brief.js';

const admin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TOOL_URL = process.env.PUBLIC_URL || 'https://terminal-one-garage-builder.vercel.app';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!process.env.WEBHOOK_SECRET || req.headers['x-webhook-secret'] !== process.env.WEBHOOK_SECRET) return res.status(401).end();
  const { type, table, record } = req.body || {};
  if (type !== 'INSERT' || !record) return res.status(200).json({ skipped: true });
  const sb = admin(), log = [];

  try {
    if (table === 'profiles') {
      if (sparkEnabled()) {
        const { id, created } = await upsertContact(record, { link: TOOL_URL });
        if (id) await sb.from('profiles').update({ spark_contact_id: id }).eq('id', record.id);
        await addNote(id, `${created ? 'Created' : 'Signed in to'} an account in the Terminal One Garage Builder. Marketing consent: ${record.marketing_opt_in ? 'yes' : 'NO - do not market'}.`);
        log.push(`spark contact ${id}${created ? ' (new)' : ''}`);
      }
    }

    if (table === 'lead_transitions') {
      const uid = record.user_id, to = record.to_tier, detail = record.detail || {};
      if (sparkEnabled()) await sleep(2500);   // let the new-lead webhook create the contact first
      const { data: p } = await sb.from('profiles').select('*').eq('id', uid).single();
      if (!p) return res.status(200).json({ skipped: 'no profile' });

      const { data: builds } = await sb.from('builds').select('name,config,updated_at').eq('user_id', uid).order('updated_at', { ascending: false }).limit(3);
      const { data: visits } = await sb.from('visits').select('day').eq('user_id', uid).order('day', { ascending: false }).limit(10);
      const f = facts({ profile: p, detail, builds: builds || [], visitDays: (visits || []).map((v) => v.day) });

      let brief = null;
      if (to === 'hot') {
        brief = await aiBrief(f, detail);
        await sb.from('profiles').update({ lead_brief: brief }).eq('id', uid);
        log.push('brief');
      }

      let sparkId = p.spark_contact_id;
      if (sparkEnabled()) {
        const up = await upsertContact(p, { link: TOOL_URL, builds: detail.builds });
        sparkId = up.id;
        if (sparkId && sparkId !== p.spark_contact_id) await sb.from('profiles').update({ spark_contact_id: sparkId }).eq('id', uid);
        const note = `Garage Builder lead is now ${to.toUpperCase()} (was ${record.from_tier}; ${record.reason || 'score'}; score ${record.score}/100).` +
          (brief ? `\n\n${brief}` : '') + (p.marketing_opt_in ? '' : '\n\nNo marketing consent: sales follow-up only.');
        await addNote(sparkId, (to === 'hot' ? `CALL THIS LEAD (hot). ` : '') + note);   // Spark's API has no tasks; Hot also emails sales
        log.push(`spark updated${up.rating_set ? ' + rating' : ''}`);
      }

      if (to === 'hot') {
        await alertSales(p, f, detail, brief, record); log.push('sales alert');
        if (process.env.CLICKUP_TOKEN && process.env.CLICKUP_LIST_ID) {
          const r = await fetch(`https://api.clickup.com/api/v2/list/${process.env.CLICKUP_LIST_ID}/task`, {
            method: 'POST', headers: { Authorization: process.env.CLICKUP_TOKEN, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: `Call ${f.name} (hot Garage Builder lead)`, description: `${brief}\n\n${f.text}`, priority: 2 }) });
          if (!r.ok) throw new Error('ClickUp ' + r.status);
          log.push('clickup task');
        }
      }

      // marketing tools / ad audiences only ever receive people who opted in
      if (to !== 'known') await outbound(`${to}_lead`, { profile: pick(p), tier: to, score: record.score, brief, latest_build: builds?.[0]?.config || null }, p.marketing_opt_in);
      await sb.from('lead_transitions').update({ synced_at: new Date().toISOString() }).eq('id', record.id);
    }
    return res.status(200).json({ ok: true, log });
  } catch (e) {
    console.error('[sync]', e);
    return res.status(500).json({ error: String(e.message || e) });   // non-2xx → retried
  }
}

const pick = (p) => ({ email: p.email, first_name: p.first_name, last_name: p.last_name, phone: p.phone, marketing_opt_in: !!p.marketing_opt_in, utm: p.utm });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function alertSales(p, f, detail, brief, record) {
  const key = process.env.RESEND_API_KEY;
  const to = (process.env.SALES_ALERT_EMAILS || 'jay.kipp@rsir.com,neda.perrina@rsir.com').split(',').map((s) => s.trim()).filter(Boolean);
  if (!key || !to.length) return;
  const subject = `Hot lead: ${f.name} (score ${record.score}) · Terminal One Garage Builder`;
  const html = `<div style="font-family:Georgia,serif;max-width:560px;color:#1e1c1a">
    <p style="font:600 11px/1.4 Arial,sans-serif;letter-spacing:2px;color:#b8954a;text-transform:uppercase;margin:0 0 6px">Terminal One · Hot lead</p>
    <h2 style="font-weight:400;font-size:26px;margin:0 0 14px">${esc(f.name)}</h2>
    <p style="font-size:16px;line-height:1.55;margin:0 0 18px">${esc(brief)}</p>
    <table style="font:13px/1.6 Arial,sans-serif;color:#333;border-collapse:collapse">
      <tr><td style="padding-right:14px;color:#857d70">Email</td><td><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></td></tr>
      <tr><td style="padding-right:14px;color:#857d70">Phone</td><td>${p.phone ? `<a href="tel:${esc(p.phone)}">${esc(p.phone)}</a>` : 'Not given'}</td></tr>
      <tr><td style="padding-right:14px;color:#857d70">Score</td><td>${record.score}/100 · ${detail.visit_days} visit days · ${detail.builds} builds · ${detail.pdf_builds} spec books · ${detail.renders} renders</td></tr>
      <tr><td style="padding-right:14px;color:#857d70">Marketing</td><td>${p.marketing_opt_in ? 'Opted in' : '<b>No consent</b>: personal sales follow-up only'}</td></tr>
    </table>
    <pre style="font:12px/1.5 Menlo,monospace;background:#f6f3ec;padding:12px;white-space:pre-wrap;margin-top:18px">${esc(f.text)}</pre>
    <p style="font:11px Arial,sans-serif;color:#857d70">Sent by the Terminal One Garage Builder · ${esc(TOOL_URL)}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ALERT_FROM || 'Terminal One <garage@terminaloneseattle.com>', to, subject, html,
      text: `${f.name}\n\n${brief}\n\n${f.text}`, reply_to: p.email }) });
  if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

async function outbound(event, data, optedIn) {
  const url = process.env.OUTBOUND_WEBHOOK_URL;
  if (!url || !optedIn) return;
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, ...data }) });
  if (!r.ok) throw new Error('outbound webhook ' + r.status);
}
