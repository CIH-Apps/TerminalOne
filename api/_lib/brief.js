// A short, factual lead brief for the sales team (Gemini text model, with a plain fallback).
import { selections } from './labels.js';

const MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export function facts({ profile, detail, builds = [], visitDays = [] }) {
  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || profile.email;
  const lines = [
    `Name: ${name}`,
    `Email: ${profile.email}${profile.phone ? ` · Phone: ${profile.phone}` : ' · No phone given'}`,
    `Marketing opt-in: ${profile.marketing_opt_in ? 'yes' : 'no'}`,
    `Lead score: ${detail.score}/100 (intent ${detail.intent}, engagement ${detail.engagement}, momentum ${detail.momentum})`,
    `Visit days: ${visitDays.length ? visitDays.join(', ') : detail.visit_days}`,
    `Saved builds: ${detail.builds} · Spec books downloaded: ${detail.pdf_builds} · Photo renders: ${detail.renders}`,
    ...builds.slice(0, 3).map((b) => `Build "${b.name}" (${new Date(b.updated_at).toLocaleDateString('en-US')}): ${selections(b.config).map(([k, v]) => `${k}: ${v}`).join('; ')}`),
  ];
  return { name, text: lines.join('\n') };
}

export function plainBrief(f, detail) {
  return `${f.name} has visited ${detail.visit_days} day(s), saved ${detail.builds} build(s), downloaded ${detail.pdf_builds} spec book(s) ` +
    `and made ${detail.renders} photo render(s) (score ${detail.score}/100). Review their latest build and invite them to a private viewing.`;
}

export async function aiBrief(f, detail) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return plainBrief(f, detail);
  const prompt =
    'You write lead briefs for a luxury private-garage condominium sales team (Terminal One Motor & Yacht Club, Seattle). ' +
    'Using ONLY the facts below, write exactly 3 short sentences: (1) what this person did and how recently, ' +
    '(2) what they focused on in their builds, (3) a specific suggested next step for the agent. ' +
    'Do not guess at their wealth, age, family, background or any personal characteristic; describe only their activity in the tool. ' +
    'No greetings, no bullet points, no markdown.\n\nFACTS:\n' + f.text;
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': key };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20_000);
  try {
    let r = await fetch(`${BASE}/interactions`, { method: 'POST', headers, signal: ctl.signal,
      body: JSON.stringify({ model: MODEL, input: prompt }) });
    let j = await r.json().catch(() => ({}));
    let out = r.ok ? (j.output_text || j.steps?.flatMap((s) => s.content || []).find((c) => c.type === 'text')?.text) : null;
    if (!out) {
      r = await fetch(`${BASE}/models/${MODEL}:generateContent`, { method: 'POST', headers, signal: ctl.signal,
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
      j = await r.json().catch(() => ({}));
      out = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    }
    return out ? out.trim().slice(0, 900) : plainBrief(f, detail);
  } catch { return plainBrief(f, detail); }
  finally { clearTimeout(t); }
}
