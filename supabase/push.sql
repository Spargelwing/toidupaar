-- Toidupaar: nutikad teavitused. Käivita Supabase'is (SQL Editor → New query → Run) PÄRAST supabase.sql-i.

create table if not exists public.mp_push (
  endpoint text primary key,
  household text not null,
  person text not null,
  sub jsonb not null,
  prefs jsonb not null default '{}',
  created timestamptz not null default now()
);
create table if not exists public.mp_push_log (
  k text primary key,
  t timestamptz not null default now()
);
alter table public.mp_push enable row level security;
alter table public.mp_push_log enable row level security;
revoke all on public.mp_push, public.mp_push_log from anon, authenticated;

-- telefon registreerib end (ainult kui leibkonna salajane kood on õige)
create or replace function public.mp_push_sub(p_household text, p_person text, p_endpoint text, p_sub jsonb, p_prefs jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(p_household) < 24 or p_person not in ('a', 'b') or length(p_endpoint) > 1000
     or not exists (select 1 from mp_docs where household = p_household) then
    raise exception 'invalid';
  end if;
  insert into mp_push (endpoint, household, person, sub, prefs)
  values (p_endpoint, p_household, p_person, p_sub, coalesce(p_prefs, '{}'))
  on conflict (endpoint) do update set household = excluded.household, person = excluded.person, sub = excluded.sub, prefs = excluded.prefs;
end; $$;

create or replace function public.mp_push_unsub(p_household text, p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from mp_push where endpoint = p_endpoint and household = p_household;
$$;

revoke all on function public.mp_push_sub(text, text, text, jsonb, jsonb) from public;
revoke all on function public.mp_push_unsub(text, text) from public;
grant execute on function public.mp_push_sub(text, text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.mp_push_unsub(text, text) to anon, authenticated;

-- iga 5 minuti tagant kutsutakse Edge Function "push"
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('toidupaar-push') where exists (select 1 from cron.job where jobname = 'toidupaar-push');
select cron.schedule('toidupaar-push', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://zqrprzeyqrdiqmvzqegz.supabase.co/functions/v1/push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
$$);
