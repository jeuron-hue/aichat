# AI chat

Chat with Claude, ChatGPT, Gemini, DeepSeek, Qwen or Ergo through their APIs, from Chrome on any PC: https://jeuron-hue.github.io/aichat/

Sign in with your aichat login: type gary or eric (the page adds the rest of the address) and your password. Your travelboard login does not work here. aichat keeps no copy of your chats: a chat ends when you close or reload the tab, and closing the tab signs you out. The AI companies receive what you send and have their own rules on keeping it: see [Privacy](#privacy-who-keeps-what). Nothing is remembered either: close the window and the next visit starts with the default AIs, theme and group setup, which suits a public PC.

To change your password, press Password (on a phone, ⋯ then Change password), type the current one and the new one twice. Your chats stay open.

## Privacy: who keeps what

**aichat itself keeps no copy of your chats.** Its database holds token counts (who, when, which AI, how many tokens) and prices, never text. The hosting company, Supabase, logs that a call was made, with IP address, city and browser, and says that it does not log what was in it.

**Copies on your own device are made only when you press a button, and aichat cannot clear them.** Copy puts the text on the device's clipboard. Save .md, Download and Download chat leave a file. Closing the tab removes neither. A PC or phone can also be set to keep a clipboard history or to share it with your other devices, so on a shared PC copy something else afterwards, clear the clipboard history and delete the file.

**The AI companies receive what you send** (the chat so far, Instructions or the group notice, photos, PDFs and text files) and write the reply. Each has its own rules for keeping it. This is what their pages said on 30/12/26 for the way aichat calls them:

| AI | What is kept, and for how long | Used for training? |
|---|---|---|
| Claude | Messages and replies, deleted within 30 days; up to 2 years if flagged as breaking the rules ([Anthropic](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)) | No, by default ([Anthropic](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)) |
| ChatGPT | Misuse logs that may hold messages and replies, up to 30 days. A reply with room for more than 4,000 tokens is also held for about 10 minutes, so that it can finish ([OpenAI](https://developers.openai.com/api/docs/guides/your-data)) | No, unless the account opts in |
| Gemini | Messages, added context and replies, 55 days, to watch for misuse ([Google](https://ai.google.dev/gemini-api/docs/usage-policies)). With web search also 30 days for the search service | No, on the paid tier. On the free tier yes, and people may read it ([Google](https://ai.google.dev/gemini-api/terms)) |
| Gemini Omni (videos) | The same, plus a stored copy of the request and the video, 55 days on the paid tier. Google makes videos only for calls it stores ([Google](https://ai.google.dev/gemini-api/docs/interactions-overview)) | The same |
| Qwen | Messages and replies, up to 30 days; up to 2 years if its content check blocked them ([Alibaba Cloud](https://www.alibabacloud.com/help/en/model-studio/data-retention-policy)) | No ([Alibaba Cloud](https://help.aliyun.com/en/model-studio/privacy-notice)) |
| **DeepSeek** | **No time limit**: what you send is kept for as long as the account exists, in China ([DeepSeek](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html)) | **It may be**, with names and the like removed, unless "Improve the model for everyone" is off in the DeepSeek account ([terms, 4.3](https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html)). They do not say how that switch works for API calls |
| Ergo (Amazon Bedrock) | Nothing: Amazon's page for Ergo says it runs "with Zero Data Retention (ZDR)" ([AWS](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html)), and its list of models whose text it keeps does not name Ergo ([AWS](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)). Its prompt cache reuses the input for up to 30 minutes. aichat uses the global route, so an Amazon data centre in any country may handle a message | No ([AWS](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html)) |
| Grok (through Vercel) | Vercel keeps no text. SpaceXAI, the usual host, keeps messages and replies for 30 days ([SpaceXAI](https://docs.x.ai/developers/faq/security)). Google or Amazon can also be the host | No |

- Any of them may keep something longer when the law asks for it or when it is flagged as misuse.
- These are the companies' own words. aichat cannot check them.
- ChatGPT's opt-in and DeepSeek's switch are settings in Gary's accounts there; they were not checked.
- DeepSeek shows a warning wherever you pick it: AI 1, AI 2 or a group member.
- Ergo via Vercel was taken out on 30/12/26 (v0.55.0). Vercel could pass the text to 5 hosts, and two of them, Inference.net and Boundless, had made no promise about keeping it or training on it ([list](https://vercel.com/ai-gateway/models/amazon/ergo-1.0)). What was sent that way before (5 replies, the last on 08/12/26) falls under the rules of the host that took it, and aichat does not know which one that was.
- The rules change. When you add an AI or a route, or a company changes its rules, update this table, its date and the line on the empty chat.

## Usage and cost

The Usage button shows what this chat and this month have cost so far, per AI and model, in tokens and estimated US$. Above the table, "By person" shows Gary's month, Eric's and the total; both of you see the same figures, and the button shows the total. Each reply also shows its own tokens and cost. aichat keeps only token counts (in Supabase, for the month totals); the dollar figures are worked out from the prices in Prices, so treat them as estimates. The provider's own billing page shows the real charge.

### Keeping prices current

API prices change, so the usage panel has a Prices section below the table: one row per model, with its input and output price in US$ per million tokens, the date it was set, and a link to that provider's pricing page.

1. Open the usage panel (the Usage button, or Usage in the ⋯ menu on a phone) and scroll to Prices. Find a model by typing part of its name.
2. Check the price on the provider's page (Pricing link), type the input and output figures, and press Save (or Enter). Saving stamps today's date and every total, this month's included, follows at once. Use 0 for a free model; it shows as "free".
3. Reset to default removes your price, so the list price built into the page applies again.

Models with no price at all sit at the top, marked "no price". A price over 45 days old shows in amber. The usage panel says "Prices as of" the oldest price behind this month's models; when that is over 45 days old it says so, and the Usage button (or the ⋯ menu on a phone) gets an amber dot until you update the prices.

Your prices are kept in Supabase (table `ac.prices`), so they follow you to any PC. They are prices only, never chat text. Only Gary can save or reset a price; Eric sees the same list read-only.

## Putting in your API keys (once per provider)

Your ChatGPT and Google AI Plus subscriptions do not cover API use. Each provider bills API calls separately, so each needs billing or prepaid credit set up on its developer site.

1. Make a key on the provider's developer site:
   - Claude: console.anthropic.com, Settings, API keys, Create key.
   - ChatGPT: platform.openai.com/api-keys, Create new secret key. Add credit under Settings, Billing.
   - Gemini: aistudio.google.com/apikey, Create API key. Turn on billing for the key's Google Cloud project for more than the free tier.
   - DeepSeek: platform.deepseek.com/api_keys, Create new API key. Top up under Top up.
   - Qwen: Alibaba Cloud Model Studio, international site (modelstudio.console.alibabacloud.com), region Singapore, API Key, Create API key. A key from the China (Beijing) region will not work.
   - Ergo (Amazon, on Amazon Bedrock): an IAM user's access key. The AWS free plan blocks Bedrock API keys (an account rule denies `bedrock:CallWithBearerToken`), so a key from Bedrock's own API keys page is refused there. Make the access key like this:
     1. AWS Console, search "IAM", open IAM. Policies, Create policy, JSON tab, paste the policy below, Next, name it `aichat-ergo`, Create policy.
     2. Users, Create user, name `aichat-ergo`, no console access, Next. Attach policies directly, tick `aichat-ergo`, Next, Create user.
     3. Open the user, Security credentials, Create access key, pick "Application running outside AWS", Next, Create access key. Copy the Access key ID and the Secret access key (shown once).
     4. In the secret below, put the two joined by a colon: `<Access key ID>:<Secret access key>`. A space or new line between them works too. If Ergo says the key is not usable, its message says which part is missing.

     ```json
     {
       "Version": "2012-10-17",
       "Statement": [
         { "Effect": "Allow", "Action": ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
           "Resource": ["arn:aws:bedrock:*:*:inference-profile/*amazon.ergo*", "arn:aws:bedrock:*::foundation-model/amazon.ergo*", "arn:aws:bedrock:::foundation-model/amazon.ergo*"] },
         { "Effect": "Allow", "Action": "bedrock:ListInferenceProfiles", "Resource": "*" }
       ]
     }
     ```
     ac-chat signs each call with the access key (AWS Signature Version 4) and calls Bedrock's ConverseStream in us-east-1 (an AWS Free plan account's rules allow us-east-1 and us-west-2) with the `global.amazon.ergo-1.0` inference profile. A Bedrock API key in the same secret still works on an account that allows API keys. Ergo runs only through a cross-Region inference profile. AWS refuses those (Bedrock answers "Operation not allowed") on the Free plan, and on a Paid plan account made with AWS's new sign-up until "Activate advanced features" is turned on (Settings, Projects; it cannot be undone and removes the project spend limit). Credits are used before the card; set a monthly spend limit under Billing, Cost by project.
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
| Ergo (on AWS Bedrock) | `AC_BEDROCK_API_KEY` |
| Grok (through Vercel) | `AC_VERCEL_API_KEY` |

5. Reload the chat page. The model list for that provider now comes from the provider itself.

To change or revoke a key, edit or delete the secret, and revoke the old key on the provider's site.

### Grok (v0.30.0)

Grok 4.7 (`spacexai/grok-4.7`) runs through Vercel AI Gateway, with the key in `AC_VERCEL_API_KEY`: in the Vercel dashboard open AI Gateway, then API Keys, create a key with a monthly budget, copy it straight away (Vercel shows it once, and it goes in no chat), and save it as that Supabase secret. Vercel stops requests with HTTP 402 once the budget is reached; the request that crosses it still completes. Its page: https://vercel.com/ai-gateway/models/grok-4.7 (US$2 in, US$6 out and US$0.50 cached input per million tokens; xAI charges double for a prompt of 200,000 tokens or more). It runs only on bought Vercel credit, not on the free monthly credit: in the Vercel dashboard open AI Gateway and click the balance at the top right to add some.


## Files, photos and camera

File, Photo and Camera (above the message box) attach things to your next message: photos (shrunk to 1568 px on the long edge), PDFs up to 8 MB, and plain-text files (.txt, .md, .csv, code). Word and Excel files: save as PDF first. On a phone, Camera opens the phone's camera; on a PC it uses the webcam.

| AI | Photos | PDFs | Text files |
|---|---|---|---|
| Claude, ChatGPT, Gemini | yes | yes | yes |
| Qwen | vision models only (qwen-vl and the like) | no | yes |
| DeepSeek | deepseek-flash only | no | yes |
| Ergo | no | no | yes |

When an AI cannot see something, the page says so before you send and under its reply, and the AI is told what was attached. Attachments live in the page only, like the chat: they go through ac-chat to the AI, and aichat keeps no copy. The AI companies may: see [Privacy](#privacy-who-keeps-what). They are sent again with each later message of the chat (the AIs keep no memory between calls), so a long chat with big photos costs more tokens.

## Instructions and Download chat

Instructions (called Context before v0.6.0): type background, or load a .md file, and every AI in the chat reads it before your messages (as its system text), for the whole chat. The button reads "Instructions · on" and one line of it shows at the top of the chat. It stays until you clear it or close the tab; New chat keeps it.

Download chat offers two formats (on a phone: ⋯, then Download chat (.md) or (PDF)):

- **Markdown (.md)** downloads the whole chat, instructions included, as a text file.
- **PDF** opens Chrome's print window on a laid-out copy: AI names in their colours, the replies as formatted text, photos and images included. Set Destination to **Save as PDF** and press Save. On a shared PC, check the Destination before you press it, so it does not go to a printer.

Both are made in the browser; nothing is sent anywhere.

## Group chat

Click **Group chat** in the header (the title is a toggle). Both screens keep their chats when you switch, and while the group runs in the background the Group chat half shows a green dot and the round.

1. Press **Set up** (on a phone, tap the row of tiles). Name the group, pick up to 8 members, 10 in Debate team (name, provider, model, an optional persona), and set Rounds, Max characters and My name. Changes apply from the next speaker, and each AI is told what changed. The setup lasts while the tab is open.
2. Press **Group notice** in the header and type the topic and ground rules. It stays in this tab only.
3. Press **Start** in the status bar. The AIs take turns, one message each per round; an AI can pass. **Pause** stops after the current speaker, and **Resume** carries on. When the rounds are done, "N more rounds" adds another set.
4. Type at any time to jump in. Your message, with any files or photos, goes in before the next speaker. Each AI sees a photo or PDF once, if its model can read it.

If an AI runs out of credit (or has no key, or its model is gone), it says so once and sits out the rest of the run, and its chip says "Out of credit". Resume tries it again. Each round's divider shows its tokens and cost, and Set up shows each member's running cost. Download chat saves the group transcript as Markdown or PDF; New chat clears only the screen you are on.

### Roles (v0.32.0)

A role is a setting on one AI: open it in Set up and pick from **Role**. No role is the default. The mode decides how the room runs; a role decides how that one AI thinks.

- **Steelman** makes the best case for the view the others dismiss. **Steelman swap** states another AI's position at its strongest before its own. **Devil's advocate** argues the opposite of the room.
- **Fact-checker** checks logic, sums, contradictions and unsupported claims. Without web search it marks each one "looks wrong", "can't confirm" or "no problem seen", from what it knows. Any AI can do this.
- **Search the web** is a tick box under Fact-checker, off unless you tick it, on Claude, ChatGPT and Gemini Helium: at most 3 searches a turn, US$0.01 each plus the pages it reads as tokens in. Gemini Helium is only asked for 3, because Google has no way to limit it, and costs US$0.014 a search at full price (5,000 a month are free). Its sources show under the reply, and the status bar names the search fee and the page tokens in the session spend. Claude needs web search allowed in the Claude Console.
- **Summariser** takes normal turns, then makes one extra call when the run ends: what is agreed, what is still open. One per chat.
- **Rotate roles each round** moves the first three among the AIs. In Critic mode the critic has no role while it holds the seat.

### Debate team (v0.33.0)

Pick **Debate team** under Mode. Two teams of 2 to 4 AIs argue one topic: the FOR team says yes to it, the AGAINST team no. A judge speaks once at the end and must name a winner. It needs at least 5 AIs and takes up to 10.

- **Topic:** write one statement in Set up, or leave it empty and send it as your first message. aichat keeps no copy of it.
- **Seats:** automatic, or picked per AI in Set up. The automatic judge comes from a maker on neither team where there is one, and Set up says when there is none. A Fact-checker may take one neutral seat and speaks last in each round; no other roles.
- **Sides:** as picked in Seats; a coin toss that keeps Team 1 and Team 2 together; or the AIs shuffled one by one. The draw is made when the debate starts. A separate coin toss, in every debate, picks the side that opens. Both results stand first in the chat and in Download chat.
- The teams alternate strictly, across rounds too, so the side that does not open has the last word before the judge. With uneven teams the smaller team's AIs speak more often: 2 against 3 is 6 calls a round. 3 rounds to start with, kept apart from the other modes' number. Topic and seats stay fixed until New chat.
- The judge's call counts in the call cap: 5 AIs for 3 rounds is 13 calls, 10 AIs is 28. "More rounds" continues the debate and brings a new verdict.
- **The judge** follows what your message or the group notice asks of it. Its standard list (best argument of each team, the deciding point, about 200 words) counts only where you said nothing.
- **You are not in the room.** The AIs are not told that a person is there and never get your name. Your first message goes in as the Topic, later ones as "Added to the topic". For a clean start press New chat first: what AIs said to you in another mode of the same chat stays in the chat.
- The Final rewrite and the critic settings are greyed out here.

### You are not in the room (v0.41.0)

In Debate team, Pre-mortem, Jury, Relay and Verify the AIs are not told that a person is there, and never get your name. Your first message goes in as the Topic, later ones as "Added to the topic"; in Relay they are the Task and "Added to the task". If you switch to one of these modes and only press Start, what you wrote earlier in the chat is the topic (Debate team always needs a topic of its own). For a clean start press New chat first: what AIs said to you in another mode of the same chat stays in the chat. In Open, Critic and Interview you are in the room as before.

### Pre-mortem (v0.34.0)

Pick **Pre-mortem** under Mode and give the plan, in the group notice or as your message. Every AI is told that the plan failed six months from now and says why. Nobody sees the others' reasons until all have answered, so they cannot copy each other. One round, one call per AI. "1 more round" asks for causes nobody has named yet. To talk the reasons over, set Mode to Open: the AIs have them all by then. You are not in the room (see above). Raise Max characters for fuller reasons; 200 is about 25 words. No roles, Final rewrite or critic in this mode.

### Jury (v0.35.0)

Pick **Jury** under Mode and give the question, in the group notice or as your message. It needs at least 3 AIs.

1. Every AI votes, says how sure it is and gives its reason in one sentence, without seeing another vote. You see the votes once all are in (v0.42.0).
2. The tally shows each verdict, who voted for it, how sure each AI was and its reason.
3. Only the AIs in the minority explain in full. With no single leader, everyone who voted explains.
4. If all agree (v0.45.0), the AI with the lowest confidence argues the other side in one more call, labelled "for the other side; it voted ...". It also answers the reason the jurors gave most often, or says that it can't (v0.45.1). The tally stays as voted. This needs at least two votes that could be read, all for the same verdict. With a tie for lowest, it is the first of them in Set up; a confidence that could not be read is passed over, unless none could be read.

The verdicts are Yes and No. For others, name up to 6 in Set up, with commas between them. A reply that names none of them is shown and not counted, and the tally says whose. The calls are one per AI, plus one per dissenter, or plus one if all agree. No roles, Final rewrite or critic in this mode.

### Relay (v0.36.0)

Pick **Relay** under Mode and say what to write, in the group notice or as your message. It needs at least 3 AIs.

1. The first AI drafts the text.
2. The next ones improve it, one after another.
3. The last one finalises it. Its reply is tagged FINAL VERSION; Copy takes the whole text.

Each AI sees your request and the latest version, nothing earlier. Versions are never cut at Max characters. In Set up, under RELAY, you can pick who drafts and who finalises, and add a Fact-checker, whose notes go to the last step with the version. The calls are one per AI.

To change the result, send a message such as "shorter, please": the steps run again from the latest version. If a step fails, the next one works from the last good version, and the bar says when nothing was finalised. This is not AI chat's relay, where two AIs answer each other.

### Interview (v0.37.0)

Pick **Interview** under Mode and say what it is about, in the group notice or as your message.

1. Each AI asks you one question, and sees what the others have asked.
2. Answer in one message, and they ask the next ones. An AI with nothing left to ask passes.
3. When you have had enough, press **Go** or send "go". Every AI then gives its answer, never cut at Max characters.

"Go" counts when it is the whole message or its last sentence, such as "Budget is 500. Go." The Go button takes whatever is in the message box with it. Go in the middle of a round drops the questions still to come. After that, the AIs answer whatever you send. For a new interview, press New chat or pick Interview again. The calls are one per AI each round. No roles, Final rewrite or critic in this mode.

### Verify (v0.38.0)

Pick **Verify** under Mode and ask your question, in the group notice or as your message. It needs at least 2 AIs.

1. One AI answers in numbered claims: the first member, or the one you pick in Set up under VERIFY.
2. Each of the others checks every claim, one line for each number, and gives it two marks (v0.44.0). **Facts**: "looks wrong", "can't confirm" or "no problem seen". **Point**, whether those facts support what the claim argues: "supported", "not supported" or "no point made". No checker sees another check, and you see them all together once the last one is in (v0.42.0).
3. A table under the checks has a row for each claim and a column for each checker (v0.43.0). Each box holds both marks. "Not checked" means that the mark is missing or is not one of these; aichat never guesses one. The bar names every claim marked "looks wrong", "can't confirm" or "not supported", with the mark and who gave it, the claim that most checkers question first. Anything a checker writes after its last numbered line stands under the table with its name. The table is in Download chat too, and no AI is sent it.

Rules in your question win over the mode's own. The checkers go by its rules and facts first, and by what they know only where it does not limit them. So "use only the facts below" holds for them too.

Press **1 more round** to have the answer corrected and checked again. The AI that answers then reads all the checks; the checkers still see only the answer. Answers and checks are never cut at Max characters. The calls are one per AI each round. If no answer comes back, no check is paid for.

Nobody searches the web unless you allow it. To let a checker search, open that member in Set up and tick **Search the web** (Claude, ChatGPT and Gemini Helium, up to 3 searches a turn, which Google cannot enforce for Gemini, with sources under the reply and the cost in the session spend). This tick is separate from the Fact-checker's. Without it, a check goes by what the AI knows, so "no problem seen" is not proof.

## YouTube videos (v0.11.0)

Paste a YouTube link into your message and Gemini watches the video: ask "walk me through this" as usual. Gemini fetches the video from YouTube itself; aichat downloads and keeps nothing. A line above the message box says who will watch it and about how many tokens a minute of video costs. **Video detail** sets that: Standard (about 5,700 tokens a minute on Gemini 4), Light (one frame every 5 s, about 2,340 a minute, for long videos or talks) or High (sharper frames for small on-screen text, about 18,300 a minute).

- **Watch** (v0.31.0): Whole video is the default. Pick Part of it to set From and To (12:30 or 1:02:30); From alone watches to the end. You pay for that part only. Auto cannot skim a part, so every frame of it is watched: Standard, Light or High. To look at another part, paste the link again.
- Only public videos work: private, unlisted, removed or age-restricted ones fail with a message saying so.
- Gemini watches each video once (v0.11.2). After its reply, later messages and the reply buttons send only the chat text, so follow-up questions do not pay for the video again. Paste the link again in a new message if you want it to look again.
- Claude, ChatGPT, DeepSeek and Qwen cannot watch videos. They get the link as text and are told not to pretend they watched; the reply says so. Call in Claude as AI 2 with "AI 2 replies to AI 1" to have it review Gemini's walkthrough: under the message box, "Ask Claude to reply to Gemini" runs only Claude. Once Claude has replied, "Ask Gemini to reply to Claude" runs only Gemini, and "Another round between the two AIs" runs both.
- In Group chat, each Gemini member watches a shared video once.
- Free tier: Google allows 8 hours of YouTube video a day. If the key is still on the free tier and hits that, the error says so: turn on billing for the key in Google AI Studio.
- Google lists the YouTube feature as a preview, free of charge for now. The usage meter still prices video tokens at the normal input rate, so its figure may be higher than the bill.
- A very long video can take Gemini longer than the 140 s the chat server allows: use Light, or ask about a shorter one.

## Images and other output (v0.10.0)

Some models answer with pictures as well as text, such as Gemini's image models (ids ending `-image`, Nano Banana), listed under More models. Every picture a model returns shows under its reply as a card with its name, size and **Download**, which saves the exact file. In Group chat a member's picture shows in its bubble, and the others are told it posted an image. The pictures live in the page only, like the chat, and go when you press New chat or close the tab: download any you want to keep. Download chat names them in the .md and puts them in the PDF.

The page never drops anything the model was paid for. Reasoning a model returns folds under the reply as "Reasoning (billed as output)". When a model reasoned but sent none of it back, the notice says so with the token count where the provider gives one. Anything else the page cannot show (code a model ran, audio, a tool call) is named in an amber notice: "This reply also returned ..., which the page cannot show. It was billed."

Image models cost more per output token than text models: Gemini 3.1 Flash Image is US$60 a million output tokens, and one picture is about 1,120 tokens (about US$0.07). The cost under each reply counts all output at the image rate, so a mostly-text answer from an image model shows a little high. ChatGPT is different: OpenAI's image guide (read 03/12/26) names two ways to make pictures, its Image API and its Responses API with an image tool. aichat calls the Responses API (v0.13.0) but without the image tool, so gpt-6.2-astra answers in text here; if it ever sends something else back, the notice names it.

## Long replies (v0.53.0, v0.56.0)

Supabase's free plan stops a call after 150 s, so ac-chat ends every call at 140 s. A ChatGPT reply that needs longer now goes on: OpenAI writes it on its own side (background mode), and the page calls ac-chat again for the rest. It is one reply, paid for once. The next call opens before the last one ends, because OpenAI can take over a minute to go on with a reply.

- There is nothing to switch on. Keep the page open and on screen: closing the tab stops the reply, at OpenAI too.
- From about a minute in, the card says that the reply is long, with its cost so far. The hand-over costs nothing; the length does. The amount leaves out attached files and thinking that ChatGPT does not show, so the real cost can be higher.
- "No new text for 20 s: waiting for OpenAI" means the page is still connected and asking. Sometimes the live text cannot be followed any more, and the rest then comes in one piece when it is finished.
- OpenAI says it holds the reply for about 10 minutes, then deletes it. A reply that took 11 minutes to write (30/12/26) was still there at the end, so a longer one is held at least until it is finished. aichat stops a reply after 45 minutes and keeps what had arrived.
- Gemini 4 and Helium also write a long reply over several calls (v0.57.0), in another way. Thinking and answer share one limit, 32,000 tokens (16,000 at Low). Each call writes a stretch, and Google gives a token to go on from. The token stays in the page, and Google says it stores nothing for it. Each call reads the earlier part again, at 5% of the input price when it is in Google's cache.
- A Gemini reply that reaches its limit, or breaks off after the first stretch, has a **Go on** button: up to 16,000 tokens more, with the most it can cost. Go on is a paid call, so it never happens by itself. Group chat has no Go on.
- When an AI spends its whole limit on thinking, the reply says that no answer came. Set Thinking lower and press **Retry**, which starts over and is billed again.
- Claude, DeepSeek, Qwen, Ergo and Grok still have the 140 s limit, and so has Gemini with images, a YouTube video or a web search. What had arrived is kept.
- Gemini Omni videos are made on Google's side, so the limit does not cut them. If the connection breaks while the video comes in, the page fetches it again; it is billed once.

## Thinking (v0.13.0)

Each AI's picker (click its chip) has a **Thinking** list, and so does each member in Group chat's Set up. It lists only the levels that model takes, starting on the provider's own default, marked "(default)". The chip and each reply's footer show the level used. The level lasts for the tab, like the AI picks.

| AI | Levels | Off | Reasoning shown |
|---|---|---|---|
| Claude Opus 5.5, Fable | Low, Medium, High, Extra high, Max | No | A summary |
| Claude Sonnet 5.5, Haiku 5.5 | the same | Yes | A summary |
| ChatGPT (gpt-6) | Low, Medium, High, Extra high | No | A summary (verified OpenAI organisations only) |
| Gemini 3 and 4 | Low, Medium, High (Gemini 3: Low, High), or Model default | No | A summary |
| DeepSeek | Low, High, Max | Yes | The full reasoning text |
| Qwen 3.5 and later, Qwen 4 | Low (2,048-token budget), Medium (8,192), High (no budget) | Yes | The full reasoning text |
| Ergo | Low, Medium, High, Extra high, Max | No | A summary |

- Thinking is billed as output, whether or not you see it. A higher level usually costs more and takes longer. Seeing the summary costs nothing extra.
- The reply room grows with the level (up to 32,000 tokens at Max), because thinking counts against it. A very long think can still hit the chat server's 140 s limit, except with ChatGPT and Gemini 4 or Helium (see Long replies).
- OpenAI gives reasoning summaries only to verified organisations (platform.openai.com, Settings, Organization, Verify). Until then the first ChatGPT reply in a tab says so, Retry goes on without summaries, and each reply names how many reasoning tokens it used.
- A model with no known levels (under More models, or Other model id) shows no list and runs at its own default.
- If a model refuses a level, the reply says so: pick another level and press Retry.

## Files the AI writes

Every AI is told to hand over any file it writes (a .md note, a script, a CSV) as one fenced block labelled with the file name, such as ```` ```notes.md ````. The page shows each one as a file card with its name and size, Copy, and Download, which saves it under that name. Short code examples with an ordinary label such as ```` ```python ```` stay as plain code blocks. Save .md under any reply downloads that reply as a Markdown file. All of it is made in the browser; nothing is kept.

## How it works

The page (index.html, on GitHub Pages) never sees a key. It sends each message, with the chat so far, to the Edge Function `ac-chat` in the travelboard Supabase project. The function checks you are signed in with an aichat login (Gary or Eric), adds the key from its secret, calls the provider and streams the answer back. It stores nothing. See CLAUDE.md for the rules and CHANGELOG.md for the history.
