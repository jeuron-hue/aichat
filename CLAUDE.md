# CLAUDE.md: aichat

## What this is

Gary's multi-model API chat: one web page, opened in Chrome from any PC, with two screens behind an "AI chat | Group chat" toggle in the header. Both stay alive when he switches.

- **AI chat:** he chats with an AI he picks (Claude, ChatGPT, Gemini, DeepSeek, Qwen) through their APIs. He can call in a second AI (two at most), in one of two modes: side by side (both answer each message on their own) or relay (AI 2 answers after AI 1 and responds to it; "Another round" lets them go on).
- **Group chat** (v0.8.0, Gary's merge decision of 03/12/26): up to 3 AIs take turns in rounds about a group notice, and Gary can jump in. It runs in the page through `ac-chat`, like AI chat. The local group chat server it replaces (E:\claude creations\ai-group-chat) stays on Gary's PC as a backup until he retires it: never delete it from here.

## Hard rules

1. **No chat text saved.** The chat lives in page memory only. No chat text in localStorage, sessionStorage, IndexedDB, cookies or any server table. The only things stored server-side are the usage meter's token counts (rule 6) and the prices Gary sets (`ac.prices`, rule 6); neither holds chat text. Attachments (photos, PDFs, text files) and the context follow the same rule: page memory only, passed through `ac-chat` to the provider, never kept. Closing or reloading the tab ends the chat. The one way chat text leaves the page is Save chat, a Markdown download Gary starts himself (Gary, 03/12/26). The browser keeps only the theme, the last AI picks and the group setup (`ac-group`: group name, members, rounds, max characters, My name; never the group notice or any message). The group notice, like Instructions, stays in the tab. The sign-in session sits in sessionStorage, so closing the tab signs out.
2. **Keys never in the browser.** Every call goes through the Edge Function `ac-chat`, which reads the provider keys from Supabase secrets. No API key in any file in this repo; `checks/static.cjs` fails on key-shaped strings.
3. **Home: the travelboard Supabase project** (ref `nnnnonspfljdkrxstslw`), by Gary's decision of 02/12/26 (the free org is at its 2-project limit). This is a stated exception to travelboard's own-project rule. Keep everything prefixed: function `ac-chat`, secrets `AC_ANTHROPIC_API_KEY`, `AC_OPENAI_API_KEY`, `AC_GEMINI_API_KEY`, `AC_DEEPSEEK_API_KEY`, `AC_QWEN_API_KEY`. Database objects only under `ac`: schema `ac`, functions `public.ac_*`, migrations in `supabase/migrations/` (numbered, applied with the Supabase connector, each recorded in CHANGELOG). No change to anything travelboard owns; travelboard's CLAUDE.md lists these as guests. Never touch the weatherboard project.
4. **Only Gary.** Sign-in is travelboard's Supabase Auth; `ac-chat` admits only Gary's user id (`ALLOWED_USERS`), not Eric's. verify_jwt stays on.
5. **Gary enters keys himself** in the Supabase dashboard (README.md has the steps). Never ask him to paste a key into chat.
6. **Usage meter** (Gary, 03/12/26: running totals kept in Supabase). `ac-chat` writes one row per reply to `ac.usage` through `public.ac_usage_add`, as the caller (it forwards the caller's JWT; no service key): provider, model, tokens in and out, and whether they are estimated (4 characters a token when the provider gave no count). The page reads month totals through `public.ac_usage_summary`. Both functions admit only Gary. Costs are never stored: the page works them out from the current prices, so a corrected price fixes past totals too. Prices (Gary, 03/12/26, v0.7.0): `PRICES` in index.html holds the built-in defaults (US$ per million tokens, with the date noted); a row Gary saves in the page's Prices editor goes to `ac.prices` (migration 0002) through `public.ac_prices_set` and overrides the default for that model, unless the price run changed that default after he saved it (v0.8.1: the newer price wins); `public.ac_prices_reset` deletes it; the page reads them at sign-in through `public.ac_prices_get`. All three admit only Gary. A price over 45 days old is flagged in amber. Label every cost an estimate and point to the providers' billing pages.

## Files

- `index.html`: the whole page (markup, styles, script inline). Opens with a SOURCE OF RECORD comment pointing to CHANGELOG.md.
- `vendor/`: supabase-js, marked, DOMPurify, pinned and served from this repo.
- `supabase/functions/ac-chat/index.ts`: source of record for the deployed function. Deploy with the Supabase connector, verify_jwt true.
- `price-run/`: the fortnightly scheduled price run (Gary, 03/12/26). `README.md` is the run's procedure, `apply.mjs` makes its edits (dated prices in `PRICES`, new models appended to the picks in `PROVIDERS`, `PRICES_CHECKED`, patch bump, CHANGELOG entry), `known-models.json` lists every model id each provider has listed so far. Tested by `checks/price-run.test.mjs`.
- `checks/static.cjs`: static gate. `checks/fn.test.mjs`: the function in Node with Deno shimmed and every provider mocked (`node --experimental-strip-types checks/fn.test.mjs`). `checks/ui.test.cjs`: the page in headless Chromium against a mock function.

## Conventions

- Look: Gary's redesign brief and design canvas of 03/12/26 (v0.6.0), over the Lab Book design system, Core 1: tokens on `:root`, light and dark, one theme button cycling Auto / Light / Dark; three close surfaces (canvas, header row 1, header row 2), no grid; cyan only for Send, links, edit actions and focus; Source Sans 3 for the interface, IBM Plex Mono for technical readouts. Each AI has a colour tile: AI 1 amber `--ai1`, AI 2 violet `--ai2` (green `--ai3` kept for the group chat). Header row 1 holds the controls for the whole chat, row 2 the AI chips. The composer floats, as wide as the transcript.
- Group chat: the turn loop, prompts (`gPrompt`, from server.js `buildPrompt`), `[pass]`, Max characters and each member's history trimming came from the local server of 03/12/26. Members get no `FILE_RULE` and show no file cards. Gary's attachments go to each member once, by its vision rules (`takes`). A member that fails with no credit, no key or a missing model sits out the rest of the run (Resume tries again). Download chat on that screen writes the old server's Markdown format.
- Dates dd/mm/yy, times 24-hour with hrs, no em dashes in UI copy.
- Models: Gary's picks per provider in `PROVIDERS` in index.html (03/12/26), the first being the default; only these show in the model list. The page loads each provider's live list through `ac-chat` (action `models`); the price run appends newly released models to the picks (never changing the first); every other model sits folded under "More models ▸" (a second list that opens when picked), and a pick the provider no longer lists is marked. "Other model id" takes any id.
- Provider calls: Claude Messages API; Gemini `streamGenerateContent?alt=sse`; ChatGPT, DeepSeek and Qwen (Singapore endpoint `dashscope-intl`) through the OpenAI chat-completions format. Replies stream to the page as newline-delimited JSON.

## Versions and changes
The same rule runs in every app repo (retouch, filter, travelboard, icantell, aichat), agreed with Gary 30/10/26. The full method is in the version-release skill.
- Numbers run x.y.z. Patch (z): a fix or retuning, nothing new to learn. Minor (y): something new Gary can do, a finished module, or a visible redesign; the patch goes back to 0. Major (x): 1.0.0 only when Gary declares the app finished after real use; after that x moves only when something old stops working (saved data, a file format). Until then the app stays on 0.x.
- One version per release. A release is any change to the app that reaches main. Docs-only and test-only work carries no bump and is listed in the next version's entry. A work-in-progress checkpoint does not bump the version; the bump goes in the commit that completes the release.
- The bump changes APP_VERSION in index.html (the header line reads it), in the release commit, and the commit subject ends with (vX.Y.Z). There is no service worker.
- CHANGELOG.md gets the version's entry in the same commit, at the top (newest first): a heading `## vX.Y.Z, dd/mm/yy HHMM hrs`, optionally followed by `, <phase>`, giving the date and time the release commit is made, in Singapore time; then one or more `- ` lines saying what changed, in plain words.
- checks/static.cjs fails if a heading lacks the version, date or time, the newest entry is not the current version, versions or times are out of order, or an entry has no change line.
- Each release is built on its own branch and merged through a pull request (Claude merges once all checks pass, by Gary's standing go-ahead of 03/12/26); GitHub deletes the branch when the pull request is merged. Releases are tagged vX.Y.Z on their commit in main from the rig, in a batch when Gary asks (version-release skill, section 2). A build session stops at the merge.
- A change to `ac-chat` is deployed when its release merges, and the deployed version is noted in the CHANGELOG entry.

## Deploy

GitHub Pages from `main`, repo root: https://jeuron-hue.github.io/aichat/. `ac-chat` allows that origin and localhost only (CORS).

## Reporting

Short. What was built, what passed, what Gary needs to do.
