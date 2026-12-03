-- aichat migration 0003: two sign-ins of aichat's own (Gary, 03/12/26: Eric gets access, and
-- aichat's logins are kept apart from travelboard's). Lives in the travelboard project as a
-- guest (aichat CLAUDE.md rule 3). Creates only: table ac.members and function public.ac_me;
-- replaces public.ac_usage_add, public.ac_usage_summary and the three public.ac_prices_*
-- functions so they admit the members instead of Gary's travelboard user id.
-- Members: garyaichat@travelboard.local (Gary, sets prices) and ericaichat@travelboard.local
-- (Eric). Gary's travelboard sign-in (40d3790a...) is no longer a member, so it can no longer
-- use aichat; his 15 usage rows move to his new sign-in, so his totals carry over.
-- Usage: every member sees everyone's month (Gary, Eric and the total). Prices: every member
-- reads them; only a member with can_price (Gary) saves or resets them.
-- Deletes nothing: the only data change is the owner of Gary's old rows.
begin;

create table ac.members (
  uid uuid primary key,
  name text not null unique check (length(name) between 1 and 40),
  can_price boolean not null default false
);
alter table ac.members enable row level security;
revoke all on ac.members from public, anon, authenticated;

insert into ac.members (uid, name, can_price) values
  ('a1e638be-09d0-44f3-8cf7-54fc441d0525', 'Gary', true),  -- garyaichat@travelboard.local
  ('ce511d8f-6062-48b8-9576-43cc0c5787aa', 'Eric', false); -- ericaichat@travelboard.local

-- Gary's history and any saved prices move from his travelboard sign-in to garyaichat.
update ac.usage set owner = 'a1e638be-09d0-44f3-8cf7-54fc441d0525'
  where owner = '40d3790a-88d0-44f5-8425-2cedbaa6a147';
update ac.prices set owner = 'a1e638be-09d0-44f3-8cf7-54fc441d0525'
  where owner = '40d3790a-88d0-44f5-8425-2cedbaa6a147';

-- Who is signed in: { name, email, can_price, people }, people being every member's name (for
-- the usage meter's rows). The page reads it at sign-in.
create function public.ac_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ac, public
as $$
declare
  v_me ac.members;
begin
  select * into v_me from ac.members where uid = auth.uid();
  if v_me.uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('name', v_me.name, 'can_price', v_me.can_price,
    'email', (select email from auth.users where id = v_me.uid),
    'people', (select jsonb_agg(name order by name) from ac.members));
end;
$$;

-- One row per AI reply, written by the ac-chat Edge Function with the caller's own JWT.
create or replace function public.ac_usage_add(p_provider text, p_model text, p_in integer, p_out integer, p_estimated boolean default false)
returns void
language plpgsql
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from ac.members where uid = v_uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into ac.usage (owner, provider, model, tokens_in, tokens_out, estimated)
  values (v_uid, p_provider, p_model, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), coalesce(p_estimated, false));
end;
$$;

-- Totals by member, provider and model since p_from (the page sends the start of the month
-- in Singapore time). Every member sees every member's totals (Gary, 03/12/26).
create or replace function public.ac_usage_summary(p_from timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from ac.members where uid = v_uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('who', who, 'provider', provider, 'model', model, 'calls', calls,
             'tokens_in', tin, 'tokens_out', tout, 'estimated_calls', est) order by who, provider, model)
    from (select coalesce(m.name, 'Former sign-in') as who, u.provider, u.model, count(*) as calls,
                 sum(u.tokens_in) as tin, sum(u.tokens_out) as tout, count(*) filter (where u.estimated) as est
          from ac.usage u left join ac.members m on m.uid = u.owner
          where u.at >= p_from
          group by 1, u.provider, u.model) x), '[]'::jsonb);
end;
$$;

-- Every saved price, read by the page at sign-in. Prices are shared: one list for everyone.
create or replace function public.ac_prices_get()
returns jsonb
language plpgsql
stable
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from ac.members where uid = v_uid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('model', model, 'provider', provider, 'price_in', price_in,
             'price_out', price_out, 'updated_at', updated_at) order by provider, model)
    from (select distinct on (model) * from ac.prices order by model, updated_at desc) p), '[]'::jsonb);
end;
$$;

-- Save one model's price (members who may set prices only); saving stamps the time.
create or replace function public.ac_prices_set(p_model text, p_provider text, p_price_in numeric, p_price_out numeric)
returns jsonb
language plpgsql
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
  v_row ac.prices;
begin
  if v_uid is null or not exists (select 1 from ac.members where uid = v_uid and can_price) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into ac.prices (owner, model, provider, price_in, price_out, updated_at)
  values (v_uid, p_model, p_provider, p_price_in, p_price_out, now())
  on conflict (owner, model) do update
    set provider = excluded.provider, price_in = excluded.price_in, price_out = excluded.price_out, updated_at = now()
  returning * into v_row;
  return jsonb_build_object('model', v_row.model, 'provider', v_row.provider, 'price_in', v_row.price_in,
    'price_out', v_row.price_out, 'updated_at', v_row.updated_at);
end;
$$;

-- Reset to default: remove the saved price for one model, so the built-in one applies again.
create or replace function public.ac_prices_reset(p_model text)
returns void
language plpgsql
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from ac.members where uid = v_uid and can_price) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from ac.prices where model = p_model;
end;
$$;

revoke all on function public.ac_me() from public, anon;
revoke all on function public.ac_usage_add(text, text, integer, integer, boolean) from public, anon;
revoke all on function public.ac_usage_summary(timestamptz) from public, anon;
revoke all on function public.ac_prices_get() from public, anon;
revoke all on function public.ac_prices_set(text, text, numeric, numeric) from public, anon;
revoke all on function public.ac_prices_reset(text) from public, anon;
grant execute on function public.ac_me() to authenticated;
grant execute on function public.ac_usage_add(text, text, integer, integer, boolean) to authenticated;
grant execute on function public.ac_usage_summary(timestamptz) to authenticated;
grant execute on function public.ac_prices_get() to authenticated;
grant execute on function public.ac_prices_set(text, text, numeric, numeric) to authenticated;
grant execute on function public.ac_prices_reset(text) to authenticated;

commit;
