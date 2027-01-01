# aichat: change history

What changed in each version, newest first. Each heading gives the version, the date and time it was released (Singapore time, 24-hour) and what changed.

## v0.57.2, 01/01/27 1837 hrs
- Prices of the picked models checked against the five providers' pricing pages on 01/01/27 (fortnightly scheduled run).
- New image model priced: gemini-nano-banana-2.1, US$1.5 in, 30 out (image output rate) per million tokens. It shows under More models.
- Gemini Omni and Gemini 3 Pro Image, which the v0.57.1 check could not read, were read on Google's full pricing page: no change. The price run's instructions now name that page.

## v0.57.1, 01/01/27 1831 hrs
- Prices of the picked models checked against the five providers' pricing pages on 01/01/27 (fortnightly scheduled run).
- New image model priced: gemini-3.1-flash-lite-image, US$0.25 in, 30 out (image output rate) per million tokens. It shows under More models.

## v0.57.0, 01/01/27 0540 hrs
- Gemini 4 and Helium get room to finish. A gemini-4-neon reply spent its whole limit of 16,000 tokens on thinking, cost US$0.25 and brought no answer (Gary, 01/01/27). Google counts thinking and answer against one limit, and at that reply's speed a bigger limit alone would have run into the 140 s of one call. Now a long reply is written over several calls that join up on one card, with a limit of 32,000 tokens (16,000 at Low). Google's token for going on stays in the page, and Google says it stores nothing for it.
- The limit is a ceiling: a reply that ends sooner costs what it wrote. At the limit a reply costs about US$0.24 on Helium and Hydrogen, US$0.48 on Neon and US$0.64 on Carbon and Argon, plus the input. Each further call reads the earlier part again, at 5% of the input price when Google has it in its cache.
- When the limit goes on thinking alone, the reply says that no answer came, that it was billed, and what to do. Every AI has this.
- New button on a Gemini reply that was cut off or broke off: Go on. It continues from where Google left it, for up to 16,000 tokens more, and names the most that can cost. Nothing goes on past the limit by itself.
- Retry sends the Thinking level as it is set now. Before, it sent the old one again.
- Group chat: the same for Gemini members, without Go on. A member that only thought now shows its thinking, and its cost counts in the session. A reply cut off at the length limit says so.
- Gemini with a YouTube video, a web search or images, and the other AIs, keep their limits. If Google refuses to go on, the reply says so and the tab goes back to single calls.
- Tested with fake replies only: not tried on a real long Gemini reply yet. ac-chat is deployed with this release.

## v0.56.1, 30/12/26 2053 hrs
- Alt+Enter in the message box adds a new line at the cursor, like Shift+Enter (Gary, 30/12/26). Until now it sent the message. It works in AI chat and Group chat, and Ctrl+Z takes it back. Enter still sends.
- The line under the box names both keys.
- A long draft no longer jumps back to its top while the box resizes.

## v0.56.0, 30/12/26 0744 hrs
- Long ChatGPT replies should pause less (Gary, 30/12/26: "The stream stops for up to a minute at some points but resumes"). After each hand-over OpenAI took longer to go on: 38, 69, 86, 94, then 102 s in Gary's 11-minute reply. The next call now opens while the one before still streams, so the wait passes in the background. Not tried on a real long reply yet. Past about 10 minutes some pauses may stay.
- From the first hand-over, about a minute in, a line says that the reply is long and costs more the longer it gets, with the cost so far and how to stop it (Gary, 30/12/26). In Group chat it stands under the typing dots. The amount is "at least about": attached files and thinking that ChatGPT keeps to itself are not in it.
- When no new text comes for more than 8 s, that line counts the seconds and says it is waiting for OpenAI.
- aichat stops a long reply after 45 minutes instead of 15. At the speed of Gary's reply, one with the most reply room would not have fitted in 15.
- A call that breaks off in a long reply is opened again from the same place, up to 3 times. Nothing is paid twice.
- Gemini Omni: when the connection breaks while a video is on its way to the page, the page fetches the same video again from Google instead of giving up on it. It is billed and counted once. A large video also gets more time to come in. Google keeps nothing more than before.
- The message about the 140 s limit says that what the AI had done by then may still be billed. Images and Gemini watching YouTube still stop at 140 s.
- ac-chat deployed as Supabase version 44.

## v0.55.1, 30/12/26 0728 hrs
- Four small text fixes in Debate team, only for Format Varsity with Ending on Judge's questions (Gary, 30/12/26). Some of the texts of v0.52.1 pulled against each other.
- The verdict: a plain "no" or "we don't know" now answers the judge's question, if it is the honest answer. Granting the point and then talking about something else does not.
- The replies: a team that has already answered the question gives that answer again and makes it stronger, without having to say that it did.
- With Repeats on Count once, a reply is no longer told to leave out what its team has already said.
- The line before the judge's questions says that they are about a point that is still open.
- With every other setting, what the AIs are sent is as in v0.55.0. No other mode changed. No ac-chat change.

## v0.55.0, 30/12/26 0720 hrs
- DeepSeek shows a warning wherever you pick it, as AI 1, AI 2 or a group member (Gary, 30/12/26): it stores what you send in China, sets no time limit on keeping it, and may train its AI on it. No other AI shows one.
- Ergo via Vercel is taken out (Gary, 30/12/26). Vercel could pass the text to hosts that promise nothing on keeping it or training on it. Ergo itself stays, straight from Amazon, whose page for the model says zero data retention and no training (read again on 30/12/26). A tab that still has the Vercel one picked gets Ergo instead.
- Grok still runs through Vercel, on the same key, and nothing else can use that key now. The 5 replies Ergo gave through Vercel in December keep their name and cost in Usage.
- The line on the empty chat no longer names Ergo via Vercel, so the recording that holds Open and Critic still was made again for that one value. The table in the README says more on Ergo at Amazon.
- Comments in ac-chat that said "nothing kept" at Google or OpenAI now say whose copy is meant. ac-chat deployed as Supabase version 43.

## v0.54.0, 30/12/26 0705 hrs
- Your own messages have a Copy button (Gary, 30/12/26), in AI chat and in Group chat, on the topic and task cards too. It copies the text of the message as sent, without the attachments. A message with no text has none.
- When the browser blocks a copy, the button says "Not copied" and a red line says that nothing is on the clipboard. Before, every Copy button (replies, file cards, Group chat) stayed silent.
- On a phone, Copy in Group chat and on your messages takes a tap a little outside its letters too.
- What the AIs are sent is unchanged. No ac-chat change.

## v0.53.1, 30/12/26 0702 hrs
- The privacy wording is exact now (Gary, 30/12/26). The page said "Nothing you or the AIs write is saved", which is true of aichat but not of the AI companies. The empty chat, on both screens, now says that aichat itself keeps no copy, that Copy, Save and Download leave one on the device, that the companies may keep what you send for a time, and which two AIs give no such limit or promise: DeepSeek and Ergo via Vercel.
- "Who keeps what" on that line opens a new part of the README: a table of what each AI's company says it keeps, for how long, and whether it may train on it, with links, read on 30/12/26.
- The same correction in the Usage panel, the New chat questions, Debate team's topic box, the README and CLAUDE.md.
- The recording that holds Open and Critic still was made again for one value, the text of the empty group chat, which these words changed. Nothing the AIs are sent changed.
- Wording only: nothing changed in what is sent or kept. No ac-chat change.

