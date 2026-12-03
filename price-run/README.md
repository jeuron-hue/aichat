# Price run

A scheduled run (Claude Haiku 5.5, 1st and 15th of each month, 0947 hrs Singapore time) keeps the built-in prices of Gary's picked models current and adds newly released models to the picks. Gary asked for it on 03/12/26. It works only through this repo: it never touches Supabase, `ac.prices`, `ac-chat` or any other repo.

How it meets the Prices editor: a price Gary saves in the page wins over the built-in one, unless the run changed that built-in price after he saved it. Then the newer, built-in price applies, and the row's date tooltip says so; Reset clears his saved price. A model's built-in price only carries a date (third item in `PRICES`) once a run has changed it.

## Steps for the run

1. Get the repo: work in `aichat` if it is there, else `git clone https://github.com/jeuron-hue/aichat`. Start from the latest `main` (`git fetch origin main && git checkout -B <branch> origin/main`). Use the branch your session's git instructions name; if they name none, use `price-run/<YYYY-MM-DD>`.
2. Read `PROVIDERS` (the picks), `PRICES` and `PRICE_PAGES` in `index.html`, and `price-run/known-models.json` if it exists.
3. Read each provider's official pricing page, the URL in `PRICE_PAGES`. Use WebFetch (curl is blocked by this environment's proxy). If a page cannot be read, try WebSearch limited to that provider's own domain. Never take a price from any other site. If neither works, mark the provider unread (step 4) and go on.
4. Write `/tmp/found.json`:
   ```json
   {
     "checked": "YYYY-MM-DD (today, Singapore time)",
     "prices": { "<model id>": { "in": 4, "out": 20, "source": "the line on the page you read it from" } },
     "listed": { "anthropic": ["<model id>", "..."], "openai": [], "gemini": [], "deepseek": [], "qwen": [] },
     "unread": { "<provider>": "why the page could not be read" }
   }
   ```
   - `prices`: US$ per million tokens, input and output, for every model in `PROVIDERS` and for every model in `listed` that is not yet in `PRICES`. Which figure to take, as noted in `index.html`: Claude, the base input and output price in Anthropic's model table; ChatGPT, the Standard tier (not Batch, Flex or Priority), and where two figures are given (short and long context) the higher; Gemini, the paid tier, standard (not batch), the first tier (prompts up to 200k tokens); DeepSeek, the standard (peak) rate, cache miss; Qwen, the International (Singapore) deployment, non-thinking mode, first tier.
   - `listed`: the API model ids each page lists for general text chat. Leave out embeddings, image, video, audio, realtime, speech and transcription models, moderation, search-only and computer-use-only models, and specialised variants (coder, vl, omni, math, character, mt, ocr, deep-research). Leave out dated snapshots (an id ending in a date or 4 digits) and `-latest` aliases. A model id is the exact string the API takes, not the marketing name.
   - Leave out of `listed` any provider in `unread`.
5. Run `node price-run/apply.mjs /tmp/found.json --dry` and read its summary. Re-check on the page any price or new model that looks wrong, fix `/tmp/found.json`, and run it again.
6. Run `node price-run/apply.mjs /tmp/found.json`. Keep its output: the summary and the last line, `MERGE=yes` or `MERGE=no: <reasons>`. If it says `nothing to release`, stop and report.
7. Run the checks: `node checks/static.cjs`, `node --experimental-strip-types checks/fn.test.mjs`, `node checks/price-run.test.mjs`, `node checks/ui.test.cjs`. They must all pass. Do not edit a check to make it pass.
8. Commit `index.html`, `CHANGELOG.md` and `price-run/known-models.json` with the subject `Prices checked <dd/mm/yy> (v<version>)`, push, and open a pull request into `main` with the summary as its body (start it with the attribution lines your session instructions give). Assign `jeuron-hue`.
9. Merge it (`gh api -X PUT repos/jeuron-hue/aichat/pulls/<n>/merge -f merge_method=merge`) only if the last line was `MERGE=yes`, every check passed, and the pull request is mergeable. Gary's standing approval of 03/12/26 covers this. Otherwise leave it open and say why in a comment.
10. Report in your final message, in plain words: the version, the pull request link, merged or waiting for Gary and why, each price that changed (old and new), each new model added, and any page that could not be read.

## Never

- Change a default (the first model of a provider), a group default, or remove a pick.
- Change anything outside `index.html`'s `PRICES`, `PROVIDERS` model lists, `PRICES_CHECKED` and `APP_VERSION`, `CHANGELOG.md` and `price-run/known-models.json`. `apply.mjs` makes those edits; do not hand-edit them.
- Write to Supabase or ask for any key.
