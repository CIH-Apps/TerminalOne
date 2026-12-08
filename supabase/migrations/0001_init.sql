-- Terminal One Garage Builder — initial schema
-- Run once in Supabase: SQL Editor → paste → Run  (or `supabase db push`)

-- ───────────────────────── settings ─────────────────────────
create table if not exists public.app_settings (
  key   text primary key,
  value jsonb not null
);
insert into public.app_settings (key, value) values
  ('lead_score', '{"threshold":5,"w_visit_day":1,"w_build_saved":2,"w_pdf":3}'),
  ('timezone',   '"America/Los_Angeles"')
on conflict (key) do nothing;

-- ───────────────────────── profiles (one per lead) ─────────────────────────
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text not null,
  first_name       text,
  last_name        text,
  phone            text,
  marketing_opt_in boolean not null default false,
  opt_in_at        timestamptz,
  source           text default 'garage-builder',
  utm              jsonb,
  spark_contact_id text,
  created_at       timestamptz not null default now()
);

-- create the profile when someone signs in for the first time;
-- name / phone / opt-in come from the sign-in form (options.data in signInWithOtp)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, first_name, last_name, phone, marketing_opt_in, opt_in_at, utm)
  values (
    new.id, new.email,
    nullif(m->>'first_name',''), nullif(m->>'last_name',''), nullif(m->>'phone',''),
    coalesce((m->>'marketing_opt_in')::boolean, false),
    case when coalesce((m->>'marketing_opt_in')::boolean, false) then now() end,
    m->'utm'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── builds ─────────────────────────
create table if not exists public.builds (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name           text not null default 'My garage',
  plan_id        text not null,
  schema_version int  not null default 1,
  config         jsonb not null,
  shots          jsonb not null default '[]'::jsonb,   -- storage paths, e.g. ["<uid>/<build>/entrance.jpg", ...]
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists builds_user_idx on public.builds (user_id, updated_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists builds_touch on public.builds;
create trigger builds_touch before update on public.builds
  for each row execute function public.touch_updated_at();

-- ───────────────────────── events (tracking) ─────────────────────────
create table if not exists public.events (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete cascade,
  anon_id    text,
  session_id text,
  type       text not null,
  build_id   uuid references public.builds (id) on delete set null,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_user_idx on public.events (user_id, created_at desc);
create index if not exists events_type_idx on public.events (type, created_at desc);
create index if not exists events_anon_idx on public.events (anon_id) where user_id is null;

-- ───────────────────────── visits (distinct signed-in days) ─────────────────────────
create table if not exists public.visits (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,
  primary key (user_id, day)
);

-- ───────────────────────── campaign triggers (hot leads, once per person) ─────────────────────────
create table if not exists public.campaign_triggers (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  score     int not null,
  fired_at  timestamptz not null default now(),
  synced_at timestamptz
);

-- ───────────────────────── scoring ─────────────────────────
create or replace function public.lead_score(p_user uuid)
returns int language sql stable security definer set search_path = public as $$
  with s as (select value from app_settings where key = 'lead_score')
  select
      (select count(*) from visits where user_id = p_user)::int
        * coalesce((select (value->>'w_visit_day')::int from s), 1)
    + (select count(*) from events where user_id = p_user and type = 'build_saved')::int
        * coalesce((select (value->>'w_build_saved')::int from s), 2)
    + (select count(*) from events where user_id = p_user and type = 'pdf_downloaded')::int
        * coalesce((select (value->>'w_pdf')::int from s), 3);
$$;

create or replace function public.check_trigger(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare sc int; th int;
begin
  if p_user is null then return; end if;
  if exists (select 1 from campaign_triggers where user_id = p_user) then return; end if;
  select coalesce((value->>'threshold')::int, 5) into th from app_settings where key = 'lead_score';
  sc := lead_score(p_user);
  if sc >= coalesce(th, 5) then
    insert into campaign_triggers (user_id, score) values (p_user, sc) on conflict do nothing;
  end if;
end $$;

create or replace function public.events_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type in ('build_saved', 'pdf_downloaded') then perform check_trigger(new.user_id); end if;
  return new;
end $$;
drop trigger if exists events_score on public.events;
create trigger events_score after insert on public.events
  for each row execute function public.events_after_insert();

-- called by the browser once per signed-in page load
create or replace function public.log_visit()
returns void language plpgsql security definer set search_path = public as $$
declare tz text := coalesce((select value #>> '{}' from app_settings where key = 'timezone'), 'UTC');
begin
  if auth.uid() is null then return; end if;
  insert into visits (user_id, day) values (auth.uid(), (now() at time zone tz)::date)
  on conflict do nothing;
  perform check_trigger(auth.uid());
end $$;

-- attach anonymous pre-sign-in events to the person who just signed in
create or replace function public.claim_anon_events(p_anon text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or p_anon is null or length(p_anon) < 16 then return 0; end if;
  update events set user_id = auth.uid() where anon_id = p_anon and user_id is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────────────────── row-level security ─────────────────────────
alter table public.profiles          enable row level security;
alter table public.builds            enable row level security;
alter table public.events            enable row level security;
alter table public.visits            enable row level security;
alter table public.campaign_triggers enable row level security;
alter table public.app_settings      enable row level security;

drop policy if exists "own profile read"   on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile read"   on public.profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own builds" on public.builds;
create policy "own builds" on public.builds for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- events: signed-in users log their own; anonymous visitors may log rows with no user
drop policy if exists "log own events"  on public.events;
drop policy if exists "log anon events" on public.events;
create policy "log own events"  on public.events for insert to authenticated with check (user_id = auth.uid());
create policy "log anon events" on public.events for insert to anon
  with check (user_id is null and anon_id is not null and length(anon_id) >= 16);

-- visits / triggers / settings: no direct client access (functions + service role only)

grant execute on function public.log_visit()               to authenticated;
grant execute on function public.claim_anon_events(text)    to authenticated;
revoke execute on function public.lead_score(uuid)    from public, anon, authenticated;
revoke execute on function public.check_trigger(uuid) from public, anon, authenticated;
grant execute on function public.lead_score(uuid) to service_role;

-- protect the opt-in flag: users can change their name/phone, opt-in changes stamp the time
create or replace function public.profiles_guard()
returns trigger language plpgsql as $$
begin
  new.id := old.id; new.email := old.email; new.spark_contact_id := old.spark_contact_id;
  if new.marketing_opt_in is distinct from old.marketing_opt_in then
    new.opt_in_at := case when new.marketing_opt_in then now() end;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row when (current_user in ('authenticated', 'anon'))
  execute function public.profiles_guard();

-- ───────────────────────── storage: private screenshots bucket ─────────────────────────
insert into storage.buckets (id, name, public) values ('build-shots', 'build-shots', false)
on conflict (id) do nothing;

drop policy if exists "own shots read"   on storage.objects;
drop policy if exists "own shots write"  on storage.objects;
drop policy if exists "own shots update" on storage.objects;
drop policy if exists "own shots delete" on storage.objects;
create policy "own shots read"   on storage.objects for select to authenticated
  using (bucket_id = 'build-shots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own shots write"  on storage.objects for insert to authenticated
  with check (bucket_id = 'build-shots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own shots update" on storage.objects for update to authenticated
  using (bucket_id = 'build-shots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own shots delete" on storage.objects for delete to authenticated
  using (bucket_id = 'build-shots' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────── reporting (service role / dashboard only) ─────────────────────────
create or replace view public.option_popularity with (security_invoker = true) as
  select payload->>'path' as option, payload->>'to' as value,
         count(*) as times_chosen, count(distinct coalesce(user_id::text, anon_id)) as people
  from public.events
  where type = 'option_change'
  group by 1, 2
  order by 3 desc;

create or replace view public.lead_summary with (security_invoker = true) as
  select p.id, p.email, p.first_name, p.last_name, p.phone, p.marketing_opt_in, p.created_at,
         (select count(*) from public.visits v where v.user_id = p.id)                                 as visit_days,
         (select count(*) from public.builds b where b.user_id = p.id)                                 as builds,
         (select count(*) from public.events e where e.user_id = p.id and e.type = 'pdf_downloaded')   as pdfs,
         public.lead_score(p.id)                                                                       as score,
         t.fired_at as campaign_fired_at, p.spark_contact_id
  from public.profiles p
  left join public.campaign_triggers t on t.user_id = p.id
  order by score desc;

revoke all on public.option_popularity from anon, authenticated;
revoke all on public.lead_summary      from anon, authenticated;
