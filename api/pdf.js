// GET /api/pdf?build=<uuid>   Authorization: Bearer <user access token>
// Reads the build with the user's own token, so row-level security proves they own it.
import { createClient } from '@supabase/supabase-js';
import { buildPdf } from './_lib/pdf.js';

export default async function handler(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const id = String(req.query.build || '');
  if (!token || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'missing build or token' });

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data: { user }, error: authErr } = await sb.auth.getUser(token);
  if (authErr || !user) return res.status(401).json({ error: 'not signed in' });

  const { data: build, error } = await sb.from('builds').select('*').eq('id', id).single();
  if (error || !build) return res.status(404).json({ error: 'build not found' });
  const { data: profile } = await sb.from('profiles').select('first_name,last_name,email').eq('id', user.id).single();

  const images = {};
  await Promise.all((build.shots || []).map(async (path) => {
    const view = path.split('/').pop().replace('.jpg', '');
    const { data } = await sb.storage.from('build-shots').download(path);
    if (data) images[view] = new Uint8Array(await data.arrayBuffer());
  }));

  const bytes = await buildPdf({ build, profile, images });
  await sb.from('events').insert({ user_id: user.id, type: 'pdf_downloaded', build_id: id, payload: {} });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Terminal One - ${build.name.replace(/[^\w .-]/g, '')}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(Buffer.from(bytes));
}
