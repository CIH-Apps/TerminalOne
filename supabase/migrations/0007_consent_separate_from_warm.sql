-- 0007 · Marketing consent no longer makes a lead Warm on its own.
-- Warm = engagement score ≥ warm threshold (default 30). Consent stays its own flag (profiles.marketing_opt_in,
-- sent to Spark as "Garage Builder – Marketing Consent") and still decides who gets marketing / ad audiences.
-- Leads already Warm stay Warm (tiers never drop below Warm once reached, as before).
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
    new_tier := 'hot'; why := 'still active';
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
revoke execute on function public.refresh_lead(uuid) from public, anon, authenticated;
grant execute on function public.refresh_lead(uuid) to service_role;
