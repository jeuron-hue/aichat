-- aichat migration 0002: prices Gary sets himself (Gary, 03/12/26: API prices change, and he
-- updates them in the app's price editor rather than waiting for a code change).
-- Lives in the travelboard project as a guest (aichat CLAUDE.md rule 3). Creates only:
-- table ac.prices and functions public.ac_prices_get, public.ac_prices_set, public.ac_prices_reset.
-- Prices only (US$ per million tokens), never chat text. A row overrides the page's built-in
-- default for that model; deleting the row (Reset to default) brings the default back.
-- ac.prices gets no grants to anon or authenticated; it is reached only through the three
-- SECURITY DEFINER functions, which admit only Gary's user id.
begin;

create table ac.prices (
  owner uuid not null,
  model text not null check (length(model) between 1 and 100),
  provider text not null check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen')),
  price_in numeric(12, 4) not null check (price_in >= 0 and price_in < 100000),
  price_out numeric(12, 4) not null check (price_out >= 0 and price_out < 100000),
  updated_at timestamptz not null default now(),
  primary key (owner, model)
);
alter table ac.prices enable row level security;
revoke all on ac.prices from public, anon, authenticated;

-- Every saved price, read by the page at sign-in.
create function public.ac_prices_get()
returns jsonb
language plpgsql
stable
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or v_uid <> '40d3790a-88d0-44f5-8425-2cedbaa6a147'::uuid then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('model', model, 'provider', provider, 'price_in', price_in,
             'price_out', price_out, 'updated_at', updated_at) order by provider, model)
    from ac.prices where owner = v_uid), '[]'::jsonb);
end;
$$;

-- Save one model's price; saving stamps the time.
create function public.ac_prices_set(p_model text, p_provider text, p_price_in numeric, p_price_out numeric)
returns jsonb
language plpgsql
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
  v_row ac.prices;
begin
  if v_uid is null or v_uid <> '40d3790a-88d0-44f5-8425-2cedbaa6a147'::uuid then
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
create function public.ac_prices_reset(p_model text)
returns void
language plpgsql
security definer
set search_path = ac, public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or v_uid <> '40d3790a-88d0-44f5-8425-2cedbaa6a147'::uuid then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from ac.prices where owner = v_uid and model = p_model;
end;
$$;

revoke all on function public.ac_prices_get() from public, anon;
revoke all on function public.ac_prices_set(text, text, numeric, numeric) from public, anon;
revoke all on function public.ac_prices_reset(text) from public, anon;
grant execute on function public.ac_prices_get() to authenticated;
grant execute on function public.ac_prices_set(text, text, numeric, numeric) to authenticated;
grant execute on function public.ac_prices_reset(text) to authenticated;

commit;
