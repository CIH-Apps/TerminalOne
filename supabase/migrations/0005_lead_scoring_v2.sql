-- Lead scoring v2: Known → Warm → Hot.
--   Warm: opted in to marketing, or score >= warm threshold.
--   Hot:  score >= hot threshold AND at least N separate visit days.
--   Score 0-100 = intent (max 50) + engagement (max 40) + momentum (10), with recency decay.
--   Uses behaviour in the tool only (never who the person is).

insert into public.app_settings (key, value) values ('lead_scoring',
  '{"warm":30,"hot":60,"hot_min_visit_days":2,"half_life_days":14,"cooldown_days":30}')
on conflict (key) do nothing;

alter table public.profiles
  add column if not exists lead_tier       text not null default 'known' check (lead_tier in ('known','warm','hot')),
  add column if not exists lead_score      int  not null default 0,
  add column if not exists score_detail    jsonb,
  add column if not exists last_active_at  timestamptz,
  add column if not exists warm_at         timestamptz,
  add column if not exists hot_at          timestamptz,
  add column if not exists lead_brief      text;

-- one row per tier change; the webhook below sends each to /api/sync
create table if not exists public.lead_transitions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  from_tier  text not null,
  to_tier    text not null,
  score      int  not null,
  detail     jsonb,
  reason     text,
  created_at timestamptz not null default now(),
  synced_at  timestamptz
);
create index if not exists lead_transitions_user_idx on public.lead_transitions (user_id, created_at desc);
alter table public.lead_transitions enable row level security;   -- no policies: server only

