# Price run

A scheduled run (Claude Haiku 5.5, 1st and 15th of each month, 0947 hrs Singapore time) keeps the built-in prices of Gary's picked models current and adds newly released models to the picks. Gary asked for it on 03/12/26. It works only through this repo: it never touches Supabase, `ac.prices`, `ac-chat` or any other repo.

How it meets the Prices editor: a price Gary saves in the page wins over the built-in one, unless the run changed that built-in price after he saved it. Then the newer, built-in price applies, and the row's date tooltip says so; Reset clears his saved price. A model's built-in price only carries a date (third item in `PRICES`) once a run has changed it.

## Steps for the run

1. Get the repo: work in `aichat` if it is there, else `git clone https://github.com/jeuron-hue/aichat`. Start from the latest `main` (`git fetch origin main && git checkout -B <branch> origin/main`). Use the branch your session's git instructions name; if they name none, use `price-run/<YYYY-MM-DD>`.
2. Read `PROVIDERS` (the picks), `PRICES` and `PRICE_PAGES` in `index.html`, and `price-run/known-models.json` if it exists.
3. Read the providers' own pages with WebFetch (curl is blocked by this environment's proxy). WebFetch returns only the first 40,000 or so characters verbatim; anything after that comes back as a summary, and summaries have been wrong. Never take a model id or a price from the summary part. Big pricing pages get cut off, so use these smaller pages, which read in full:

   | Provider | Model ids from | Prices from |
   |---|---|---|
   | Claude | https://platform.claude.com/docs/en/models/overview.md ("Latest models" table gives the ids) | the same page, "All models" table, base input and output (match by model name) |
   | ChatGPT | https://developers.openai.com/api/docs/models.md | each model's page, `https://developers.openai.com/api/docs/models/<id>.md`, "Text tokens" table (that table is the Standard tier) |
   | Gemini | https://aistudio.google.com/docs/models and https://aistudio.google.com/docs/choosing-a-model (the index leaves out some Gemini 4 models; the second page lists them) | each model's page, `https://aistudio.google.com/docs/models/<id>`, Standard tab, paid tier; if it has no price, the choosing-a-model table. Where a price changes on a date, take the one in force today |
   | DeepSeek | https://api-docs.deepseek.com/quick_start/pricing/ | the same page, standard (peak) rate, cache miss |
   | Qwen | https://www.alibabacloud.com/help/en/model-studio/newly-released-models (newest first: only the verbatim top part matters, only ids that start with `qwen`, International scope) and https://alibabacloud.com/help/en/model-studio/models | each model's page, `https://www.alibabacloud.com/help/en/model-studio/<id with dots as dashes>.md` (for example `qwen3-8-flash.md`), Singapore tab, non-thinking, first tier; else https://www.alibabacloud.com/help/en/model-studio/model-pricing.md if the row is in its verbatim part |
   | Ergo (provider `amazon`, on Amazon Bedrock) | https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.md and https://aws.amazon.com/products/ergo/ (a newer Ergo has its own model card, linked from the product page). List only the `global.` inference profile ids (for example `global.amazon.ergo-1.0`): from Singapore only those answer | https://aws.amazon.com/products/ergo/pricing/, Global cross-Region inference, Standard tier, input, output, cache read and cache write |
   | Ergo via Vercel (provider `vercel`) | list only `amazon/ergo-1.0` | https://vercel.com/ai-gateway/models/amazon/ergo-1.0 |
   | Grok (provider `grok`, through Vercel AI Gateway) | list only `spacexai/grok-4.7`. A newer Grok is not added by the run: Gary asks for it, and until then it shows under More models | https://vercel.com/ai-gateway/models/grok-4.7, input, output and cache read, at the rate for prompts up to 200K tokens |
   | Unrestricted (provider `unrestricted`) | list only `unrestricted`, `unrestricted-fast`, `deepseek-flash-v1214-unrestricted` and `deepseek-flash-v1214-unrestricted-fast`. A newer one is not added by the run: Gary asks for it | https://unrestricted.gg/pricing, API prices per million tokens: input, output and cache read |

   If a page will not read, try WebSearch limited to that provider's own domains and read what it finds there. Never take a price or id from any other site. If nothing works, mark the provider unread (step 4) and go on.
