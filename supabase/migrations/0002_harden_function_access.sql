-- Applied after Supabase's security advisor review.
-- trigger-only functions: nobody calls these through the API
revoke execute on function public.handle_new_user()     from public, anon, authenticated;
revoke execute on function public.events_after_insert() from public, anon, authenticated;
revoke execute on function public.touch_updated_at()    from public, anon, authenticated;
revoke execute on function public.profiles_guard()      from public, anon, authenticated;
-- browser RPCs: signed-in users only (each also checks auth.uid())
revoke execute on function public.log_visit()               from public, anon;
revoke execute on function public.claim_anon_events(text)   from public, anon;
grant  execute on function public.log_visit()               to authenticated;
grant  execute on function public.claim_anon_events(text)   to authenticated;
-- pin search_path
alter function public.touch_updated_at() set search_path = public;
alter function public.profiles_guard()   set search_path = public;
