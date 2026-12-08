-- Photo renders: let a signed-in person see how many they have used today (events are not readable by users).
create or replace function public.my_render_count(p_since timestamptz default now() - interval '24 hours')
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.events
  where user_id = auth.uid() and type = 'photo_render' and created_at >= p_since;
$$;
revoke all on function public.my_render_count(timestamptz) from public, anon;
grant execute on function public.my_render_count(timestamptz) to authenticated;
