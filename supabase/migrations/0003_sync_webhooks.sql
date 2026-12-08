-- Supabase → Vercel webhooks (already applied to the live project).
-- Before running on a NEW project: replace REPLACE_WITH_WEBHOOK_SECRET with the same value
-- as Vercel's WEBHOOK_SECRET. Never commit the real secret.
create extension if not exists pg_net with schema extensions;

-- where to send new-lead / hot-lead events (update when build.terminaloneseattle.com is live)
insert into public.app_settings (key, value)
values ('sync_url', '"https://terminal-one-garage-builder.vercel.app/api/sync"')
on conflict (key) do update set value = excluded.value;

-- shared secret, encrypted in Supabase Vault
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'webhook_secret') then
    perform vault.create_secret('REPLACE_WITH_WEBHOOK_SECRET', 'webhook_secret', 'x-webhook-secret for /api/sync');
  end if;
end $$;

create or replace function public.notify_sync()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare url text := (select value #>> '{}' from app_settings where key = 'sync_url');
        secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'webhook_secret');
begin
  if url is null or secret is null then return new; end if;
  perform net.http_post(
    url := url,
    body := jsonb_build_object('type', TG_OP, 'table', TG_TABLE_NAME, 'schema', TG_TABLE_SCHEMA, 'record', to_jsonb(new)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', secret),
    timeout_milliseconds := 8000);
  return new;
end $$;
revoke execute on function public.notify_sync() from public, anon, authenticated;

drop trigger if exists sync_new_lead on public.profiles;
create trigger sync_new_lead after insert on public.profiles
  for each row execute function public.notify_sync();

drop trigger if exists sync_hot_lead on public.campaign_triggers;
create trigger sync_hot_lead after insert on public.campaign_triggers
  for each row execute function public.notify_sync();
