-- aichat migration 0001: usage meter (Gary, 03/12/26: running totals kept in Supabase).
-- Lives in the travelboard project as a guest (aichat CLAUDE.md rule 3). Creates only:
-- schema ac, table ac.usage, functions public.ac_usage_add and public.ac_usage_summary.
-- Numbers only: provider, model, token counts, time. Never any chat text.
-- ac.usage gets no grants to anon or authenticated; it is reached only through the two
-- SECURITY DEFINER functions, which admit only Gary's user id.
begin;

create schema ac;
revoke all on schema ac from public, anon, authenticated;

create table ac.usage (
  id bigint generated always as identity primary key,
  owner uuid not null,
  at timestamptz not null default now(),
  provider text not null check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen')),
  model text not null check (length(model) between 1 and 100),
  tokens_in integer not null check (tokens_in >= 0),
  tokens_out integer not null check (tokens_out >= 0),
  estimated boolean not null default false -- true when the provider gave no count (Stop, failure)
);
create index usage_owner_at on ac.usage (owner, at);
alter table ac.usage enable row level security;
revoke all on ac.usage from public, anon, authenticated;

-- One row per AI reply, written by the ac-chat Edge Function with the caller's own JWT.
create function public.ac_usage_add(p_provider text, p_model text, p_in integer, p_out integer, p_estimated boolean default false)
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
  insert into ac.usage (owner, provider, model, tokens_in, tokens_out, estimated)
  values (v_uid, p_provider, p_model, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), coalesce(p_estimated, false));
end;
$$;

-- Totals by provider and model since p_from (the page sends the start of the month in
-- Singapore time).
create function public.ac_usage_summary(p_from timestamptz)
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
    select jsonb_agg(jsonb_build_object('provider', provider, 'model', model, 'calls', calls,
             'tokens_in', tin, 'tokens_out', tout, 'estimated_calls', est) order by provider, model)
    from (select provider, model, count(*) as calls, sum(tokens_in) as tin, sum(tokens_out) as tout,
                 count(*) filter (where estimated) as est
          from ac.usage where owner = v_uid and at >= p_from
          group by provider, model) x), '[]'::jsonb);
end;
$$;

revoke all on function public.ac_usage_add(text, text, integer, integer, boolean) from public, anon;
revoke all on function public.ac_usage_summary(timestamptz) from public, anon;
grant execute on function public.ac_usage_add(text, text, integer, integer, boolean) to authenticated;
grant execute on function public.ac_usage_summary(timestamptz) to authenticated;

commit;