-- ───────── the score ─────────
create or replace function public.lead_score_v2(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg jsonb := coalesce((select value from app_settings where key = 'lead_scoring'), '{}');
  hl  numeric := coalesce((cfg->>'half_life_days')::numeric, 14);
  tz  text := coalesce((select value #>> '{}' from app_settings where key = 'timezone'), 'UTC');
  today date := (now() at time zone tz)::date;
  builds_pts numeric := 0; pdf_pts numeric := 0; render_pts numeric := 0; phone_pts numeric := 0; plan_pts numeric := 0;
  visit_pts numeric := 0; return_pts numeric := 0; depth_pts numeric := 0; momentum numeric := 0;
  intent numeric; engagement numeric; total int;
  n_builds int; n_pdfs int; n_renders int; n_days int; last_act timestamptz; top_plan text;
begin
  -- distinct builds saved: 8 for the first, 6 for each further one (up to 3), decayed by last save
  select coalesce(sum(case when rn = 1 then 8 else 6 end * power(0.5, extract(epoch from now() - last_at) / 86400 / hl)), 0), count(*)
    into builds_pts, n_builds
  from (select build_id, max(created_at) last_at, row_number() over (order by min(created_at)) rn
        from events where user_id = p_user and type = 'build_saved' and build_id is not null group by build_id) b where rn <= 3;

  -- spec book downloaded: 10 per build, up to 2 builds
  select coalesce(sum(10 * power(0.5, extract(epoch from now() - last_at) / 86400 / hl)), 0), count(*)
    into pdf_pts, n_pdfs
  from (select build_id, max(created_at) last_at from events
        where user_id = p_user and type = 'pdf_downloaded' group by build_id order by 2 desc limit 2) d;

  -- photo renders: 4 each, up to 3
  select coalesce(sum(4 * power(0.5, extract(epoch from now() - created_at) / 86400 / hl)), 0) into render_pts
  from (select created_at from events where user_id = p_user and type = 'photo_render' order by created_at desc limit 3) r;
  select count(*) into n_renders from events where user_id = p_user and type = 'photo_render';

  -- gave a phone number
  select case when nullif(trim(phone), '') is not null then 8 else 0 end into phone_pts from profiles where id = p_user;

  -- kept coming back to the same floor plan (2+ sessions)
  select plan, n into top_plan, plan_pts from (
    select payload->>'plan' plan, count(distinct session_id) n from events
    where user_id = p_user and type = 'session_start' and payload ? 'plan' group by 1 order by 2 desc limit 1) t;
  plan_pts := case when coalesce(plan_pts, 0) >= 2 then 6 else 0 end;

  intent := least(50, builds_pts + pdf_pts + render_pts + coalesce(phone_pts, 0) + plan_pts);

  -- visit days: 8 each, decayed
  select coalesce(sum(8 * power(0.5, (today - day)::numeric / hl)), 0), count(*) into visit_pts, n_days
  from visits where user_id = p_user;

  -- came back within 7 days (any two consecutive visit days 1-7 days apart), decayed by the later one
  select coalesce(max(6 * power(0.5, (today - day)::numeric / hl)), 0) into return_pts
  from (select day, day - lag(day) over (order by day) gap from visits where user_id = p_user) g where gap between 1 and 7;

  -- depth of the best session in the last 30 days: 10+ option changes = 4, 4+ camera views = 4
  select coalesce(max(case when opts >= 10 then 4 else 0 end + case when views >= 4 then 4 else 0 end), 0) into depth_pts
  from (select session_id, count(*) filter (where type = 'option_change') opts,
               count(distinct payload->>'view') filter (where type = 'view_change') views
        from events where user_id = p_user and created_at > now() - interval '30 days' group by session_id) s;

  engagement := least(40, visit_pts + return_pts + depth_pts);

  -- momentum: 3 visit days inside any 10-day window in the last 30 days
  if exists (select 1 from visits a where a.user_id = p_user and a.day > today - 30
             and (select count(*) from visits b where b.user_id = p_user and b.day between a.day and a.day + 9) >= 3) then
    momentum := 10;
  else momentum := 0; end if;

  select greatest(
      coalesce((select max(created_at) from events where user_id = p_user), 'epoch'::timestamptz),
      coalesce((select max(day)::timestamptz from visits where user_id = p_user), 'epoch'::timestamptz))
    into last_act;

  total := least(100, round(intent + engagement + momentum))::int;
  return jsonb_build_object(
    'score', total, 'intent', round(intent), 'engagement', round(engagement), 'momentum', momentum,
    'visit_days', n_days, 'builds', n_builds, 'pdf_builds', n_pdfs, 'renders', n_renders,
    'phone', coalesce(phone_pts, 0) > 0, 'top_plan', top_plan,
    'last_active_at', nullif(last_act, 'epoch'::timestamptz));
end $$;

-- ───────── tier decision; records a transition when it changes ─────────
create or replace function public.refresh_lead(p_user uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  cfg jsonb := coalesce((select value from app_settings where key = 'lead_scoring'), '{}');
  p profiles%rowtype; d jsonb; sc int; days int; new_tier text; why text;
  last_act timestamptz;
begin
  if p_user is null then return null; end if;
  select * into p from profiles where id = p_user for update;
  if not found then return null; end if;
  d := lead_score_v2(p_user); sc := (d->>'score')::int; days := (d->>'visit_days')::int;
  last_act := (d->>'last_active_at')::timestamptz;

  if sc >= coalesce((cfg->>'hot')::int, 60) and days >= coalesce((cfg->>'hot_min_visit_days')::int, 2) then
    new_tier := 'hot'; why := 'score and repeat visits';
  elsif p.lead_tier = 'hot' and last_act > now() - make_interval(days => coalesce((cfg->>'cooldown_days')::int, 30)) then
    new_tier := 'hot'; why := 'still active';                                  -- hot stays hot while active
  elsif p.marketing_opt_in then
    new_tier := 'warm'; why := 'opted in to marketing';
  elsif sc >= coalesce((cfg->>'warm')::int, 30) or p.lead_tier in ('warm', 'hot') then
    new_tier := 'warm'; why := case when p.lead_tier = 'hot' then 'cooled down (inactive)' else 'engagement score' end;
  else
    new_tier := 'known'; why := null;
  end if;

  update profiles set lead_score = sc, score_detail = d, last_active_at = last_act,
         lead_tier = new_tier,
         warm_at = case when new_tier in ('warm','hot') and warm_at is null then now() else warm_at end,
         hot_at  = case when new_tier = 'hot' and p.lead_tier <> 'hot' then now() else hot_at end
  where id = p_user;

  if new_tier is distinct from p.lead_tier then
    insert into lead_transitions (user_id, from_tier, to_tier, score, detail, reason)
    values (p_user, p.lead_tier, new_tier, sc, d, why);
  end if;
  return new_tier;
end $$;

-- ───────── when to recompute ─────────
create or replace function public.events_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and new.type in ('build_saved', 'pdf_downloaded', 'photo_render', 'signin') then
    perform refresh_lead(new.user_id);
  end if;
  return new;
end $$;

create or replace function public.log_visit()
returns void language plpgsql security definer set search_path = public as $$
declare tz text := coalesce((select value #>> '{}' from app_settings where key = 'timezone'), 'UTC');
begin
  if auth.uid() is null then return; end if;
  insert into visits (user_id, day) values (auth.uid(), (now() at time zone tz)::date) on conflict do nothing;
  perform refresh_lead(auth.uid());
end $$;

-- opt-in or phone given (at sign-up or later)
create or replace function public.profiles_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin perform refresh_lead(new.id); return null; end $$;
drop trigger if exists profiles_lead_insert on public.profiles;
create trigger profiles_lead_insert after insert on public.profiles
  for each row execute function public.profiles_after_change();
drop trigger if exists profiles_lead_update on public.profiles;
create trigger profiles_lead_update after update of marketing_opt_in, phone on public.profiles
  for each row when (old.marketing_opt_in is distinct from new.marketing_opt_in or old.phone is distinct from new.phone)
  execute function public.profiles_after_change();

-- users may not set their own tier/score
create or replace function public.profiles_guard()
returns trigger language plpgsql as $$
begin
  new.id := old.id; new.email := old.email; new.spark_contact_id := old.spark_contact_id;
  new.lead_tier := old.lead_tier; new.lead_score := old.lead_score; new.score_detail := old.score_detail;
  new.last_active_at := old.last_active_at; new.warm_at := old.warm_at; new.hot_at := old.hot_at; new.lead_brief := old.lead_brief;
  if new.marketing_opt_in is distinct from old.marketing_opt_in then
    new.opt_in_at := case when new.marketing_opt_in then now() end;
  end if;
  return new;
end $$;

-- send each tier change to /api/sync (same webhook as new leads)
drop trigger if exists sync_lead_transition on public.lead_transitions;
create trigger sync_lead_transition after insert on public.lead_transitions
  for each row execute function public.notify_sync();

revoke execute on function public.lead_score_v2(uuid) from public, anon, authenticated;
revoke execute on function public.refresh_lead(uuid)  from public, anon, authenticated;
revoke execute on function public.profiles_after_change() from public, anon, authenticated;
grant execute on function public.lead_score_v2(uuid), public.refresh_lead(uuid) to service_role;

-- reporting
drop view if exists public.lead_summary;
create view public.lead_summary with (security_invoker = true) as
  select p.id, p.email, p.first_name, p.last_name, p.phone, p.marketing_opt_in,
         p.lead_tier, p.lead_score, p.score_detail->>'intent' intent, p.score_detail->>'engagement' engagement,
         (p.score_detail->>'visit_days')::int visit_days, (p.score_detail->>'builds')::int builds,
         (p.score_detail->>'pdf_builds')::int pdfs, (p.score_detail->>'renders')::int renders,
         p.last_active_at, p.warm_at, p.hot_at, p.created_at, p.spark_contact_id, p.lead_brief
  from public.profiles p
  order by case p.lead_tier when 'hot' then 0 when 'warm' then 1 else 2 end, p.lead_score desc;
revoke all on public.lead_summary from anon, authenticated;
