// A Supabase client that acts as the signed-in user, so row-level security applies.
import { createClient } from '@supabase/supabase-js';

export async function userClient(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return { error: 'not signed in' };
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data: { user }, error } = await sb.auth.getUser(token);
  if (error || !user) return { error: 'not signed in' };
  return { sb, user };
}

export const isPng = (b) => b && b[0] === 0x89 && b[1] === 0x50;
