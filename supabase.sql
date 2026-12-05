-- Toidupaar: käivita see Supabase'is (SQL Editor → New query → Run).
-- Tabelile otse ligi ei pääse; lugeda/kirjutada saab ainult nende funktsioonidega
-- ja ainult siis, kui tead leibkonna 32-märgilist salajast koodi.

create table if not exists public.mp_docs (
  household text not null,
  key text not null,
  value jsonb,
  t bigint not null,
  primary key (household, key)
);

alter table public.mp_docs enable row level security;
-- Meelega ühtegi policy't pole: anon/authenticated rollid ei saa tabelit otse lugeda.
revoke all on public.mp_docs from anon, authenticated;

create or replace function public.mp_get(p_household text)
returns table (key text, value jsonb, t bigint)
language sql
security definer
set search_path = public
as $$
  select d.key, d.value, d.t
  from public.mp_docs d
  where d.household = p_household
    and length(p_household) >= 24;
$$;

create or replace function public.mp_put(p_household text, p_key text, p_value jsonb, p_t bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if length(p_household) < 24 then
    raise exception 'invalid household code';
  end if;
  if length(p_key) > 100 or pg_column_size(p_value) > 2000000 then
    raise exception 'too large';
  end if;
  insert into public.mp_docs (household, key, value, t)
  values (p_household, p_key, p_value, p_t)
  on conflict (household, key)
  do update set value = excluded.value, t = excluded.t
  where public.mp_docs.t < excluded.t;
end;
$$;

revoke all on function public.mp_get(text) from public;
revoke all on function public.mp_put(text, text, jsonb, bigint) from public;
grant execute on function public.mp_get(text) to anon, authenticated;
grant execute on function public.mp_put(text, text, jsonb, bigint) to anon, authenticated;
