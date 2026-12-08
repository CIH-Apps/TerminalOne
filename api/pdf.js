// GET /api/pdf?build=<uuid>   Authorization: Bearer <user access token>
// Reads the build with the user's own token, so row-level security proves they own it.
// The hero views get a Gemini photoreal pass, cached next to the 3D shots as <view>-photo.jpg.
import { userClient } from './_lib/auth.js';
import { buildPdf } from './_lib/pdf.js';
import { photoreal } from './_lib/gemini.js';

const PHOTO_VIEWS = ['entrance', 'overview', 'art'];   // never the floor plan

export default async function handler(req, res) {
  const id = String(req.query.build || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'missing build' });
  const { sb, user, error: authErr } = await userClient(req);
  if (authErr) return res.status(401).json({ error: authErr });

  const { data: build, error } = await sb.from('builds').select('*').eq('id', id).single();
  if (error || !build) return res.status(404).json({ error: 'build not found' });
  const { data: profile } = await sb.from('profiles').select('first_name,last_name,email').eq('id', user.id).single();

  const bucket = sb.storage.from('build-shots'), dir = `${user.id}/${id}`;
  const { data: files } = await bucket.list(dir);
  const stamp = Object.fromEntries((files || []).map((f) => [f.name, new Date(f.updated_at || f.created_at || 0).getTime()]));
  const get = async (path) => { const { data } = await bucket.download(path); return data ? Buffer.from(await data.arrayBuffer()) : null; };

  const images = {};
  await Promise.all((build.shots || []).map(async (path) => { images[path.split('/').pop().replace('.jpg', '')] = await get(path); }));

  // photoreal: reuse a cached photo if it is newer than the 3D shot, otherwise make one (in parallel)
  const photos = {}, made = [];
  const useAi = !!process.env.GEMINI_API_KEY && req.query.photo !== '0';
  if (useAi) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 75_000);
    await Promise.all(PHOTO_VIEWS.map(async (v) => {
      if (!images[v]) return;
      const name = `${v}-photo.jpg`;
      if (stamp[name] && stamp[name] >= (stamp[`${v}.jpg`] || 0)) { photos[v] = await get(`${dir}/${name}`); return; }
      try {
        const out = await photoreal(images[v], { signal: ctl.signal });
        photos[v] = out; made.push(v);
        await bucket.upload(`${dir}/${name}`, out, { upsert: true, contentType: out[0] === 0x89 ? 'image/png' : 'image/jpeg' });
      } catch (e) { console.warn('[pdf] photoreal failed for', v, e.message); }
    }));
    clearTimeout(timer);
  }

  const bytes = await buildPdf({ build, profile, images, photoreal: photos });
  await sb.from('events').insert({ user_id: user.id, type: 'pdf_downloaded', build_id: id,
    payload: { photoreal: Object.keys(photos), generated: made } });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Terminal One - ${build.name.replace(/[^\w .-]/g, '')}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(Buffer.from(bytes));
}
