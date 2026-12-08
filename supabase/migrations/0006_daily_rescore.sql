-- Re-score active leads nightly so recency decay and the Hot → Warm cool-down apply even when nobody visits.
create extension if not exists pg_cron;

create or replace function public.rescore_leads()
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from profiles
           where lead_tier in ('warm', 'hot') or last_active_at > now() - interval '60 days' loop
    perform refresh_lead(r.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.rescore_leads() from public, anon, authenticated;

-- 10:17 UTC = 2:17 AM Pacific
select cron.unschedule('rescore-leads') where exists (select 1 from cron.job where jobname = 'rescore-leads');
select cron.schedule('rescore-leads', '17 10 * * *', 'select public.rescore_leads()');
