// POST /api/render   Authorization: Bearer <user access token>
// Body: { image: "<base64 JPEG of the current view>", view?: string, build?: uuid }
// Returns { url, path } — a photoreal version of the view, stored in the user's private folder.
import { userClient } from './_lib/auth.js';
import { photoreal, MODEL } from './_lib/gemini.js';

const LIMIT = +(process.env.RENDER_DAILY_LIMIT || 12);   // per person, per 24 h (cost control)

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { sb, user, error: authErr } = await userClient(req);
  if (authErr) return res.status(401).json({ error: authErr });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'Photo rendering is not switched on yet.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const b64 = String(body.image || '').replace(/^data:image\/\w+;base64,/, '');
  const img = Buffer.from(b64, 'base64');
  if (img.length < 5_000 || img.length > 3_500_000 || img[0] !== 0xff || img[1] !== 0xd8) return res.status(400).json({ error: 'send a JPEG of the view' });
  const build = /^[0-9a-f-]{36}$/i.test(body.build || '') ? body.build : null;
  const view = String(body.view || 'custom').replace(/[^\w-]/g, '').slice(0, 24) || 'custom';

  const { data: count } = await sb.rpc('my_render_count');
  if ((count || 0) >= LIMIT) return res.status(429).json({ error: `You've reached today's limit of ${LIMIT} photo renders. Please try again tomorrow.` });

  const t0 = Date.now();
  let out;
  try { out = await photoreal(img); }
  catch (e) { console.warn('[render]', e.message); return res.status(502).json({ error: 'The photo render did not finish. Please try again.' }); }

  const png = out[0] === 0x89;
  const path = `${user.id}/renders/${new Date().toISOString().replace(/[:.]/g, '-')}-${view}.${png ? 'png' : 'jpg'}`;
  const bucket = sb.storage.from('build-shots');
  const { error: upErr } = await bucket.upload(path, out, { contentType: png ? 'image/png' : 'image/jpeg' });
  if (upErr) return res.status(500).json({ error: 'Could not store the render.' });
  const { data: signed } = await bucket.createSignedUrl(path, 7 * 86400);   // 7 days

  await sb.from('events').insert({ user_id: user.id, type: 'photo_render', build_id: build,
    payload: { view, ms: Date.now() - t0, model: MODEL, path } });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ url: signed?.signedUrl, path });
}
