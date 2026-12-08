-- Local test: grants Supabase normally provides, then a full lead journey.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant insert on public.events to anon;
grant select, insert, update, delete on storage.objects to authenticated;
\set ON_ERROR_STOP on

-- 1. anonymous visitor logs events
set role anon;
insert into public.events (anon_id, type, payload) values ('anon-0123456789abcdef', 'option_change', '{"path":"walls.left","from":"panels","to":"brick"}');
insert into public.events (anon_id, type, payload) values ('anon-0123456789abcdef', 'option_change', '{"path":"cars.bays.0","from":null,"to":"f50"}');
reset role;

-- 2. they sign in (Supabase inserts auth.users with form metadata)
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'buyer@example.com',
   '{"first_name":"Pat","last_name":"Buyer","phone":"206-555-0100","marketing_opt_in":true}');
select email, first_name, marketing_opt_in, opt_in_at is not null as stamped from public.profiles;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select public.claim_anon_events('anon-0123456789abcdef') as claimed;
select public.log_visit();

-- 3. save a build, then a PDF
insert into public.builds (plan_id, config) values ('a1', '{"schemaVersion":1,"plan":"a1"}') returning plan_id;
insert into public.events (user_id, type) values ('11111111-1111-1111-1111-111111111111', 'build_saved');
insert into public.events (user_id, type) values ('11111111-1111-1111-1111-111111111111', 'pdf_downloaded');
-- user tries to tamper with spark id + read others
update public.profiles set first_name = 'Patricia', spark_contact_id = 'hacked', marketing_opt_in = false;
reset role;

select first_name, spark_contact_id, marketing_opt_in, opt_in_at from public.profiles;
select user_id is not null as has_user, type from public.events order by id;
select * from public.campaign_triggers;  -- score 1 + 2 + 3 = 6 >= 5 → fired
select email, visit_days, builds, pdfs, score from public.lead_summary;
select * from public.option_popularity;

-- 4. another user cannot see the first user's builds
insert into auth.users (id, email) values ('22222222-2222-2222-2222-222222222222', 'other@example.com');
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
select count(*) as other_user_sees_builds from public.builds;
-- storage policy: own folder only
insert into storage.objects (bucket_id, name) values ('build-shots', '22222222-2222-2222-2222-222222222222/b/entrance.jpg');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('build-shots', '11111111-1111-1111-1111-111111111111/b/x.jpg');
  raise notice 'FAIL: wrote into another user folder';
exception when insufficient_privilege then raise notice 'OK: storage blocked other folder';
end $$;
reset role;
-- anon cannot insert an event claiming a user
set role anon;
do $$ begin
  insert into public.events (user_id, anon_id, type) values ('11111111-1111-1111-1111-111111111111', 'anon-0123456789abcdef', 'build_saved');
  raise notice 'FAIL: anon spoofed user';
exception when insufficient_privilege then raise notice 'OK: anon spoof blocked';
end $$;
reset role;
