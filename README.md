# AI chat

Chat with Claude, ChatGPT, Gemini, DeepSeek or Qwen through their APIs, from Chrome on any PC: https://jeuron-hue.github.io/aichat/

Sign in with your travelboard login. Nothing you or the AIs write is saved: the chat ends when you close or reload the tab, and closing the tab signs you out.

## Usage and cost

The Usage button shows what this chat and this month have cost so far, per AI and model, in tokens and estimated US$. Each reply also shows its own tokens and cost. Only token counts are kept (in Supabase, for the month totals); the dollar figures are worked out from list prices noted in the page, so treat them as estimates. The provider's own billing page shows the real charge.

## Putting in your API keys (once per provider)

Your ChatGPT and Google AI Plus subscriptions do not cover API use. Each provider bills API calls separately, so each needs billing or prepaid credit set up on its developer site.

1. Make a key on the provider's developer site:
   - Claude: console.anthropic.com, Settings, API keys, Create key.
   - ChatGPT: platform.openai.com/api-keys, Create new secret key. Add credit under Settings, Billing.
   - Gemini: aistudio.google.com/apikey, Create API key. Turn on billing for the key's Google Cloud project for more than the free tier.
   - DeepSeek: platform.deepseek.com/api_keys, Create new API key. Top up under Top up.
   - Qwen: Alibaba Cloud Model Studio, international site (modelstudio.console.alibabacloud.com), region Singapore, API Key, Create API key. A key from the China (Beijing) region will not work.
2. Copy the key. Do not paste it into any chat.
3. Open https://supabase.com/dashboard/project/nnnnonspfljdkrxstslw/functions/secrets (the travelboard project, Edge Functions, Secrets).
4. Add a secret with the name below and the key as its value, then Save:

| Provider | Secret name |
|---|---|
| Claude | `AC_ANTHROPIC_API_KEY` |
| ChatGPT | `AC_OPENAI_API_KEY` |
| Gemini | `AC_GEMINI_API_KEY` |
| DeepSeek | `AC_DEEPSEEK_API_KEY` |
| Qwen | `AC_QWEN_API_KEY` |

5. Reload the chat page. The model list for that provider now comes from the provider itself.

To change or revoke a key, edit or delete the secret, and revoke the old key on the provider's site.

## How it works

The page (index.html, on GitHub Pages) never sees a key. It sends each message, with the chat so far, to the Edge Function `ac-chat` in the travelboard Supabase project. The function checks you are signed in as Gary, adds the key from its secret, calls the provider and streams the answer back. It stores nothing. See CLAUDE.md for the rules and CHANGELOG.md for the history.