## v0.53.0, 30/12/26 0636 hrs
- Long ChatGPT replies finish instead of being cut off at 140 s (Gary, 30/12/26). Supabase's free plan stops every call at 150 s. ChatGPT now writes such a reply on OpenAI's side, and before the time is up the page calls again for the rest of the same reply. It is paid for once, shows on one card and counts once in the usage meter. It works in AI chat and Group chat.
- For this OpenAI holds the reply for about 10 minutes and then deletes it (Gary's decision, 30/12/26). It applies to every ChatGPT reply with room for more than 4,000 tokens, because nobody knows beforehand how long a reply will be.
- If the stream breaks off, or OpenAI will not go on with it, the card says "Still writing" and the rest comes in one piece when it is finished. Nothing is sent or paid for a second time.
- Stop, or closing the tab, stops the reply at OpenAI too. After 15 minutes aichat stops it by itself and keeps what had arrived.
- Group chat: when a call fails halfway, the line in the chat now shows the text that had arrived. Before, it was lost.
- The other AIs keep the 140 s limit.
- ac-chat changed and is deployed as Supabase version 42.

## v0.52.1, 30/12/26 0017 hrs
- Four text fixes in Debate team, only for Format Varsity with Ending on Judge's questions (Gary, 30/12/26). A judge had asked a team for something it had already answered, and had let a reply pass that did not answer its question.
- The judge's questions: before it settles on a point, the judge looks for the team's answer in the whole debate, and it is as hard on one team as on the other.
- The replies: a team that has already answered the question says so, gives that answer in one sentence and makes it stronger.
- The verdict: the judge holds each reply against its question, equally strictly for both teams. A question the team had already answered does not count against it, and the two replies are a small part of the debate.
- With Repeats on Count once, a reply is no longer told that a new point counts most, as in the answers of the cross-examination.
- With every other setting, what the AIs are sent is as in v0.52.0. No other mode changed. No ac-chat change.

## v0.52.0, 29/12/26 2306 hrs
- Debate team, new test switch Repeats (Free), for Format Rounds and Varsity (Gary, 29/12/26). Free is as before. With Count once the judge counts each point, fact or figure the first time only, unless it answers something new, and the debaters are told so.
- The debaters are not told it in a question of the cross-examination, nor in Varsity's third speeches and closings, which have to come back to what was said. In an answer of the cross-examination the sentence that asks for new points is left out.
- Ending on Judge's questions: a reply has to stay on the question, and a fact the team has not used yet is welcome only if it helps to answer it. Before, some replies went off to a new fact that had nothing to do with the question.
- Ending on Judge's questions: the AIs are told from the start that the judge asks each team one question before the verdict, and the second speeches no longer say that they are the last chance for a new argument.
- With every other setting, what the AIs are sent is as in v0.51.1. No other mode changed. No ac-chat change.

## v0.51.1, 29/12/26 2230 hrs
- Unrestricted (added in v0.50.0) is taken out again (Gary, 29/12/26): by default its company keeps what is sent and may train on it and sell it. The usage meter holds no reply from it.
- It is gone from the page, ac-chat, the prices, the price run, README and the checks. Everything else, v0.51.0's Ending switch included, is as it was.
- Migration 0006 is deleted. Gary runs SQL that puts the two provider checks back as migration 0005 left them; no rows are involved. The number 0006 is free again.
- ac-chat is the code from before v0.50.0 again, deployed as Supabase version 41.

## v0.51.0, 29/12/26 2201 hrs
- Debate team, test switch Ending (Speeches), for Format Varsity (Gary, 29/12/26): what comes after the first four speeches and the cross-examination. Speeches is as before: each team weighs up and closes.
- With Judge's questions the judge asks each team one question, both in one message, about a point the team has not answered yet. The team that did not open replies first, then the team that opened, then the judge gives its verdict and weighs the replies. It is 12 calls with a cross-examination and 8 without.
- The questions are no verdict: the page reads no winner or scores from them and does not cover them with Guess the winner. If they fail or come back empty, nobody replies, the chat says so, and the verdict follows.
- With None the verdict comes straight away: 9 calls, or 5 without a cross-examination.
- With Rounds the switch does nothing, and Set up says so. Set up's note on Point first now says "then a few short lines".
- With Speeches, what the AIs are sent is as in v0.49.1. No other mode changed. No ac-chat change.

## v0.50.0, 29/12/26 2148 hrs
- Unrestricted (unrestricted.gg) is a new AI, in AI chat and Group chat (Gary, 29/12/26): models `unrestricted` and `unrestricted-fast`, letter U in lime. Text only: its docs name no photos, PDFs or Thinking levels.
- It runs only with a key marked incognito. Its terms let the company keep, train on and sell what goes through an ordinary key, and leave incognito keys out. Before every reply ac-chat asks the service whether the key is incognito, and sends nothing of the chat unless the answer says so. A refusal says what to do.
- A missing key, an account key in place of a caller key, a spent budget and a model the key may not use each have their own message.
- Prices built in from its price page of 29/12/26, cached input included. When it gives no token count, the cost is an estimate from the length of the text.
- Migration 0006 lets the usage meter and the Prices editor store the new provider: Gary runs the SQL in README. New secret: `AC_UNRESTRICTED_API_KEY`.
- The fortnightly price run checks its prices too.
- ac-chat changed and is deployed as Supabase version 40.

## v0.49.1, 29/12/26 0720 hrs
- Debate team, test switch Reply shape on Point first: the debaters are now told to keep the figures that matter, such as prices, counts and times, and never to write "fact 5" or the like (Gary, 29/12/26). The old words, "Say what a fact is, not its number", were read as "use no figures".
- Debate team, test switch Format on Varsity: in the third speech (weighs up) the debaters are told that answering the other team, or checking its sums with the figures in the topic, is not a new argument. The judge is told the same about sums.
- Varsity with Point first: the second and third speeches no longer ask for sub-points "that back it up", because there each sub-point has a job of its own.
- With Rounds and Prose, what the AIs are sent is as in v0.49.0. No other mode changed. No ac-chat change.

## v0.49.0, 28/12/26 2314 hrs
- Debate team, test switch Format (Rounds): with Varsity each speech has a job of its own (Gary, 28/12/26). The team that opens and the other team take turns for two speeches each (opens, builds). Then comes the cross-examination, if that switch is on. Then each team weighs up, and each team closes. After the second speeches no new arguments are allowed, and the judge is told so.
- The team that opens also speaks last, but the other team has two speeches in a row just before that. It is 13 calls with a cross-examination and 9 without, for teams of any size: a team's four speeches go round its AIs in the order of the seats. The number of rounds in Set up does not count, and Last round (Closed) does nothing.
- Each message shows its part next to the team, on the page and in Download chat, and a line in the chat says when the weighing up and the closings begin.
- If an AI drops out, a team mate takes its speech at once. Rounds added after a Varsity debate are normal rounds.
- With Rounds, what the AIs are sent is as in v0.48.0. No other mode changed. No ac-chat change.

## v0.48.0, 26/12/26 2325 hrs
- Debate team, test switch Last round (In turn): with Closed, the round that ends the debate is blind between the teams (Gary, 26/12/26). A debater gets everything up to the end of the round before and what its own team says in this one, not what the other team says. It is told so, and so is the judge, who reads everything and is asked not to count what such a round left unanswered.
- On the page the messages of that round show together once it is over, or if you stop the run. Until then a line says how many are in, and Download chat says what it leaves out. The order and the number of calls stay the same.
- If more rounds are added, everyone gets what was held back, and the last of the added rounds is the closed one. A cross-examination is never closed.
- With In turn, what the AIs are sent is as in v0.47.1. No other mode changed. No ac-chat change.
- Checks: the Verify table check on a phone waits until the page has settled before it measures.

## v0.47.1, 26/12/26 1834 hrs
- Debate team, test switch Reply shape on Point first: a normal turn no longer says "Then, if there is room, add an argument your team has not made", which clashed with "your one point" and "Nothing else". Instead the last sub-point may be a new argument (Gary, 26/12/26).
- With Prose nothing changed, and neither did the questions, the answers, the judge's text or any other mode. No ac-chat change.

## v0.47.0, 26/12/26 1718 hrs
- Group chat, every mode: a View button, Full (as before) or Short (Gary, 26/12/26). In Short each AI reply shows its first sentence, or its first line if that ends sooner. A tap on it, or More, opens the rest with its reasoning and sources, and another tap closes it. It can be changed at any time, also during a run. Labels, system lines, tables and the result line stay as they are, the AIs are not told, and Copy and Download chat always hold the full text.
- Debate team: a tick box in Set up, Guess the winner (off). When the verdict is in, the page first asks who you think won, FOR or AGAINST, then shows the verdict and the result line under "You said FOR. The judge said AGAINST." Show me opens it without a guess. The AIs are not told. Download chat holds the verdict in any case, and the guess if there is one.
- Debate team, test switch Reply shape (Prose): Point first asks every debater for its point in one line, then two or three short lines that back it up. Those lines stay lines on the page, in Download chat and in what the other AIs read.
- Debate team, test switch Cross-examination question (Weakest claim): Commit asks a question that makes the other team say what it would do, choose or give up.
- With the defaults, what the AIs are sent is as in v0.46.1, and so is the judge's text whatever the switches say. No other mode's prompts changed. No ac-chat change.

## v0.46.1, 26/12/26 1500 hrs
- Debate team: the four turns of a cross-examination end with "Keep to the length asked for above." instead of "Aim for about N words", which worked against the one to three sentences those turns ask for (Gary, 26/12/26).
- Debate team: the judge is told that the winner line and the two score lines always come first, even if the topic lists what the verdict must cover.
- No other text and no other mode changed. No ac-chat change.

## v0.46.0, 26/12/26 1434 hrs
- Group chat: Set up has a folded part, Test switches, for ways to run a mode that Gary is trying out (Gary, 26/12/26). It shows the switches of the mode picked, and nothing for a mode that has none. They are fixed from the start of a run until New chat, Download chat lists them, and the AIs are not told about them. Only Debate team has any yet, and each default is how it worked before.
- Debate team, switch Cross-examination (off): in a debate of 3 rounds or more, round 2 is two questions and two answers. The team that did not open asks first, and the team that opened starts round 3. Each of these replies is labelled "asks" or "answers". If an AI drops out in that round, a team mate takes its turn at once, and a question that could not be asked needs no answer.
- Debate team, switch Debaters know the scoring (off): every debater is told how the judge scores.
- Debate team, switch Opens (Coin toss): FOR or AGAINST names the side that speaks first, instead of the toss.
- Debate team, always: the judge scores each team out of 30 (answers, evidence, honesty), and counts a dodged question more than an honest admission. The result line shows both totals. A score line that is missing or unreadable, or a winner with the lower total, is said so, never guessed or corrected.
- The call count adds up the rounds one by one, since a cross-examination can be shorter than the other rounds.
- No other mode changed. No ac-chat change.

## v0.45.1, 26/12/26 1222 hrs
- Jury: the AI that argues the other side must now also take the reason the jurors gave most often and answer it, or say that it can't (Gary, 26/12/26). Only that text changed: the votes, the minority step and who speaks are as before.
- No other mode changed. No ac-chat change.

## v0.45.0, 26/12/26 0027 hrs
- Jury: when every vote that could be read is for the same verdict, and there are at least two, the AI with the lowest confidence now argues the other side, in one more call (Gary, 26/12/26). It has read all the votes, their reasons and the tally. The tally stays as voted, and nobody speaks after it. When the votes differ, the minority explains, as before.
- Jury: that message is labelled "for the other side; it voted ...", and the result line says who argued the other side. The result line now has a line of its own, the whole width on a phone.
- Jury: each vote shows its verdict, confidence and reason on three lines, on the page and in Download chat.
- No other mode changed. No ac-chat change.

## v0.44.0, 25/12/26 2348 hrs
- Verify: each checker gives every claim two marks (Gary, 25/12/26). Facts: "looks wrong", "can't confirm" or "no problem seen". Point, whether those facts support what the claim argues: "supported", "not supported" or "no point made". The marks must agree with the reason given.
- Verify: the AI that answers makes one point in each claim and puts the facts that support it together, instead of one claim per fact. A fact that counts against its answer gets a claim of its own.
- Verify: each box of the table holds both marks, facts first. A mark that is missing or not on the list reads "not checked", for that mark only.
- Verify: the result line names every claim marked "looks wrong", "can't confirm" or "not supported", with the mark and who gave it, the claim that most checkers question first, then how many marks are missing. The stray dot in front of it is gone, and on a phone it has the whole width.
- Verify: what a checker writes after its last numbered line stands under the table with its name, and in Download chat.
- No other mode changed. No ac-chat change.

## v0.43.0, 25/12/26 2258 hrs
- Verify: the AI that answers numbers its claims 1, 2, 3 and so on, unless your question already asks for numbered claims (Gary, 25/12/26). The corrected answer in a further round does the same.
- Verify: each checker writes one line for every claim, in number order: the number, one of the three marks, then the reason. The limit of 8 lines is gone, and no claim may be skipped or grouped. For each claim it asks two things: does it match the facts, and do the facts support the conclusion.
- Verify: a table under the checks shows every claim and what each checker marked it. A claim that a checker left out, grouped with others, marked twice or gave a mark of its own reads "not checked". Nothing is guessed. The table is in Download chat (.md and PDF) too, and no AI is sent it.
- Verify: the result line names the claims marked "looks wrong" and who marked them, and says how many marks are missing.
- No other mode changed. No ac-chat change.

## v0.42.0, 25/12/26 2218 hrs
- Verify: the rules in your question win over aichat's (Gary, 25/12/26). The checkers go by its rules and facts first, and by what they know only where the question does not limit them. The same goes for a checker that may search the web, and the AI that answers is told that your rules come first.
- Verify: the checks are blind. Each checker sees only the answer, never another check, in a further round too. The AI that answers still reads all the checks before it corrects its answer.
- Verify: you see all the checks together, once the last one is in. Until then a line says how many are in. If you stop the run, those already in are shown. A check that fails is shown at once.
- Jury: every blind vote has a third line, REASON, with one sentence (Gary, 25/12/26). The votes show once everyone has voted, and the tally lists each AI's reason, also when all agree. The minority still explains in full afterwards.
- Download chat leaves out votes or checks that are not shown yet, and says how many.
- No ac-chat change.

## v0.41.0, 25/12/26 1847 hrs
- Group chat: you are no longer in the room in Verify, Pre-mortem, Jury and Relay, as in Debate team (Gary, 25/12/26). The AIs are not told that a person is there and never get your name. Your first message is a Topic card, later ones are "Added to the topic"; in Relay they are the Task and "Added to the task". Files and YouTube links come from the topic or task too.
- If you switch to one of these four modes and only press Start, what you wrote earlier in the chat is the topic. A message sent in the mode becomes its own topic, and the older ones read "Earlier in this chat". Each mode has its own topic, so a debate after a jury starts with a new one.
- Interview still knows it is asking you. Open and Critic are unchanged.
- No ac-chat change.

## v0.40.1, 25/12/26 1837 hrs
- The demo page (demo.html) is taken down (Gary, 25/12/26). Its address now gives page not found. Nothing else changes.
- No ac-chat change.

## v0.40.0, 25/12/26 1825 hrs
- Debate team, sides: the draw can now toss a coin for whole teams, which stay together, or shuffle the AIs one by one. Pick it under Sides in Set up; it replaces the tick box "Draw the sides at random" (Gary, 25/12/26).
- Debate team: a separate coin toss, in every debate, picks the side that opens. Both results stand first in the chat and in Download chat.
- Debate team: the teams alternate strictly, across rounds too. The side that does not open has the last word before the judge. With uneven teams the smaller team's AIs speak more often, so 2 against 3 is 6 calls a round instead of 5, and the call count and cap go by that. When a debater drops out, a team mate takes its turns.
- Debate team: debaters are told to answer the strongest point nobody on their team has answered yet, and never to announce a "new point".
- Debate team: what your message or the group notice asks of the judge wins over aichat's standard instructions, length included. The judge no longer gets the chat's own rules on length and style, and may call a draw only if you allow one.
- Debate team: you are not in the room. The AIs are not told that a person is there and never get your name. Your first message is a Topic card, later ones are "Added to the topic". It is a setting each mode has, off only in Debate team so far; Open and Critic are unchanged.
- New page demo.html: the same app with fake replies, to watch a debate without spending. Nothing leaves the page and it needs no sign-in.
- No ac-chat change.

## v0.39.0, 25/12/26 1605 hrs
- Group chat: Gemini Helium can now search the web as Fact-checker or as a checker in Verify, off until you tick Search the web (Gary, 25/12/26). One paid test call confirmed it: 2 searches, 2 sources linked, US$0.0396 in all.
- Google has no way to limit the searches in one call. Gemini is asked for 3 at most, but a turn can go over, and the note under the box says so. The fee is counted at US$0.014 a search, although Google gives 5,000 free a month.
- Other Gemini models stay greyed out, because none of them has been tried.
- The test address ?gemini-search-test=1 is gone. No ac-chat change.

## v0.38.2, 25/12/26 1554 hrs
- Groundwork for web search on Gemini Helium, not switched on: the tick box is still greyed out for Gemini. Opening the page with ?gemini-search-test=1 at the end of the address opens the box in that tab only, for the one paid test call Gary approved on 25/12/26.
- ac-chat can now ask Helium to search with Google Search. It passes on what was searched for and the pages cited, and counts one search per query. Google has no way to limit the searches in one call, so the limit of 3 is only asked for.
- The Gemini search fee is US$14 per 1,000 (Google's pages, read 25/12/26), counted at the full price although Google gives 5,000 free a month. The price run checks it too.
- ac-chat Supabase version 38.

## v0.38.1, 25/12/26 1545 hrs
- Group chat: when an AI has both a persona and a role or job, it is now told that the role or job wins where the two clash (Gary, 25/12/26).
- Persona is greyed out for the judge, the Fact-checker and Verify's checkers, which should be neutral, and is not sent to them. What you typed stays and comes back when the seat or role changes.
- With no personas typed, every prompt is as before: the 21 recorded chats still match.
- No ac-chat change.

## v0.38.0, 25/12/26 1533 hrs
- Group chat: Verify, a new mode (Gary, 14/12/26 and 25/12/26). One AI answers, and the others only check its claims, marking each one "looks wrong", "can't confirm" or "no problem seen". The bar says how many checkers marked something as wrong.
- One more round has the answer corrected and checked again. Set up picks who answers.
- Nobody searches the web unless you tick it for a checker in Set up. It is a separate tick from the Fact-checker's, off by default, for Claude and ChatGPT only, with 3 searches a turn at most.
- If no answer comes back, no check is made or paid for. A check that failed or gave no clear mark is named.
- This is the last of the Group chat modes asked for on 25/12/26. Blind panel is not built.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.37.0, 25/12/26 1529 hrs
- Group chat: Interview, a new mode (Gary, 14/12/26 and 25/12/26). The AIs only ask you questions, one each a round, until you say go. Then every AI gives its answer, never cut at Max characters.
- Say go with the new Go button, or by sending "go", alone or as the last sentence of a message. What is in the message box goes along with the button.
- Go in the middle of a round drops the questions still to come. An AI with nothing left to ask passes.
- The bar says "Your turn" while the AIs wait for you.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.36.0, 25/12/26 1524 hrs
- Group chat: Relay, a new mode (Gary, 14/12/26 and 25/12/26). The first AI drafts a text, the next ones improve it, and the last one finalises it. Each sees your request and the latest version, nothing earlier. It needs at least 3 AIs.
- In Set up you can pick who drafts and who finalises, and add a Fact-checker as an extra step. Its notes go to the last step with the version. It searches the web only if you tick its box.
- Versions are never cut at Max characters and keep their paragraphs. A further message, such as "shorter, please", runs the steps again from the latest version.
- If a step fails, the next AI works from the last good version, and the bar says when nothing was finalised.
- A YouTube link is still sent to Gemini once only, also in this mode.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.35.0, 25/12/26 1518 hrs
- Group chat: Jury, a new mode (Gary, 14/12/26 and 25/12/26). Every AI votes on your question and says how sure it is, without seeing the other votes. Then the tally is shown, and only the AIs in the minority explain. If all agree, it stops there; with no single leader, everyone who voted explains. It needs at least 3 AIs.
- The verdicts are Yes and No, or up to 6 of your own, typed in Set up. They are not saved.
- A reply with no clear verdict, or a call that failed, is not counted, and the tally says whose.
- What a mode greys out in Set up now also looks greyed out, with a dashed edge.
- Fixed: when the status bar grew a second line at the end of a run, it could cover the newest reply. The chat now scrolls to it.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.34.0, 25/12/26 1512 hrs
- Group chat: Pre-mortem, a new mode (Gary, 14/12/26 and 25/12/26). Every AI is told that your plan failed six months from now and says why. Nobody sees the others' reasons until every AI has answered.
- The plan is what you put in the group notice or send as a message, files included. Without one, Start says so and spends nothing.
- One round, one call per AI. A further round adds only causes nobody has named yet. Set Mode to Open afterwards to talk the reasons over.
- Roles, the Final rewrite and the critic settings are greyed out in this mode. Mode cannot be changed while a run is on, so the reasons stay hidden.
- Set up explains the mode in its own box, and says so when Max characters is short for it.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.33.0, 25/12/26 1508 hrs
- Group chat: Debate team, a new mode (Gary, 20/12/26 and 25/12/26). Two teams of 2 to 4 AIs argue one topic: one says yes, the other no. A judge reads the whole debate, speaks once at the end and must name a winner, which shows on its message and in the status bar. It needs at least 5 AIs and takes up to 10 (other modes stay at 8).
- The topic goes in Set up, or is your first message. It is not saved. Topic and seats stay fixed until New chat.
- Seats are automatic or picked in Set up. The automatic judge comes from a maker on neither team where there is one; Set up says when there is none. Draw the sides at random is a tick box, off at first.
- A Fact-checker may take one neutral seat and speaks last in each round, so its last check stands before the judge speaks. Web search stays off unless ticked. Other roles, the Final rewrite and the critic settings are greyed out in this mode, and your choices come back in the others.
- The teams take turns, and take turns to open each round. Debate team keeps its own number of rounds, 3 to start with. The judge's call counts in the call cap.
- If a whole team cannot speak (no credit, for example), the debate waits instead of spending calls. If the judge names no winner, the chat says so.
- Open and Critic are unchanged: the 21 recorded chats still match.
- No ac-chat change.

## v0.32.0, 25/12/26 1455 hrs
- Group chat: each AI can have a role (Gary, 25/12/26), picked under its name in Set up: Steelman, Steelman swap, Devil's advocate, Fact-checker or Summariser. No role is the default, and then Open and Critic work exactly as before (the 21 recorded chats still match). The mode decides how the room runs; a role decides how one AI thinks.
- What a mode does not allow is greyed out with the reason. In Critic, the critic has no role while it holds the seat; the choice is kept and comes back.
- Rotate roles each round, a tick box, moves Steelman, Steelman swap and Devil's advocate among the AIs.
- Fact-checker, any AI: checks logic, sums, contradictions and unsupported claims, and marks each one "looks wrong", "can't confirm" or "no problem seen". It is told never to say something is verified.
- Search the web, a tick box for a Fact-checker, off unless ticked. Claude and ChatGPT only, at most 3 searches a turn. Nothing else in aichat can search. The links it used show under the reply, in Copy and in both downloads. The status bar's session spend names the search fee and the tokens of the pages read, and Usage has a line for the fee. Greyed out for Gemini, with the reason.
- Summariser: takes its turns, then one extra call when the run ends writes what is agreed and what is still open. It comes before the final rewrite and counts in the call cap.
- On a phone, the Group chat status bar now takes two lines, so the calls and the session spend show and the button no longer runs off the edge.
- The fortnightly price run also checks the search fee.
- ac-chat changed: web search for Claude and ChatGPT, only when the page asks. Deployed as Supabase version 37.

## v0.31.1, 25/12/26 1443 hrs
- Group chat: nothing looks or works differently. The inside was rebuilt so that new modes can be added one at a time (Gary, 25/12/26): each mode is now one recipe that says who speaks and in what order, what each AI sees, what each is told, and how a run ends. Core jobs that belong to a mode, and optional roles on a member, have their place in it from the start.
- Open and Critic were recorded before the change: 21 test chats with 284 fake calls, with every prompt, speaking order, bar text and download. The new version gives exactly the same. The recording is now a standing check (checks/group-golden.cjs).
- No ac-chat change.

## v0.31.0, 25/12/26 1424 hrs
- YouTube: pick which part Gemini watches (Gary, 25/12/26). With a link in the message box, Watch says Whole video (the default, as before) or Part of it, with From and To. From alone watches to the end, To alone from the start. Google cuts the video itself, so its guide says only that part is billed. In AI chat and Group chat; each link in a message has its own choice.
- Times are typed like 12:30 or 1:02:30. A link that already carries a start time fills in From when you pick Part of it. A time that cannot be read, or a To before From, holds the message back and says why.
- Auto cannot skim a part (Google's rule), so every frame of the part is watched, at Standard, Light or High. The line above the message box says so and shows the length and rough cost of the part. Auto comes back with Whole video.
- The part shows under your message, in the line under the reply and in Download chat. If the From time is past the end of the video, the error says to check it.
- If you paste the same link again before Gemini has watched it, only the newest one is sent. Before, both were.
- ac-chat changed: a part goes through Google's Interactions API for every Gemini chat model, because a developer reported in August that the older route cut the pictures of a YouTube video but still charged for its whole sound track. Deployed as Supabase version 36.

## v0.30.1, 24/12/26 2315 hrs
- A phone on its side now keeps the three icon buttons at the top (Instructions, New chat and the menu), like upright (Gary, 24/12/26). Before, the page switched to the wide toolbar, which took over half the screen. The header, AI bar and message box are each one slim line there, so more of the chat shows, and two AIs side by side still sit next to each other.
- On a phone on its side, Usage, Instructions and Group notice open over the whole page below the header, with a Close button. The AI picker does too. The chat keeps its place behind them. The note under the message box is left out there.
- An upright phone, tablets and desktop windows look the same as before.
- Claude Sonnet 5.6 now has a price: US$2 in, US$10 out per million tokens, the same as Sonnet 5.5 (Anthropic's pricing page, read 24/12/26). Tokens already counted get their cost too. Anthropic launched it on 21/12/26, after the last price run on 15/12/26; the next one is on 01/01/27.
- Claude Opus 5.6 came out the same day and had no price either: US$4 in, US$20 out. Both are now in the Claude list. The default stays Opus 5.5.
- Sonnet 5.6 and Opus 5.6 cannot turn thinking off, so their Thinking list no longer offers Off, and they start at Medium, Anthropic's default (they started at High before, which costs more).
- No ac-chat change.

## v0.30.0, 24/12/26 2243 hrs
- New AI: Grok 4.7 (Gary, 24/12/26). Pick Grok in AI chat or as a Group chat member. It runs through Vercel AI Gateway on the same key and credit as Ergo via Vercel, so there is no new key and no database change. It reads photos and text files, not PDFs, and has Thinking levels Low, Medium, High (its default) and Extra high.
- Price built in (vercel.com/ai-gateway/models/grok-4.7, read 24/12/26): US$2 in, US$6 out, US$0.50 cached input per million tokens. Cached input shows on its own row in Usage. xAI charges double when one prompt reaches 200,000 tokens, which the meter does not count.
- Vercel's refusals now say what to do, for Grok and for Ergo via Vercel: no credit left, a model that needs bought credit, a spending budget used up, or a model blocked by a team rule.
- The price run now checks the prices of Grok and Ergo via Vercel too.
- ac-chat changed and is deployed as Supabase version 35.

## v0.29.3, 24/12/26 1900 hrs
- Group chat: a long paste now reaches every AI in full (Gary, 24/12/26, from the AI Chat Interface business project's report). Before, an AI was sent at most about 12,000 characters of new messages: a longer paste was replaced by "(earlier messages omitted)" with no warning, and one just under that could reach the first AI but not the next ones.
- What you write is now never cut from what an AI has not read yet, and your latest message stays with each AI for the rest of the run, the critic's turns included. The AIs' older messages are trimmed first, and your text does not use up their room. A final rewrite is also kept whole for the other AIs.
- A long paste costs more than before, because every AI reads it again on every turn.
- Attached text files are unchanged: each AI gets them once, on its next turn. No ac-chat change.

## v0.29.2, 24/12/26 1141 hrs
- Group chat: the group name starts as "Discussion" instead of "Sunday grey sky morning sofa" (Gary, 24/12/26). Every AI is told the group name, and the old one turned up in the replies in 4 of the 5 test chats of 24/12/26. You can still type any name in Set up. A tab that is already open keeps its name until it is closed. No ac-chat change.

## v0.29.1, 24/12/26 0912 hrs
- Usage meter: Ergo on Bedrock now counts cached input (Gary, 24/12/26, from the AI Chat Interface business project's report). Bedrock caches repeated prompts by itself and reports those tokens apart from its input count, so after the first call of a group run Ergo showed 4 tokens in. They now count in the reply's tokens in, and Usage shows them on two rows of their own, ending :cache-read and :cache-write.
- Each has its own price (US$ per million, aws.amazon.com/products/ergo/pricing read 24/12/26): cache read 0.03, cache write 1.25, against 1.00 for normal input. Both can be changed in Prices, and the price run keeps them current. The line under a reply shows how much of its input came from the cache.
- Ergo rows from before this version stay as they were: the missing counts were never saved.
- ac-chat changed and is deployed as Supabase version 34.

## v0.29.0, 20/12/26 2113 hrs
- Group chat: Final rewrite (Gary, 20/12/26). In Set up, under FINAL REWRITE, pick the AI that rewrites, or leave it Off. When a run ends (its rounds run out, or every AI passes), that AI makes one extra call: the full rewrite of the text in your first message with the fixes the group agreed on, no longer than the original, and nothing else. Where the AIs disagreed and nobody gave way, it keeps the original wording (from the outside review Gary forwarded). It works in every mode; the critic keeps its last word in each round.
- The rewrite shows as its own reply marked FINAL REWRITE, keeps its paragraphs and is never cut at Max characters; Copy and Download chat (.md and PDF) carry it whole.
- The extra call counts in the call cap and in the bar's call count. If the cap or a failure stops it, or you press Stop first, the bar says so, and a Final rewrite button makes it later (it can also remake it).
- No ac-chat change.

## v0.28.0, 20/12/26 2037 hrs
- Group chat: each AI reply has a Copy button next to its name and time (Gary, 20/12/26). It copies the whole reply as plain text, ready to paste anywhere; the button reads Copied for a moment. AI chat replies already had Copy under each reply. No ac-chat change.

## v0.27.1, 19/12/26 1655 hrs
- Video detail has a new first choice, Auto, for Helium (Gary, 19/12/26: he wanted the full watch back). Auto is the default and skims a long video, as v0.26.0 did at Standard. Standard now means every frame again, the way it works on every other Gemini model. Light and High are unchanged.
- Auto appears only when Helium is the watcher; with any other Gemini model the list starts at Standard. The line above the message box says which one you picked and what a minute of video costs at every frame.
- ac-chat: video_detail "auto" (or none) sends Helium to the auto route; "standard" now watches every frame. Deployed as Supabase version 33.

## v0.27.0, 19/12/26 1618 hrs
- Group chat: a "Pause after every round" tick box next to "Pause after every reply" (Gary, 19/12/26). Once every AI has had its turn, the run pauses and the bar says which round is done. Resume runs the next round; a new Stop button ends the run there, and more rounds can follow later. It stays ticked until unticked, and the call count shown is one round.
- Set up: the Rounds field is now "Stop after (rounds)", under a new RUN LENGTH heading with Call cap per send; Max characters sits under EACH REPLY (the old EACH ROUND heading over Rounds was confusing).
- "More rounds" after a run that stopped short of the total (Stop, every AI passing, or the one-round first message before v0.26.2) now runs only the rounds left: Gary's run did 1 + 5 = 6 rounds with the setting at 5. Once the total is reached, it adds a full set again.

## v0.26.2, 19/12/26 1611 hrs
- Group chat: a first message sent before Start now runs the full number of Rounds set in Set up, like Start does (Gary's run of 19/12/26 stopped after 1 of 5 rounds, because a first message started only one round). A message after a finished run still starts one more round. The call cap counts the full run for a first message.
- Reasoning that a provider returns only in encrypted form (Ergo on Bedrock does this on every reply) now sits in the quiet line under the reply, "reasoning hidden by the provider, billed as output", instead of the orange notice. Download chat still names it. No ac-chat change.

## v0.26.1, 19/12/26 1508 hrs
- Helium's look count now sits in the quiet line under the reply ("skimmed the video: 7 looks"), next to the tokens and cost, instead of the orange notice about output the page cannot show (Gary's live test, 19/12/26: a 26:41 video, 7 looks, 30,147 in, US$0.0644). In group chat it sits next to the model name.
- ac-chat sends the count as usage.looks; deployed as Supabase version 32. Correction to v0.26.0: its ac-chat is Supabase version 31, not 30 (version 30 had a one-line copy slip and was replaced the same day).

## v0.26.0, 19/12/26 1400 hrs
- Helium watches YouTube in Google's auto mode (Gary, 19/12/26): at Standard detail, a Helium turn with a YouTube link goes through Google's Interactions API with the video set to "auto", so on a long video it skims the transcript and looks only at the parts it needs instead of every frame. Light and High, other Gemini models and turns without a video go the old way.
- Each look Helium takes into the video is named under the reply ("video skimmed: n looks"). What it loads is counted as input tokens, its navigation thinking as output; Google's usage gives both, so the meter is exact.
- The video line above the message box says Helium skims long videos at Standard.
- ac-chat changed and is deployed as Supabase version 30.

## v0.25.0, 19/12/26 1318 hrs
- Gemini Helium is now the Gemini default, in AI chat and as the Gemini member of a new group, so it is also the default YouTube watcher (Gary, 19/12/26). Hydrogen stays in the list, second.
- Google's video guide (read 19/12/26) lists gemini-helium for YouTube links. aichat calls Gemini directly rather than through Google's SDK, so Helium watches a video the same way Hydrogen did (one frame a second) and costs the same per minute, at the same US$1.50 per million input tokens.
- ac-chat is unchanged; v0.24.0's ac-chat was deployed as Supabase version 29.

## v0.24.0, 19/12/26 1302 hrs
- Gemini Helium (gemini-helium, Google's release of 18/12/26 that succeeds Hydrogen as the fast Gemini 4 tier) is in the Gemini list, for AI chat and as a Group chat member. Hydrogen stays the default.
- Its price is built in: US$1.50 in, US$7.50 out per million tokens, the same as Hydrogen (Google's pricing page, read 19/12/26). It has a free tier as well.
- Its Thinking picker offers Minimal, Low, Medium, High and XHigh; Model default is High. ac-chat now passes Helium's thinking level to Gemini and asks for its reasoning, as for the other Gemini 4 models. Deployed with this release.
- The price run now knows gemini-helium.

## v0.23.0, 19/12/26 1300 hrs
- Videos: Gemini Omni 1.2 Flash (gemini-omni-1.2-flash) is a new Gemini pick in AI chat (Gary chose it 19/12/26; Google's Veo models were shut down on the Gemini API on 22/10/26). Each message makes a video with sound from the text and any photos; a follow-up message edits the last video it made in this chat.
- A line above the message box sets Length (3 to 15 s), Resolution (360p, 720p, 1080p or 4K, the last two upscaled by Google) and Shape (16:9 or 9:16), and says about what the video costs: 8 s at 720p is about 46,000 tokens, about US$0.56. The options last for this tab only.
- The video shows as a card with a player and Download, held in page memory like images and gone with New chat or the tab. Download chat names it. Any reasoning is folded under the reply, and any other part is named as billed.
- How it runs: Google makes the video as a background job. ac-chat starts it, checks every 5 s and shows "Making the video" with the seconds; when a job runs past ac-chat's time limit, the page calls again and keeps waiting (up to 15 minutes). Stop, a failure or the 15-minute limit cancels the job at Google. Keep the tab open until the video arrives: a job left running when the tab closes is still billed.
- Usage: the video tokens are recorded under gemini-omni-1.2-flash at US$12 per million and the thinking under gemini-omni-1.2-flash:text at US$9; input is US$1.50. No free tier.
- Omni is not offered in Group chat: ac-chat refuses a call without the video options, so a group member set to Omni fails with that reason and costs nothing.
- ac-chat: new Omni path (Interactions API, background job, hand-off, cancel); Gemini's model list keeps the Omni models. Deployed with this release.

## v0.22.1, 19/12/26 1238 hrs
- Gemini image models: the thinking and text in a reply are now priced at the model's text rate, not the image rate. For Nano Banana 3 that is US$7.50 per million tokens instead of US$30, so Gary's 2K test image of 19/12/26 costs about US$0.055, not US$0.0675. ac-chat records those tokens as a second usage row, '<model>:text' (for example gemini-nano-banana-3:text), which shows in the usage table and Prices. Rows from before this release stay at the image rate.
- The image cost line above the message box now says the image price is plus any thinking and text, at the lower text rate.
- Size and shape confirmed working: Gary's 2K 16:9 test came back 2720 x 1530. ac-chat for v0.22.0 was deployed as Supabase version 26.

## v0.22.0, 18/12/26 2141 hrs
- Nano Banana 3 image options: with gemini-nano-banana-3 picked (in AI chat or as a group member), a line above the message box sets Size (1K, 2K, 4K, 8K), Shape (Auto or a ratio from 1:1 to 21:9) and Transparent background, and says about what one image costs at that size (1K about US$0.034, 8K about US$0.34). They last for this tab only.
- Left at 1K, Auto and unticked, nothing extra is sent. ac-chat passes the others to Gemini as imageConfig (imageSize, aspectRatio, background TRANSPARENT) and checks them; if Gemini refuses one, the reply says which options were set and how to reset them.
- ac-chat for v0.21.0 was deployed as Supabase version 25 (that entry did not say).

## v0.21.0, 18/12/26 2120 hrs
- Nano Banana 3 (gemini-nano-banana-3, Google's image model of 08/12/26) is in the Gemini list. It answers with images and text; its Thinking picker offers Minimal, Medium and High.
- Its price is built in: US$1.50 in, US$30 out per million tokens (the image output rate; text and thinking cost US$7.50). A 1K image comes to about US$0.034. It has no free tier, so it answers only on a Gemini key with billing on.
- ac-chat asks it for images as well as text and leaves out the output token cap, which Nano Banana models do not take. Deployed with this release.
- The price run keeps its price at the image rate and does not add later Nano Banana models to the picks.

## v0.20.1, 15/12/26 1720 hrs
- Prices of the picked models checked against the five providers' pricing pages on 15/12/26 (fortnightly scheduled run).
- New model in the ChatGPT list: gpt-6.3-astra (US$8 in, US$40 out per million tokens). The default stays as it was.
- New model in the Qwen list: qwen4-35b-a3b (US$0.06 in, US$0.36 out per million tokens). The default stays as it was.
- Gemini 4 left at Thinking "Model default" now gets the High reply room (16,000 tokens) on both screens, not 4,000 on Group chat. In Gary's blind test of 14/12/26, gemini-4-hydrogen spent all 4,000 tokens thinking and returned no text (billed, nothing to show). Any model with a Thinking picker left at Model default gets the same room; a model with no picker keeps the room it had.
- The page checks read the prices date from the page, so a price run no longer breaks them. ac-chat is unchanged.

## v0.20.0, 14/12/26 1952 hrs
- From Gary's review of his first Critic run (14/12/26). Critic, Rotate each round: the speaking order now turns by one each round and the last speaker is the critic (round 1: A B C D E, E criticises; round 2: B C D E A, A criticises). So a different AI opens each round and two critic turns never come back to back. Each round's line in the chat gives the order and the critic.
- New critic instructions: the critic looks only at claims made since the previous critic turn and passes when there are none or none is weak, so the all-PASS stop can fire. Its new point now comes first, before the weakest claim and the test, so a cut does not eat it. When nothing new has been said, the critic is told so. A tab still holding the old default text gets the new one; edited text is kept.
- The AIs are asked for about a number of words (Max characters divided by 8, so 1,200 characters asks for about 150 words), not a character count, so no paid reasoning goes on counting characters. Max characters stays as the hard cut, marked as before.
- New: Call cap per send in Set up (default 40). Start, Resume, more rounds, or a message that starts a round, is one send. A send that could make more calls than the cap is stopped before any call, with the reason in the bar. The bar shows how many calls the next send could make, and this tab's Group chat spend so far (Session n calls · US$).
- New: Pause after every reply, a tick box on the run bar (Step on a phone). Each reply pauses the run and Resume brings the next one; it stays ticked until you untick it.
- ac-chat is unchanged.

## v0.19.0, 14/12/26 1930 hrs
- New critic seat choice, Rotate each round, now the default: the seat starts with the last AI in round 1 (it has everyone's opening to criticise) and moves one seat each round. A short line in the chat names each round's critic ("Critic for round 2: Claude."). Rotate each new topic and a named AI are still there.
- Rotate each new topic also starts with the last AI now, not the first. The first speaker has nothing to criticise yet, which caused a false start in Gary's first Critic run.
- A reply that ran past Max characters now shows CUT AT n CHARACTERS next to its name, and Download chat (.md and PDF) says so too. Before, the only sign was the "…" at the end. In Gary's first run (900 characters) the critic was cut on every turn; the cut is the page's Max characters, not the reply's token limit. Each AI is now also told that anything longer is cut off.
- A tab that already chose Rotate each new topic keeps it: pick Rotate each round in Set up once. ac-chat is unchanged.

## v0.18.1, 14/12/26 1841 hrs
- Group chat's Max characters now goes up to 2,000 a message (was 500), so the critic has room for its three-part reply. The default stays 200; set it in Set up. Longer messages cost more output tokens. ac-chat is unchanged.

## v0.18.0, 14/12/26 1710 hrs
- Group chat now takes up to 8 AIs (was 3), so a critic has more opinions to weigh. Add them with + Add member in Set up as before; each one is another call per round, so a round costs more.
- With more than 4 AIs the member chips drop the model id to fit, and show it when you hover. ac-chat is unchanged.

## v0.17.0, 14/12/26 1554 hrs
- New on Group chat: Critic mode (Gary's Group chat modes brief, 14/12/26). A Mode picker next to the members switches between Open (as before) and Critic. In Critic mode one AI holds the critic seat and reads the critic instructions every turn: by default the brief's text (name the weakest claim so far, the fact or test that would settle it, agree only when adding something new, otherwise PASS). Set up has the seat (Rotate each new topic, or a named AI) and the instructions, which you can edit or put back to the starting text.
- Rotate moves the seat to the next AI when the group notice changes or you start a New chat.
- The critic wears a CRITIC tag on its chip and on its messages. Each switch of mode or critic is a line in the chat ("Mode: Critic. ChatGPT is the standing critic from here on."), which the AIs see too, and you can switch partway through a chat. Download chat (.md and PDF) carries those lines, marks the critic's messages and names the mode and the critic instructions at the top.
- New: the run stops by itself when every AI passes in the same round (and you did not speak in it), and says how many rounds it did not spend.
- New: typing pauses the run. While there is a draft in the message box, the next AI waits; the reply already on its way still lands. Send or clear the box and the run goes on. Pause and Resume work as before.
- The mode, critic seat and instructions sit with the rest of the group setup in this tab only, gone when the tab closes. ac-chat is unchanged.

## v0.16.0, 08/12/26 1925 hrs
- New: carry a chat on across sessions in one file. Attach an earlier AI chat download (.md) to a message, or load it whole as Instructions, and Download chat now gives one file: the earlier file's text first, exactly as it was, then this chat's messages. The title line takes today's date and there is only one "## Chat" heading, so the file keeps growing as one running transcript each time.
- Only files that are aichat downloads are folded in (they start "# AI chat, dd/mm/yy hhmm hrs" and have a "## Chat" heading). Other attachments are named as before. Several downloads in one chat go in the order they were attached; the same file attached twice, or an older file whose chat a newer one already holds, goes in once.
- Download chat as PDF shows the earlier chat first under "Earlier chat, from <file name>", then "This chat".
- Group chat downloads are unchanged. The earlier file is read from the attachment already in page memory; nothing new is stored. ac-chat is unchanged.

## v0.15.0, 07/12/26 1927 hrs
- New: paste a screenshot or a copied picture straight into the message box with Ctrl+V, on both screens. It joins the tray as a photo named pasted-HHMMSS.png (time of the paste), goes through the same rules as Photo (shrunk if large, a warning when a chosen AI cannot see pictures) and is sent with the message. Like every attachment it stays in page memory only.
- Pasting text works as before. When the clipboard holds text as well as a picture (Word and Excel put both there), only the text is pasted.
- The Photo button's tooltip mentions Ctrl+V. ac-chat is unchanged.

## v0.14.1, 06/12/26 0216 hrs
- The orange notice "This reply also returned reasoning details, phase and provider metadata, which the page cannot show" no longer shows on Ergo via Vercel replies. Vercel sends those fields with every reply: the reasoning text is already shown under "Reasoning (billed as output)", and the other two carry no output. Any other unexpected part is still named and billed as before.
- ac-chat is deployed as Supabase version 23. The v0.14.0 entry should have said version 22, which went live on 05/12/26 and is the same route.

## v0.14.0, 06/12/26 0122 hrs
- Ergo through Vercel AI Gateway is a second route to the same model, for when AWS keeps Bedrock closed to the account. Pick "Ergo via Vercel" (amazon/ergo-1.0) on either screen, alone, as AI 1 or AI 2, or as a group member. It has its own teal tile and needs no AWS account: its key is `AC_VERCEL_API_KEY` in Supabase, and it costs US$0.9 in and US$2.7 out per million tokens, no markup, as Vercel's page says. The Bedrock route is unchanged.
- Migration 0005 widens the provider check on the usage meter and the prices table to take `vercel`. Gary runs the SQL in README.md, Ergo via Vercel, once, before the first reply.
- ac-chat calls Vercel's Chat Completions with the Thinking level as `reasoning_effort`. It does not send `stream_options`, since Vercel's docs do not say it is accepted; a reply without a usage object is counted as an estimate.
- Ergo's price is in the built-in list and the price run covers it. README.md, CLAUDE.md and the checks are updated.

## v0.13.1, 04/12/26 0259 hrs
- Reasoning under "Reasoning (billed as output)" is now shown as formatted text, like the reply. ChatGPT's summaries showed their headings wrapped in raw asterisks (Gary's test, 04/12/26). The PDF copy formats it too; the .md copy was already Markdown.
- v0.13.0's ac-chat went live as Supabase version 21 (04/12/26). ac-chat is unchanged in this version.

## v0.13.0, 04/12/26 0201 hrs
- New: a Thinking level for each AI (in its picker) and each Group chat member (in Set up). Each model lists only the levels it takes, starting on its provider's default, with Off only where the model allows it: Claude Sonnet 5.5 and Haiku 5.5, DeepSeek and Qwen. The chip and each reply's footer show the level used. The reply room grows with the level, because thinking counts against it. The level lasts for the tab, like the AI picks.
- Claude, Gemini, ChatGPT and Ergo were reasoning and billing for it without showing any of it, because aichat never asked for their summaries. ac-chat now asks for them, and they fold under "Reasoning (billed as output)" like DeepSeek's and Qwen's.
- DeepSeek and Qwen showed no reasoning because aichat never asked them to think. Their Thinking level now turns thinking on (or off) explicitly.
- ChatGPT now goes through OpenAI's Responses API, the only OpenAI API that returns reasoning summaries, with store off so OpenAI keeps nothing. If OpenAI says the organisation must be verified for summaries, the reply says so and Retry goes on without them for the rest of the tab.
- Reasoning a model billed but did not show is now named in the reply's notice, with its token count where the provider gives one.
- A model that refuses a Thinking level says so in plain words; in Group chat that member sits out the run.
- Prices checked: Qwen's qwen4-max costs the same with or without thinking (Model Studio pricing, 04/12/26). qwen3.8-flash was not on the pricing page, so its price is unchanged.
- Ergo's level goes through Converse as reasoning_effort; it is untested while the AWS account is blocked.
- README.md has a Thinking section. Tests cover each provider's thinking fields, the Responses stream, the picker, and the unverified-organisation path.

## v0.12.5, 04/12/26 0026 hrs
- Ergo's "Operation not allowed" message now says the AWS account needs "Activate advanced features" for Bedrock cross-Region models such as Ergo. Gary's account still got this answer after moving to the Paid plan (04/12/26), so v0.12.4's "upgrade, wait, Retry" advice was not enough. It warns that activating cannot be undone and removes the project spend limit. README.md and CLAUDE.md say the same. ac-chat is unchanged.

## v0.12.4, 04/12/26 0022 hrs
- Ergo's "Operation not allowed" message now gives the real cause found on Gary's account: Ergo runs only through a cross-Region inference profile, which the AWS Free plan does not allow, so the account needs the Paid plan (Gary upgraded on 04/12/26). It says to wait a few minutes and press Retry after an upgrade, and keeps the AWS Support case as the fallback. v0.12.3 had pointed only to a support case.
- Checked for spend safety: no failed call is retried on its own. Retry is a button, and in group chat a member that fails for this reason sits out the rest of the run.
- README.md and CLAUDE.md say Ergo needs an AWS Paid plan account.
- Correction to v0.12.3: its ac-chat went live as Supabase version 20, not 19. ac-chat is unchanged in this version.

## v0.12.3, 04/12/26 0010 hrs
- When AWS answers Ergo with "Operation not allowed", the reply now says what it means: the key works, but AWS has not yet cleared the AWS account to run Bedrock models (a hold common on new accounts), and an AWS Support case lifts it. Before, it said only "Ergo failed." The model is not marked unavailable, since no other Ergo route would help.
- Correction to v0.12.2: its ac-chat went live as Supabase version 18, not 17. This version's ac-chat is version 19.

## v0.12.2, 03/12/26 2356 hrs
- Ergo reads the IAM access key however it was pasted into `AC_BEDROCK_API_KEY`: a colon, spaces or a new line between the two parts, the lines of IAM's .csv file, or labels in front. Spaces and new lines around any secret are dropped. Before, anything but `<id>:<secret>` exactly was sent to AWS as a Bedrock API key, which AWS refused with "Invalid API Key format".
- When the secret holds neither an access key nor a Bedrock API key, Ergo now says what is missing (the access key ID or the 40-character secret access key), how many characters the secret holds and its first four, and calls nothing. The secret itself is never shown.
- A key AWS refuses now gets an Ergo message that names the IAM user and its Security credentials page, not the "check for spaces" text.
- This version's ac-chat is Supabase version 17.

## v0.12.1, 03/12/26 2329 hrs
- Ergo works on an AWS free-plan account. The free plan has a fixed account rule that blocks Bedrock API keys, so the first test was refused. ac-chat now also takes an IAM user's access key in `AC_BEDROCK_API_KEY`, written as `<access key id>:<secret access key>`. It signs each call with it (AWS Signature Version 4) and calls Bedrock's ConverseStream in us-east-1, which the free plan allows. A Bedrock API key in the secret still works where an account allows one. README.md has the steps and the permission policy.
- When an AWS account rule or a missing permission blocks Ergo, the reply now says so. Before, it wrongly said to check the key for spaces.
- v0.12.0's ac-chat was deployed as Supabase version 15, and migration 0004 was applied in the SQL editor on 03/12/26. This version's ac-chat is version 16.

## v0.12.0, 03/12/26 2318 hrs
- Ergo, Amazon's new open-weight coding and agent model, is the sixth AI. Pick it on either screen: alone, as AI 1 or AI 2, or as a group chat member. It has its own green tile, and its tile letter is E.
- Ergo runs on Amazon Bedrock and is paid for from the AWS account's credits (the free plan's US$100 until 03/06/27). Its key sits in Supabase as `AC_BEDROCK_API_KEY`, like the others. ac-chat calls Bedrock in Singapore through the global route, `global.amazon.ergo-1.0`, the only way Ergo answers from Singapore.
- Ergo reads text only. Photos and PDFs are held back with the usual note; text files go in as text. It always reasons, and its reasoning folds under the reply as "Reasoning (billed as output)". It gets at least 16,384 output tokens so the reasoning does not crowd out the answer.
- Prices: US$1 in and US$3 out per million tokens (global route, Standard tier, AWS's Ergo pricing page on 03/12/26), with the US-only route at US$1.10 and US$3.30. Usage links to the AWS billing page.
- If AWS refuses Ergo for the account (the free plan, model access, or a key without Bedrock permissions), the reply says so in plain words and gives AWS's reason. That is a new error kind, `no_access`. In a group chat, Ergo then sits out the rest of the run.
- The fortnightly price run now covers Ergo too: its model card and pricing page, global ids only.
- Migration 0004 lets `ac.usage` and `ac.prices` take the provider `amazon`. Applied through the Supabase SQL editor.

## v0.11.2, 03/12/26 2302 hrs
- Gemini watches a video once. After its reply, every later turn (a message you type, Ask ... to reply, Another round) sends only the chat text, so continuing the conversation no longer pays for the video again. The line above the message box says so. Paste the link again if you want Gemini to look again.
- In "AI 2 replies to AI 1", once AI 2 has replied you get two choices under the message box: "Ask Gemini to reply to ChatGPT" (AI 1 alone, named by your AIs) or "Another round between the two AIs" (both, AI 1 first). Before AI 2 has spoken, only "Ask ChatGPT to reply to Gemini" shows.

## v0.11.1, 03/12/26 2236 hrs
- Calling in a second AI after the first has answered now works: in "AI 2 replies to AI 1" the button reads "Ask ChatGPT to reply to Gemini" (with your two AIs' names) and only the second AI speaks, so the first is not run again and a video is not sent again. After that the button is "Another round between the two AIs" as before.
- Fixed: "Another round" re-ran the first AI on its own last reply, which Gemini refuses ("Requests ending with a model turn are not supported"). A call now always ends with a turn for the AI to answer.
- That refusal was shown as "Gemini does not offer the model"; ac-chat no longer reads "model turn" as a missing model. Deployed as Supabase version 13.
- The page check now covers both; one older phone check (Prices cards) is known to fail now and then in the test browser, on main too.

## v0.11.0, 03/12/26 2209 hrs
- Gemini watches YouTube videos. Paste a public YouTube link into your message (watch, youtu.be, Shorts or live links) and Gemini gets the video along with your text, so you can ask it to walk you through it. Gemini fetches the video from YouTube itself; nothing is downloaded or kept.
- A line above the message box says who will watch the video and about how many tokens a minute it costs, with a Video detail choice: Standard (about 5,700 tokens a minute on Gemini 4), Light (one frame every 5 s, about 2,340) or High (sharper frames, about 18,300). It also says the video is sent again with each message.
- Claude, ChatGPT, DeepSeek and Qwen get the link as text only and are told they cannot watch it, so they do not pretend; the reply carries a note saying so. In "AI 2 replies to AI 1" Claude can review Gemini's walkthrough.
- Group chat: a Gemini member watches a shared video once; the others get the link. A video Gemini could not watch is not sent again.
- Each reply shows how many of its tokens were the video, and Usage shows the video tokens in the chat with a cost estimate (Google lists YouTube links as free of charge while in preview).
- Clear errors for a private, unlisted or removed video, for the free tier's 8 hours of YouTube a day (it says the key is still on the free tier and how to turn on billing), and a hint to use Light when a long video runs past the time limit.
- ac-chat passes YouTube links to Gemini as video parts, with media resolution and frame rate for Light and High, and reports the video tokens. Deployed as Supabase version 12.

## v0.10.0, 03/12/26 1458 hrs
- Pictures a model makes now show under its reply as a card with Download, which saves the exact file. Before, a picture was billed and then dropped without a word.
- Nothing a model is paid for is dropped: reasoning text folds under the reply as "Reasoning (billed as output)", and anything else the page cannot show is named in a notice that says it was billed.
- Group chat does the same. A member that answers with only a picture posts it (it is not counted as a pass), and the others are told it posted an image.
- Gemini's image models (Nano Banana, ids ending -image) are listed under More models, priced at the image output rate: gemini-3.1-flash-image US$0.50 in, 60 out; gemini-3-pro-image 2 in, 120 out; gemini-2.5-flash-image 0.30 in, 30 out (per million tokens, Gemini's pricing page on 03/12/26). The fortnightly price run now keeps their prices current; it still never adds them to the picks.
- Download chat now offers Markdown or PDF, on both screens. The PDF is a laid-out copy with AI names in their colours, formatted replies, photos and images, made through Chrome's print window (Save as PDF).
- ac-chat passes on images, reasoning and other output parts, and asks Gemini image models for pictures. Deployed as Supabase version 11.

## v0.9.1, 03/12/26 1426 hrs
- Each AI keeps one colour everywhere, whichever slot it is in: Claude clay, ChatGPT violet, Gemini blue, DeepSeek pink, Qwen gold. The same colours mark group chat members.
- The top of each reply carries a faint wash of its AI's colour; group chat bubbles get a fainter one.
- Two AIs from the same provider share the colour, and their tiles read C1 and C2 (or G1, G2). A group member with its own name shows that name's first letter.
- The empty chat shows who you are talking to: the AI's tile, its name and model.
- The message box gets a cyan ring while you type in it. Send stays grey until there is something to send (it still works).
- Light mode: the canvas, header rows and cards now stand apart, borders show, and quiet text is darker (4.7:1 instead of 2.6:1).
- The static check now tests that every text colour and tile letter reaches 4.5:1 in both themes.

## v0.9.0, 03/12/26 1411 hrs
- aichat has its own sign-ins: garyaichat and ericaichat. Type gary or eric and your password; your travelboard logins no longer work here and are signed out with a message.
- Change password: the Password button (on a phone, ⋯ then Change password). Type the current password and the new one twice (at least 8 characters). The chat stays open.
- Usage shows "By person" above the table: Gary's month, Eric's and the total. Both of you see the same figures; the Usage button shows the total.
- Prices are one shared list. Gary saves and resets them; Eric sees them read-only.
- The AIs are told who they are writing for (Gary or Eric), in the file rule and the relay prompts.
- Nothing is remembered after the window closes: the AI picks, theme and group setup now last for the tab only, and older saved picks are cleared. A new window always starts at the defaults.
- The header line shows today's date and the time now, updating each minute, and who is signed in.
- Database (migration 0003): table ac.members lists the two sign-ins; ac_me tells the page who is signed in; the usage and price functions admit the members; Gary's 15 earlier usage rows moved to his new sign-in, so his month carries over.
- ac-chat admits only the two aichat sign-ins (deployed 03/12/26 as Supabase version 10).

## v0.8.2, 03/12/26 1242 hrs
- Prices of the picked models checked against the five providers' pricing pages on 03/12/26 (fortnightly scheduled run).
- gemini-4-carbon: price added, US$4 in, 20 out per million tokens.
- gemini-4-neon: price added, US$3 in, 15 out per million tokens.
- Recorded the models each provider lists today (price-run/known-models.json), so later runs can spot new ones.

## v0.8.1, 03/12/26 1238 hrs
- Prices now keep themselves current. A scheduled run on the 1st and 15th of each month (0947 hrs) checks the prices of your picked models on the five providers' pricing pages, updates any that changed, and adds newly released models to the picks with their prices (your defaults stay). It releases a patch version through a pull request and merges it when the checks pass; a price that moves by more than half, or more than two new models from one provider, waits for you.
- A price you save in Prices still wins, unless the run changed that built-in price after you saved it: then the newer price applies, and the row's date tooltip says so. Reset clears your saved price.
- A picked model's price age counts from the last check, so the 45-day amber flag means the run has not managed to check it.
- The run's procedure and helper are in price-run/ (README.md, apply.mjs), tested by checks/price-run.test.mjs.

## v0.8.0, 03/12/26 1232 hrs
- Group chat is now inside the page. The title is a toggle, "AI chat | Group chat"; switching never clears either chat, and while the group runs in the background the toggle shows a green dot and the round.
- Up to 3 AIs take turns in rounds about the Group notice (on the same header button as Instructions). Each message is capped at Max characters, and an AI can pass ("read it and passed").
- Row 2 shows the group name, the members' chips and "rounds · characters max". Set up opens a panel on the right (a full sheet on a phone) for the group name, members (name, provider, model, persona), rounds, max characters and My name. Changes apply from the next speaker, and each AI is told what changed.
- A status bar above the composer shows the round and who is typing, with Start, Pause, Resume or "N more rounds".
- Jump in at any time: your message, with any photos, PDFs or text files, goes in before the next speaker. The AIs are told a real person joined.
- An AI that runs out of credit, or has no key or model, says so once and sits out the rest of the run; its chip says "Out of credit". Resume tries it again.
- Each round's divider shows its tokens and cost, and the setup panel shows each member's running cost. Group replies count in the usage meter.
- Download chat on Group chat saves the transcript as Markdown, in the same format as the old group chat. New chat clears only the screen you are on.
- The group setup is kept in this browser like the AI picks. The group notice and messages are never kept.
- Prices now shows only your picks, the group defaults, models used this month and prices you saved. Every other model is folded under "More models"; a search looks through both.
- Group members default to Claude Haiku 5.5, Gemini 4 hydrogen and gpt-6-luna. DeepSeek and Qwen members default to deepseek-flash and qwen3.8-flash.

## v0.7.1, 03/12/26 1225 hrs
- Shorter model lists, from Gary's picks. Claude: Opus 5.5 (default), Sonnet 5.5, Haiku 5.5, Fable 5.2. ChatGPT: gpt-6.2-sol (default), gpt-6.2-astra, gpt-6.1-terra, gpt-6-luna. Gemini: gemini-4-hydrogen (default), carbon, neon. DeepSeek: deepseek-flash (default), deepseek-v4-pro. Qwen: qwen3.8-flash (default), qwen4-max.
- Every other model a provider offers stays folded under "More models ▸" in the model list; picking it opens a second list. "Other model id..." still takes any id.

## v0.7.0, 03/12/26 1212 hrs
- Prices you can keep current yourself. The usage panel has a Prices section: one row per model (every built-in, suggested and live model, and any used this month), with input and output price in US$ per million tokens, the date it was set, and a link to that provider's pricing page.
- Save stamps today's date and every total, past days of the month included, follows at once. Reset to default goes back to the price built into the page. A 0 price is allowed and shows as "free"; anything that is not a number of 0 or more is refused.
- Models with no price sit at the top, marked "no price". Prices over 45 days old show in amber.
- The usage panel says "Prices as of" the oldest price behind this month's models. Over 45 days old it reads "Prices may be out of date. Check them in Prices." and the Usage button (the ⋯ menu on a phone) gets an amber dot.
- The "no price on file" note has a Set a price link that jumps to the first model without one.
- On a phone each price row is a card.
- Your prices are kept in Supabase table `ac.prices` (migration 0002, run by Gary in the SQL editor on 03/12/26), read and written only through Gary-only functions `ac_prices_get`, `ac_prices_set` and `ac_prices_reset`. Prices only, never chat text.

## v0.6.0, 03/12/26 1200 hrs
- Redesign from Gary's brief and design canvas of 03/12/26. Three close blue-charcoal surfaces and no grid; the composer floats as a panel as wide as the chat.
- Header row 1 now holds everything for the whole chat: Instructions, the usage meter, Download chat, New chat, a theme button and Sign out. The theme button cycles Auto, Light and Dark and says which is on.
- Context is now Instructions. The button reads "Instructions · on" with a green dot when there is text, and one line of it shows at the top of the chat with an Edit link. Save chat is now Download chat.
- Row 2 is AI setup only. Each AI is a chip with a colour tile (amber for AI 1, violet for AI 2), the provider and the model id; clicking it opens the provider and model choice. AI 2's chip has an × to remove it.
- Cyan is now only for Send, links and edit actions. The same colour tile heads each reply.
- Your message spans the chat width above the replies. Replies read up to 1120 px wide, or two columns up to 1400 px side by side.
- The empty chat has a larger icon and heading, and the privacy note ends "Use Download chat to keep a copy."
- When an AI runs out of credit, or its free quota, its chip says "Out of credit" until a call to it succeeds again.
- Fix: switching from side by side to "AI 2 replies to AI 1" mid chat now gives each AI the other's earlier replies, labelled, and tells them the mode changed.
- Phone: icon buttons for Instructions and New chat, a ⋯ menu for Usage, Download chat, Theme and Sign out, one bar summarising the AIs, side-by-side replies under two tabs, and a two-row composer.

## v0.5.0, 03/12/26 1047 hrs
- The AI can hand you files. Every AI is now told to put any file it writes (a .md note, a script, a CSV) in one block labelled with the file name. The page shows each one as a file card with the name, size, Copy and Download, and Download saves it under that name. Markdown and text files wrap on a phone; code keeps its lines.
- Save .md under each reply downloads that reply as a Markdown file, named after the AI and the time.
- Files are built in the browser when you press Download; nothing is stored.

## v0.4.1, 03/12/26 1023 hrs
- Look retuned to Gary's revised aesthetic spec of 03/12/26. Nothing works differently.
- Surfaces: the chat area is darkest; the header, composer, message box and dropdowns each sit one shade lighter, with one border colour throughout. Cyan stays on Send, the chosen theme and other selected states.
- The grid on the top row is fainter still.
- Header rows are 55 and 45 px on a desktop, with every control 32 px high and the same 7 px corners. Provider and model boxes are wider (120 and 205 px) and set in a heavier weight than the actions around them.
- The usage meter has a quiet filled box; Save chat, New chat and Sign out are plain text actions with a soft hover.
- The empty chat has a 30 px icon and better spaced heading, instruction and privacy note.
- Composer: File, Photo and Camera are 38 px outlined buttons, the message box 40 px with its own fill and a thin border, and Send a 40 px cyan button that lightens on hover. On a phone the attach buttons sit above the message box.
- Type: Source Sans 3 for the interface (now with a 500 weight), IBM Plex Mono for the version, model ids, token counts and costs, each with fallbacks.

## v0.4.0, 03/12/26 1011 hrs
- New look, from Gary's interface notes of 03/12/26: a calmer dark theme (deep blue-grey background, slightly raised panels, one border colour, muted cyan kept for Send and for what is active or selected). Light and Auto follow the same rules.
- The graph-paper grid is now faint and only on the top strip.
- The top strip shows the version and time in small type above a clearer title, with the theme switch and Sign out grouped quietly on the right.
- The second row reads as two groups: the AI choice on the left, and Context, the usage meter, Save chat and New chat on the right. Controls share one height and one corner radius.
- Three button weights: solid cyan for Send, outlined for File, Photo, Camera and Context, plain text for Save chat, New chat and Call in a second AI.
- File, Photo and Camera sit on the same line as the message box, with small icons, in one panel with Send. The message box has a soft fill instead of a strong outline.
- The empty chat shows a small icon, "Start a chat", and the note that nothing is saved in smaller type.
- Technical details (version, model ids, token counts, costs) use IBM Plex Mono; everything else stays in Source Sans 3.

## v0.3.1, 03/12/26 0940 hrs
- DeepSeek now reads photos on deepseek-flash, which its API accepts (DeepSeek's vision guide, read 03/12/26). Other DeepSeek models stay text only, with the same warning as before; DeepSeek takes no PDFs.
- The warning about what an AI cannot see now follows the model you pick, not only the AI.
- ac-chat v5 deployed with this release.

## v0.3.0, 03/12/26 0912 hrs
- File, Photo and Camera buttons above the message box attach photos, PDFs (up to 8 MB) and plain-text files to a message. Photos are shrunk to 1568 px on the long edge; on a PC, Camera uses the webcam. Word and Excel files are refused with a note to save them as PDF.
- Claude, ChatGPT and Gemini see photos and PDFs; Qwen sees photos on its vision models; DeepSeek gets text only. When an AI cannot see an attachment, the page says so before you send and under the reply, and the AI is told what was attached. Text files go to every AI as text.
- Context: type background or load a .md file; every AI in the chat reads it before your messages, for the whole chat.
- Save chat downloads the whole chat, with the context, as a Markdown file made in the browser.
- Qwen's vision models now show in its model list. A model that cannot read images says so in plain words.
- ac-chat v4: passes photos and PDFs to each provider in its own format, keeps nothing, and takes up to 200 000 characters of system text for the context.

## v0.2.2, 03/12/26 0140 hrs
- A Gemini model that is not on the free tier at all (Google answers "limit: 0", for example gemini-4-neon) now says billing is needed for it, instead of "used up for today", and is marked "(not available)" in the picker.
- gemini-4-argon (closed to new keys) is replaced in Gemini's suggestions by gemini-4-carbon, which Google names as its successor. No price on file for carbon yet.

## v0.2.1, 03/12/26 0122 hrs
- Gemini now starts on gemini-4-hydrogen, which answers on your key; the flash models were failing (not available to new keys, or overloaded). gemini-4-argon and gemini-3.8-flash stay as suggestions.
- The usage meter now prices gemini-4-hydrogen at US$1.50 in and US$7.50 out per million tokens (list price, 03/12/26).
- ac-chat v3 deployed 03/12/26 0122 hrs with v0.2.0 (Supabase version 6).

## v0.2.0, 03/12/26 0120 hrs
- Usage meter. The Usage button shows this chat's cost and the month to date (for example "Chat US$0.0123 · Dec US$1.20"); open it for a table per AI and model with tokens in, tokens out and estimated US$, for this chat and for the month.
- Each reply shows its tokens and estimated US$. A reply stopped or failed part way is estimated at 4 characters a token and marked ~.
- Costs are estimates from list prices noted 03/12/26, with links to each provider's billing page for the real charge. A model with no price on file shows tokens and "no price".
- Month totals are kept in Supabase as token counts only (provider, model, tokens, time), never text: aichat migration 0001 (schema ac, applied 03/12/26) and ac-chat v3, which writes one row per reply as you. Gemini's thinking tokens now count as output, as Google bills them.
- A used-up free quota (Gemini, Qwen) now says so: Gemini's says it resets at midnight US Pacific time (1600 hrs Singapore), Qwen's says free quota is per model and does not refill. A per-minute limit on a free tier says wait a minute, not out of credit.
- When you switch AI part way through a chat, the new AI still reads the whole chat, but replies from the earlier AI now reach it labelled with that AI's name and model (for example "[DeepSeek, deepseek-flash]: ..."), so it no longer takes them as its own.
- A model that answers "not found" (for example gemini-2.5-flash, which Google still lists but no longer gives new keys) is marked "(not available)" in the picker for the rest of the session.
- Qwen's suggested models are now qwen4-max, qwen-plus and qwen3.8-flash (qwen-turbo is not on the current price list).

## v0.1.1, 03/12/26 0056 hrs
- When a call fails, the reply card now says which AI failed and why, in plain words: no key set (names the Supabase secret to add), key not accepted, out of credit or over the usage limit, too many requests, unknown model, blocked by the content filter, service down, chat server unreachable, or sign-in expired. The provider's own message shows below as details.
- A failed or stopped reply has a Retry button.
- An AI that goes silent ends after 150 s with a message, instead of waiting for ever. An empty reply, or one cut off at the length limit, says so.
- When a provider's key is missing or not accepted, the model picker says so as soon as you choose that AI.
- ac-chat v2: sorts each provider's failure into one of these kinds and reports why a reply stopped early.

## v0.1.0, 03/12/26 0043 hrs
- First version. Sign in with your travelboard login; pick Claude, ChatGPT, Gemini, DeepSeek or Qwen and a model, and chat. Replies stream in and show time taken and tokens.
- Call in a second AI: side by side (both answer each message on their own) or AI 2 replies to AI 1, with "Another round" to let them carry on.
- Model pickers offer suggested ids and each provider's live list; "Other model id" takes any id.
- Nothing is saved: the chat lives in the tab and ends when you close or reload it. Closing the tab also signs you out.
- Keys stay in Supabase: Edge Function ac-chat v1 in the travelboard project holds them as AC_* secrets and admits only your account.

## Brief, 03/12/26 0029 hrs
- Gary's brief: a chat page that loads in Chrome from any PC, with a model selector that calls Claude, ChatGPT, Gemini, DeepSeek or Qwen through their APIs. Chat with the AI chosen; call in at most two, both ways (side by side, and the second responding to the first). No chat history or memory kept: everything ends when the chat ends. API keys stored somewhere safe.
