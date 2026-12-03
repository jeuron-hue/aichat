-- aichat migration 0004 (v0.12.0, 03/12/26): Amazon Ergo, through Amazon Bedrock, is the sixth
-- AI (Gary, 03/12/26). Its provider name in the page and ac-chat is 'amazon'. This widens the
-- provider check on ac.usage and ac.prices to take it, so Ergo's token counts and any price
-- Gary saves for it can be stored. Lives in the travelboard project as a guest (aichat CLAUDE.md
-- rule 3). Creates nothing, deletes no rows, grants nothing: it replaces two check constraints.
begin;

alter table ac.usage drop constraint usage_provider_check;
alter table ac.usage add constraint usage_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon'));

alter table ac.prices drop constraint prices_provider_check;
alter table ac.prices add constraint prices_provider_check
  check (provider in ('anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon'));

commit;