4. Write `/tmp/found.json`:
   ```json
   {
     "checked": "YYYY-MM-DD (today, Singapore time)",
     "prices": { "<model id>": { "in": 4, "out": 20, "source": "page URL: the line you read it from" } },
     "listed": { "anthropic": ["<model id>", "..."], "openai": [], "gemini": [], "deepseek": [], "qwen": [], "amazon": [], "vercel": ["amazon/ergo-1.0"], "grok": ["spacexai/grok-4.7"], "unrestricted": ["unrestricted", "unrestricted-fast"] },
     "searchFees": { "anthropic": { "fee": 10, "source": "page URL: the line" }, "openai": { "fee": 10, "source": "page URL: the line" }, "gemini": { "fee": 14, "source": "page URL: the line" } },
     "complete": { "anthropic": true, "openai": true, "gemini": false, "deepseek": true, "qwen": true, "amazon": true, "vercel": true, "grok": true, "unrestricted": true },
     "unread": { "<provider>": "why the page could not be read" }
   }
   ```
   - `prices`: US$ per million tokens, input and output, for every model in `PROVIDERS` and for every model in `listed` that is not yet in `PRICES`.
   - Gemini image models (ids ending `-image`, and `gemini-nano-banana-*`, Nano Banana): give a price for each one `listed` or already in `PRICES`, with `out` at the image output rate per million tokens (the "(images)" figure on Gemini's pricing page), not the text rate. `apply.mjs` keeps their prices up to date and never adds them to the picks: they show under More models. `gemini-nano-banana-3` is one of Gary's picks (he asked for it, 18/12/26), and its `out` is the image rate too.
   - Gemini Omni (`gemini-omni-*`, v0.23.0): a video model and one of Gary's picks. Its `out` is the video output rate (US$12 on 19/12/26), and `gemini-omni-1.2-flash:text` holds the text and thinking rate (US$9). Never add other Omni models to the picks.
   - Ergo's cached input (v0.29.1): give `global.amazon.ergo-1.0:cache-read` and `global.amazon.ergo-1.0:cache-write` in `prices` too, each with `in` at the page's cache read or cache write rate and `out` 0. They are prices only: never put them in `listed`. The same goes for Grok's `spacexai/grok-4.7:cache-read` (v0.30.0) and Unrestricted's `<model>:cache-read` (v0.50.0).
   - `searchFees` (v0.32.0): the web search fee in US$ per 1,000 searches, for the Fact-checker's web search. Claude: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool.md ("Usage and pricing"). ChatGPT: https://developers.openai.com/api/docs/pricing.md (built-in tools, web search for reasoning models). Gemini: https://ai.google.dev/gemini-api/docs/pricing (Grounding with Google Search, Gemini 3 and newer: the fee after the free monthly allowance). Leave a provider out if its page could not be read: the fee and its date then stay as they were.
   - `listed`: the API model ids the "Model ids from" pages list for general text chat. List every one you read, old ones too: `apply.mjs` works out which are new against `price-run/known-models.json` and skips snapshots, `-latest` aliases, other makers' models and non-chat models (embedding, other image models, audio, live, speech, coder, vl, omni and the like; Gemini `-image` models are listed but only priced, see `prices`) itself. A model id is the exact string the API takes, not the marketing name.
   - `complete`: true only if you read every "Model ids from" page for that provider verbatim to its end (for Qwen's newly-released page: to entries at least a month old).
   - Leave out of `listed` any provider in `unread`.
5. Run `node price-run/apply.mjs /tmp/found.json --dry` and read its summary. Re-check on the page any price or new model that looks wrong, fix `/tmp/found.json`, and run it again.
6. Run `node price-run/apply.mjs /tmp/found.json`. Keep its output: the summary and the last line, `MERGE=yes` or `MERGE=no: <reasons>`. If it says `nothing to release`, stop and report.
7. Run the checks: `node checks/static.cjs`, `node --experimental-strip-types checks/fn.test.mjs`, `node checks/price-run.test.mjs`, `node checks/ui.test.cjs`, `node checks/modes.test.cjs`. They must all pass. Do not edit a check to make it pass.
8. Commit `index.html`, `CHANGELOG.md` and `price-run/known-models.json` with the subject `Prices checked <dd/mm/yy> (v<version>)`, push, and open a pull request into `main` with the summary as its body (start it with the attribution lines your session instructions give). Assign `jeuron-hue`.
9. Merge it (`gh api -X PUT repos/jeuron-hue/aichat/pulls/<n>/merge -f merge_method=merge`) only if the last line was `MERGE=yes`, every check passed, and the pull request is mergeable. Gary's standing approval of 03/12/26 covers this. Otherwise leave it open and say why in a comment.
10. Report in your final message, in plain words: the version, the pull request link, merged or waiting for Gary and why, each price that changed (old and new), each new model added, and any page that could not be read.

## Never

- Change a default (the first model of a provider), a group default, or remove a pick.
- Change anything outside `index.html`'s `PRICES`, `PROVIDERS` model lists, `PRICES_CHECKED`, `SEARCH_FEE`, `SEARCH_CHECKED` and `APP_VERSION`, `CHANGELOG.md` and `price-run/known-models.json`. `apply.mjs` makes those edits; do not hand-edit them.
- Write to Supabase or ask for any key.
