-- aichat migration 0005 (v0.14.0, 05/12/26): Ergo through Vercel AI Gateway is a seventh AI
-- route (Gary, 05/12/26, after AWS held Bedrock for the account). Its provider name in the page
-- and ac-chat is 'vercel'. This widens the provider check on ac.usage and ac.prices to take it,
-- so Ergo's token counts and any price Gary saves for it can be stored. Lives in the travelboard
-- project as a guest (aichat CLAUDE.md rule 3). Creates nothing, deletes no rows, grants nothing:
-- it replaces two check constraints.
begin;

alter table ac.usage drop constraint usage_provider_check;
alter table ac.usage add constraint usage_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon', 'vercel'));

alter table ac.prices drop constraint prices_provider_check;
alter table ac.prices add constraint prices_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon', 'vercel'));

commit;
