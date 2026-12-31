// SOURCE OF RECORD: ac-chat, the API chat's key-holding proxy (aichat repo).
//
// Lives in the travelboard Supabase project by Gary's decision of 02/12/26 (free plan at its
// 2-project limit). Kept apart by name: function ac-chat, secrets AC_*; its only database
// access is one usage row per reply through public.ac_usage_add (see Usage below).
//
// One call per AI reply. POST { provider, model, system?, messages, max_tokens?, thinking?,
// reasoning_summary? } (thinking: the level picked in the page, see Thinking below) with the
// message content either text or a list of parts: { type: "text", text }, { type: "image",
// mime, data } or { type: "pdf", name, data } (data base64). Attachments pass straight to the
// provider in its own format and are not kept here (Gary, 03/12/26). Gemini also takes
// { type: "video", url } with a public YouTube link (v0.11.0): Gemini fetches and watches the
// video itself, nothing is downloaded here; video_detail "auto" (the default; Helium skims),
// "standard" (every frame), "light" (low resolution, one frame every 5 s) or "high" sets how
// many tokens it costs, and start / end (whole seconds, v0.31.0) on a video part have only that
// part watched. search: true (v0.32.0) lets Claude, ChatGPT or Gemini Helium search the web in this
// call, at most 3 times (Gemini takes no limit); nothing searches without it. Then the
// signed-in user's JWT (verify_jwt on). Only aichat's two sign-ins (ALLOWED_USERS) are allowed. The function calls
// the provider with the key from its AC_* secret, streams the reply back and keeps nothing itself. What the
// provider keeps is its own matter: README, "Privacy: who keeps what".
//
// Gemini Omni (v0.23.0) makes videos: POST { provider: "gemini", model: "gemini-omni-...",
// messages, vid: { secs, res, aspect }, prev? } starts a job, { ..., job } goes on waiting for
// one; the stream adds {"job":id}, {"wait":s}, {"vid":{"mime","data"}} and iid on done (see
// "Gemini Omni video" below).
//
// A ChatGPT reply that outlives one call (v0.53.0): carry: true on the first call lets it run at
// OpenAI on its own. {"started":id} names it; before this function's own time is up the stream ends
// with {"carry":{...}} instead of done, and the page sends that back as { provider, model, carry }
// to get the rest of the same reply; {"wait":s} says that it is still being written. See "ChatGPT
// replies longer than one call" below.
//
// A Gemini 4 or Helium reply that outlives one call (v0.57.0): hops: true writes it in stretches.
// {"more":{"token","used","size"},"usage":{...}} ends a call whose stretch is full; the page sends the
// same request again with hop: that object. See "Gemini replies longer than one call" below.
//
// Or POST { action: "models", provider } to list the provider's live model ids, so the page
// never depends on a hand-kept list: reply { models: [{ id, name? }] }.
//
// Reply: a stream of newline-delimited JSON objects:
//   {"t":"text piece"}                    as the answer arrives
//   {"img":{"mime":"image/png","data":"base64"}}  an image the model made (v0.10.0)
//   {"think":"text piece"}                reasoning text the provider returns (billed)
//   {"other":"kind"}                      any other output part the page cannot show, named
//                                         (Gary, 03/12/26: nothing that was paid for is
//                                         ever dropped silently)
//   {"query":"text"}                      what a web search looked for (v0.32.0)
//   {"src":{"url":"...","title":"..."}}   a page the reply cites, once each (v0.32.0)
//   {"done":true,"usage":{"in":n,"out":n},"stop":"..."} at the end (usage when the provider
//                                         gives it; stop only when the reply did not end
//                                         normally: length, blocked; usage.video: the input
//                                         tokens a watched video took, part of in; usage.img:
//                                         the output tokens that were images, part of out;
//                                         usage.looks: how many times Helium's auto mode
//                                         looked into a video, v0.26.1; usage.cread and
//                                         usage.cwrite: input tokens Bedrock read from and
//                                         wrote to its prompt cache, part of in, v0.29.1;
//                                         cread also for Grok, v0.30.0; usage.search: web
//                                         searches made, each with a fee, and usage.pages:
//                                         the input tokens they brought in, part of in and
//                                         an estimate for ChatGPT, v0.32.0)
//   {"error":"kind","message":"..."}      on failure (may follow some text)
// Errors before the stream starts come back as plain JSON { error, message } with 400 bad
// request, 401 not signed in, 403 not allowed, 500 key not set, 502 provider failed.
// error is one kind: no_key, key_format, key_rejected, no_access, account_blocked, no_credit, budget, not_free, free_quota, rate_limit, no_vision, video_unavailable, carry_lost, model_not_found, no_search, bad_level, bad_image, needs_verification,
// blocked, provider_down, network, timeout, stream, bad_request, signin, forbidden.
//
// Usage: after each reply the function writes provider, model and token counts (never text)
// through public.ac_usage_add, as the caller.
//
// Change history: CHANGELOG.md in the aichat repo.

// aichat's own sign-ins (Gary, 03/12/26): the same two as ac.members in migration 0003.
// Gary's travelboard sign-in is no longer admitted.
const ALLOWED_USERS = new Set([
  'a1e638be-09d0-44f3-8cf7-54fc441d0525', // garyaichat@travelboard.local
  'ce511d8f-6062-48b8-9576-43cc0c5787aa', // ericaichat@travelboard.local
]);
const ALLOWED_ORIGINS = [/^https:\/\/jeuron-hue\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const WALL_MS = 140_000; // Supabase stops a function at 150 s (free plan); end cleanly before that

// ---------- ChatGPT replies longer than one call (v0.53.0, Gary 30/12/26) ----------
// A long gpt-6.3-astra reply was cut off at the 140 s limit, already paid for. OpenAI's background
// mode (developers.openai.com/api/docs/guides/background, read 30/12/26) runs a reply on OpenAI's side
// whether or not anyone is connected, at the normal price: background: true with stream: true, then
// GET /v1/responses/{id}?stream=true&starting_after=<last sequence_number> for the rest of the stream,
// GET /v1/responses/{id} for its state, POST .../cancel to stop it (twice is fine). With store: false
// OpenAI keeps the reply "roughly 10 minutes" and then deletes it (guides/your-data, same day).
// - Only a call with carry: true runs this way. After CARRY_MS this function ends its stream with
//   { carry } and the page calls again with it: one reply, billed once, over as many calls as it takes.
// - A stream that breaks, or that OpenAI will not resume (users report a refusal once a reply is 5
//   minutes old), is followed by asking for its state every 5 s; the finished text then comes in one
//   piece, minus what the page already has.
// - When the page goes (Stop, tab closed) the reply is cancelled at OpenAI, so it costs no more.
// Overlap (v0.56.0): Gary's first long reply (663.7 s, 30/12/26) stood still for 38, 69, 86, 94 and
// 102 s after each hand-over: that long passed before OpenAI's resumed stream gave its first new
// event. OpenAI's guide gives no figure, so take it as measured, not as a rule. With overlap: true a
// call sends { next } early (NEXT_MS) and goes on streaming to the end of its own time, while the page
// opens the next call, which does its waiting meanwhile. Text and reasoning carry their place (at), so
// the page takes each character once, from whichever call has it first.
// - The call that has not sent { next } owns the reply: it alone records the usage, cancels at OpenAI
//   when the page goes, and reports a failure. One that has sent it ends quietly, or, when it sees the
//   end of the reply, with { over, usage }, so the page need not wait for the owner to catch up.
const RESPONSES = 'https://api.openai.com/v1/responses';
// checks/fn.test.mjs shortens both through globalThis.acCarryTiming, which nothing sets when deployed.
const carryMs = () => (globalThis as any).acCarryTiming?.hand ?? 110_000;
const NEXT_MS = { first: 60_000, later: 30_000 };
const nextMs = (first: boolean) => (globalThis as any).acCarryTiming?.next ?? (first ? NEXT_MS.first : NEXT_MS.later);
const lapMs = () => (globalThis as any).acCarryTiming?.lap ?? WALL_MS;
const carryPollMs = () => (globalThis as any).acCarryTiming?.poll ?? 5_000;
// Where the page has got to: the reply's id, the last event it has, how many characters of text (t)
// and reasoning (th) and how many searches (s) reached it, the characters that went in (in), whether
// a blank line is due after a search (gap), and whether files went in too (att). No chat text.
type Carry = { id: string; after: number; t: number; th: number; s: number; in: number; gap: boolean; att: boolean; ended?: boolean };
const CARRY_ID = /^resp_[A-Za-z0-9_-]{1,200}$/;
function carryBad(b: any): string | null {
  if (b.overlap != null && typeof b.overlap !== 'boolean') return 'bad overlap';
  if (b.carry == null || b.carry === false) return null;
  if (b.provider !== 'openai') return 'only ChatGPT can carry a reply on';
  if (b.carry === true) return null;
  const c = b.carry;
  if (typeof c !== 'object' || typeof c.id !== 'string' || !CARRY_ID.test(c.id)) return 'bad reply id';
  if (b.cancel === true) return null;
  for (const k of ['after', 't', 'th', 's', 'in']) if (!Number.isInteger(c[k]) || c[k] < 0 || c[k] > 1e9) return `bad ${k} in carry`;
  return typeof c.gap === 'boolean' && typeof c.att === 'boolean' ? null : 'bad carry';
}

// ---------- Gemini replies longer than one call (v0.57.0, Gary 01/01/27) ----------
// A gemini-4-neon reply spent all of its 16,000 tokens thinking and brought no answer, in 125.9 s: at
// that speed a higher limit alone would have run into the 140 s of one call. Google's thinking guide and
// long decode guide (aistudio.google.com/docs/thinking and docs/long-decode.md.txt?generate-content=true,
// read 01/01/27):
// - maxOutputTokens counts thinking and answer together, and thinking has no cap of its own.
// - A reply that ends with MAX_TOKENS carries candidates[0].continuationToken. The same request with
//   that token (top level) and a higher maxOutputTokens goes on from there, also in mid thought. The
//   limit counts over all the calls, each call's usage is its own, and "nothing is stored on the server".
// - What was written so far is input again in the next call, at 5% of the input price from the cache.
// So with hops: true a call gets a limit it can reach in time, HOP_FIRST tokens and then as many as the
// speed of the last call allows, up to the reply's own limit (max_tokens). Each call records its own
// usage. Nothing goes on by itself past that limit: the token then goes to the page with { done }, for
// its Go on button. Not for videos (sent once only), web search or images.
const HOPS = /^gemini-(4|helium)/;
const HOP_FIRST = 8_000, HOP_MIN = 4_000, HOP_MAX = 14_000, HOP_MS = 100_000, HOP_CEILING = 131_072;
type Hop = { token: string; used: number; size: number };
function hopBad(b: any): string | null {
  if (b.hops != null && typeof b.hops !== 'boolean') return 'bad hops';
  if (b.hop != null && b.hops !== true) return 'hop needs hops';
  if (!b.hops) return null;
  if (b.provider !== 'gemini' || !HOPS.test(b.model) || IMAGE_MODEL.test(b.model)) return 'only Gemini 4 and Helium write a reply in stretches';
  if (b.search || hasVideo(b.messages)) return 'a reply with a video or a web search is one call';
  const h = b.hop;
  if (h == null) return null;
  if (typeof h !== 'object' || typeof h.token !== 'string' || !h.token || h.token.length > 20_000_000) return 'bad token in hop';
  if (!Number.isInteger(h.used) || h.used < 1 || h.used > HOP_CEILING) return 'bad used in hop';
  if (!Number.isInteger(h.size) || h.size < HOP_MIN || h.size > HOP_MAX) return 'bad size in hop';
  return null;
}
const hopTotal = (b: any) => Math.min(Math.max(Number(b.max_tokens) || 8000, 256), HOP_CEILING);
const hopLimit = (b: any) => Math.min(hopTotal(b), b.hop ? b.hop.used + b.hop.size : HOP_FIRST);

type Part = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string } | { type: 'pdf'; name?: string; data: string } | { type: 'video'; url: string; start?: number; end?: number };
type Msg = { role: 'user' | 'assistant'; content: string | Part[] };
const IMAGE_MIME = /^image\/(jpeg|png|webp|gif)$/;
const MAX_DATA = 14_000_000; // base64 characters of attachments in one call (about 10 MB)
// YouTube links Gemini watches (v0.11.0). The page sends each as a plain watch link. Gemini's
// video guide (ai.google.dev, generate-content/video-understanding, updated 13/10/26): public
// videos only, at most 10 per request on Gemini 2.5 and later, free tier 8 hours a day.
const YOUTUBE = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;
const MAX_VIDEOS = 10;
// Detail per Gemini's media resolution guide (13/10/26): on Gemini 3 and 4 a video frame is 70
// tokens by default and at low, 280 at high, plus 25 audio tokens a second; frames at 1 a second.
// light = low resolution and one frame every 5 s, for long videos.
// auto (v0.27.1): Helium's auto mode, below; on any other model it watches like standard.
const VIDEO_DETAIL: Record<string, { res?: string; fps?: number }> = {
  auto: {},
  standard: {},
  light: { res: 'MEDIA_RESOLUTION_LOW', fps: 0.2 },
  high: { res: 'MEDIA_RESOLUTION_HIGH' },
};
const hasVideo = (msgs: Msg[]) => msgs.some((m) => typeof m.content !== 'string' && m.content.some((x) => x.type === 'video'));
// Auto video (v0.26.0, Gary 19/12/26). Google's video guide (aistudio.google.com/docs/video-understanding,
// read 19/12/26): Gemini Helium routes each video by length, short ones static (1 frame a second)
// and long ones agentic (the model reads the transcript and loads only the parts it needs, up to
// 88% fewer tokens). Only the Interactions API takes "processing": "auto" on a video part; the
// generateContent call used for every other Gemini reply stays static. So a Helium turn that
// carries a YouTube link at Auto detail (v0.27.1; Standard before that) goes to POST
// /v1beta/interactions, streamed, with store: false (Google stores no copy to fetch later;
// its 55-day misuse logs still apply). A call with no
// video_detail counts as auto. Standard (every frame, Gary 19/12/26), Light and High keep the
// static generateContent route, since auto takes no frame rate or resolution of its own.
const AUTO_VIDEO = /^gemini-helium/;
// Part of a video (v0.31.0, Gary 25/12/26): a video part may carry start and end, in whole seconds.
// The same guide (read 25/12/26): start_offset and end_offset go in the video part's processing
// object, in static mode only (never with auto), an end past the video clamps to its end, a start
// past it is a 400, and only the clip is billed. A call with a part goes to the Interactions API
// for every Gemini model, because generateContent's videoMetadata was reported to cut a YouTube
// link's frames but not its audio (discuss.ai.google.dev topic 178970, 19/08/26). Each video is set
// on its own: in one call a whole video at Auto still skims. An image model has no video route
// through Interactions here, so it is refused a part rather than billed for the whole.
const MAX_VIDEO_SECS = 86_400;
const isPart = (x: Part) => x.type === 'video' && (x.start != null || x.end != null);
const hasPart = (msgs: Msg[]) => msgs.some((m) => typeof m.content !== 'string' && m.content.some(isPart));
const IA_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// Amazon Ergo (v0.12.0, Gary 03/12/26) runs on Amazon Bedrock. Its model card
// (docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html, read 03/12/26):
// text in and out only, always reasons, called through a cross-Region inference profile
// (global.amazon.ergo-1.0; in-Region calls are refused) on bedrock-runtime. Reasoning shares
// the output budget, and the card asks for at least 8,192, so Ergo gets at least ERGO_MIN_OUT.
// The secret AC_BEDROCK_API_KEY holds one of two things (v0.12.1):
// - "<access key id>:<secret access key>" of an IAM user: calls ConverseStream, signed with
//   AWS Signature Version 4. Gary's free-plan AWS account runs under AWS's project SCPs, which
//   deny bedrock:CallWithBearerToken (so Bedrock API keys are refused) but allow
//   bedrock:InvokeModel* in us-east-1 and us-west-2
//   (docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html, 03/12/26).
// - a Bedrock API key: Chat Completions on bedrock-runtime/openai/v1 with it as bearer token,
//   for an account whose rules allow API keys.
// Grok via Vercel AI Gateway (v0.30.0, Gary 24/12/26): provider 'grok', model spacexai/grok-4.7,
// OpenAI-style Chat Completions at ai-gateway.vercel.sh/v1 with the AI Gateway key in
// AC_VERCEL_API_KEY (Bearer). The reasoning text streams as delta.reasoning. stream_options is not
// sent: Vercel's streaming page does not say it is accepted, so a reply without a usage object is
// counted as an estimate. Read 24/12/26: vercel.com/ai-gateway/models/grok-4.7
// (US$2 in, 6 out, 0.50 cached in per million tokens; text and images in; bought credit only, not
// Vercel's free tier) and docs.grok.com/developers/models/grok-4.7 (reasoning effort low, medium,
// high, xhigh, default high; no way to turn it off given). Usage is recorded as provider 'vercel',
// which the ac tables already admit. Ergo via Vercel (provider 'vercel', v0.14.0) was taken out on
// 30/12/26 (v0.55.0, Gary): two of its hosts promise nothing on keeping or training on the text, and
// Amazon's own route does. Its usage rows stay. The key reaches every model Vercel sells, so only
// Grok's ids are let through (GROK_ID).
const viaVercel = (p?: Provider) => p === 'grok';
const GROK_ID = /^(spacexai|xai)\/grok/i;
const DB_PROVIDER: Partial<Record<Provider, string>> = { grok: 'vercel' };
const BEDROCK_REGION = 'us-east-1';
const ERGO_MIN_OUT = 16_384;
type AwsCred = { id: string; secret: string };
// An IAM access key ID is AKIA (or ASIA) and 16 more capitals or digits; its secret is 40
// characters of letters, digits, / and +. Found wherever they sit in the secret (v0.12.2): a
// colon, space, comma or new line between them all work, and so does IAM's .csv text.
const awsCred = (key: string): AwsCred | null => {
  const m = /(?:^|[^A-Z0-9])(A[KS]IA[A-Z0-9]{16})(?![A-Za-z0-9])[\s\S]*?(?:^|[^A-Za-z0-9/+])([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+=])/.exec(key);
  return m ? { id: m[1], secret: m[2] } : null;
};
// When AC_BEDROCK_API_KEY is neither an access key nor a Bedrock API key (those start with
// ABSK, or bedrock-api-key- for a short-term one: AWS's "pre-defined prefix"), say what was
// found without showing the secret.
function bedrockKeyProblem(key: string): string | null {
  if (awsCred(key) || /^\s*(ABSK|bedrock-api-key-)/.test(key)) return null;
  const k = key.trim();
  const has = /A[KS]IA[A-Z0-9]{16}/.test(k) ? 'an access key ID but no 40-character secret access key after it' : 'no access key ID (AKIA followed by 16 capitals or digits)';
  return `AC_BEDROCK_API_KEY has ${has}. It holds ${k.length} characters, starting "${k.slice(0, 4)}". Put the Access key ID, a colon, then the Secret access key.`;
}

// AWS Signature Version 4 (docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html),
// with Web Crypto. Signs content-type, host and x-amz-date; the path is encoded once more,
// as every service but S3 expects.
const utf8 = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256hex = async (s: string) => hex(await crypto.subtle.digest('SHA-256', utf8.encode(s)));
async function hmac(k: ArrayBuffer | Uint8Array, s: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, utf8.encode(s));
}
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
async function sigv4(method: string, url: URL, body: string, cred: AwsCred, region: string, now = new Date()): Promise<Record<string, string>> {
  const service = 'bedrock';
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const path = url.pathname.split('/').map((x) => encodeURIComponent(x)).join('/');
  const query = [...url.searchParams].map(([k, v]) => [rfc3986(k), rfc3986(v)]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('&');
  const signed = 'content-type;host;x-amz-date';
  const canonical = [method, path, query, `content-type:application/json\nhost:${url.host}\nx-amz-date:${amzDate}\n`, signed, await sha256hex(body)].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256hex(canonical)].join('\n');
  let k = await hmac(utf8.encode('AWS4' + cred.secret), day);
  for (const part of [region, service, 'aws4_request']) k = await hmac(k, part);
  const sig = hex(await hmac(k, toSign));
  return { 'content-type': 'application/json', 'x-amz-date': amzDate, authorization: `AWS4-HMAC-SHA256 Credential=${cred.id}/${scope}, SignedHeaders=${signed}, Signature=${sig}` };
}
// Which providers take which attachment kinds through this proxy. Qwen's OpenAI-style endpoint
// takes images (on its vision models) but not PDFs. DeepSeek takes images on its Flash models
// only (deepseek-flash, per api-docs.deepseek.com guides/vision, read 03/12/26), no PDFs.
const TAKES: Record<Provider, { image: boolean; pdf: boolean }> = {
  anthropic: { image: true, pdf: true },
  openai: { image: true, pdf: true },
  gemini: { image: true, pdf: true },
  deepseek: { image: false, pdf: false },
  qwen: { image: true, pdf: false },
  amazon: { image: false, pdf: false },
  grok: { image: true, pdf: false },
};
const parts = (c: string | Part[]): Part[] => (typeof c === 'string' ? [{ type: 'text', text: c }] : c);
const textOf = (c: string | Part[]) => parts(c).map((x) => (x.type === 'text' ? x.text : '')).join('');
type Provider = 'anthropic' | 'openai' | 'gemini' | 'deepseek' | 'qwen' | 'amazon' | 'grok';

const SECRET: Record<Provider, string> = {
  anthropic: 'AC_ANTHROPIC_API_KEY',
  openai: 'AC_OPENAI_API_KEY',
  gemini: 'AC_GEMINI_API_KEY',
  deepseek: 'AC_DEEPSEEK_API_KEY',
  qwen: 'AC_QWEN_API_KEY',
  amazon: 'AC_BEDROCK_API_KEY',
  grok: 'AC_VERCEL_API_KEY',
};
const OPENAI_STYLE: Partial<Record<Provider, string>> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  qwen: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
  amazon: `https://bedrock-runtime.${BEDROCK_REGION}.amazonaws.com/openai/v1/chat/completions`,
  grok: 'https://ai-gateway.vercel.sh/v1/chat/completions',
};

const MODEL_LISTS: Record<Provider, string> = {
  anthropic: 'https://api.anthropic.com/v1/models?limit=1000',
  openai: 'https://api.openai.com/v1/models',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
  deepseek: 'https://api.deepseek.com/models',
  qwen: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models',
  // Bedrock's model ids for Ergo are inference profiles; list the ones this Region can call.
  amazon: `https://bedrock.${BEDROCK_REGION}.amazonaws.com/inference-profiles?typeEquals=SYSTEM_DEFINED&maxResults=1000`,
  // Public, no key needed; with the key Vercel adds availability. Filtered to Grok below.
  grok: 'https://ai-gateway.vercel.sh/v1/models',
};
// Ids that are not text chat models (images, speech, embeddings and so on).
// Vision chat models (qwen-vl and the like) stay in: they read photos.
// Gemini's image models (Nano Banana, ids ending -image) answer through generateContent like
// chat models, so they stay in from v0.10.0; other makers' image models use separate APIs.
// Nano Banana 3 (gemini-nano-banana-3, v0.21.0) has no -image in its id but is one of them.
const NOT_CHAT = /embed|imagen|veo|tts|audio|speech|realtime|transcri|whisper|dall|moderation|search|computer-use|robotics|aqa|ocr|rerank|omni|davinci|babbage|sora|lyria|native-audio|live/i;
const IMAGE_MODEL = /image|nano-banana/i;
const NANO_BANANA = /nano-banana/i; // takes no maxOutputTokens (Nano Banana 3 guide, 18/12/26)
// Image options (v0.22.0, Gary 18/12/26), Nano Banana only: the page sends image: { size?,
// aspect?, transparent? } with only what Gary changed from the defaults (1K, the model's own
// shape, an opaque background). They go in generationConfig.imageConfig as imageSize,
// aspectRatio and background "TRANSPARENT". Google's model page for gemini-nano-banana-3 (read
// 18/12/26) names imageConfig.background for generateContent and sizes 1K, 2K, 4K and 8K
// (uppercase K); imageSize and aspectRatio are the imageConfig fields of the earlier Gemini
// image models. A refusal of them comes back as bad_image.
const IMG_SIZES = new Set(['1K', '2K', '4K', '8K']);
const IMG_ASPECTS = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']);
function imageConfig(model: string, o: any): Record<string, unknown> {
  if (!NANO_BANANA.test(model) || !o) return {};
  const c: Record<string, string> = {};
  if (o.size) c.imageSize = o.size;
  if (o.aspect) c.aspectRatio = o.aspect;
  if (o.transparent) c.background = 'TRANSPARENT';
  return Object.keys(c).length ? { imageConfig: c } : {};
}

// Thinking (v0.13.0, Gary 03/12/26): the page sends thinking = off | minimal | low | medium |
// high | xhigh | max for a model whose picker offers it (the page knows which levels each model
// takes); no value leaves the provider's own default. Whatever reasoning the provider will hand
// back is always asked for, since it is billed either way. Read 03/12/26:
// - Claude (Anthropic API reference): adaptive thinking with output_config.effort; display
//   "summarized" returns a summary (the default "omitted" returns empty blocks). Opus 5.5 and
//   Fable cannot turn thinking off; Sonnet 5.5 turns it off with type "between_tools"; Haiku
//   5.5 and older 4.6+ models with type "disabled".
// - Gemini (ai.google.dev thinking guide): thinkingConfig.thinkingLevel on Gemini 3 and later,
//   includeThoughts returns thought summaries; thinking cannot be turned off.
// - ChatGPT (developers.openai.com reasoning guide): reasoning.effort and reasoning.summary on
//   the Responses API; Chat Completions returns no reasoning, so ChatGPT moved to Responses.
// - DeepSeek (api-docs.deepseek.com thinking mode): thinking.type enabled or disabled,
//   reasoning_effort low, high or max; reasoning in reasoning_content.
// - Qwen (Model Studio deep thinking): enable_thinking and thinking_budget; reasoning in
//   reasoning_content.
// - Ergo (Bedrock model card): reasoning_effort low to max ("none" is refused); summarized
//   reasoning.
const LEVELS = new Set(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const CLAUDE_ADAPTIVE = /^claude-(opus-(4-[678]|5)|sonnet-(4-6|5)|haiku-5|fable|mythos)/;
const CLAUDE_THINKS = /^claude-(opus-5|sonnet-5|haiku-5|fable|mythos)/; // thinking on by default
const OAI_REASONS = /^(gpt-[5-9]|o[1-9])/;
// Nano Banana 3 thinks at minimal, medium (its default) or high (aistudio.google.com model page, 18/12/26).
// Gemini Helium (gemini-helium, 18/12/26) has no number in its id: minimal, low, medium, high (its
// default) and xhigh (aistudio.google.com/docs/whats-new-gemini-helium, read 19/12/26).
const GEMINI_THINKS = /^gemini-(2\.5|[3-9]|helium|nano-banana-[3-9])/, GEMINI_LEVELS = /^gemini-([3-9]|helium|nano-banana-[3-9])/;
const QWEN_BUDGET: Record<string, number> = { minimal: 1024, low: 2048, medium: 8192 };
function claudeThinking(model: string, lvl?: string): Record<string, unknown> {
  if (!CLAUDE_ADAPTIVE.test(model)) return {};
  if (lvl === 'off') return { thinking: { type: /^claude-sonnet-5-5/.test(model) ? 'between_tools' : 'disabled' } };
  if (lvl) return { thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: lvl } };
  return CLAUDE_THINKS.test(model) ? { thinking: { type: 'adaptive', display: 'summarized' } } : {};
}
function geminiThinking(model: string, lvl?: string): Record<string, unknown> {
  if (!GEMINI_THINKS.test(model)) return {};
  return { thinkingConfig: { includeThoughts: true, ...(lvl && lvl !== 'off' && GEMINI_LEVELS.test(model) ? { thinkingLevel: lvl } : {}) } };
}
function chatThinking(p: Provider, lvl?: string): Record<string, unknown> {
  if (!lvl) return {};
  if (p === 'deepseek') return lvl === 'off' ? { thinking: { type: 'disabled' } } : { thinking: { type: 'enabled' }, reasoning_effort: lvl };
  if (p === 'qwen') return lvl === 'off' ? { enable_thinking: false } : { enable_thinking: true, ...(QWEN_BUDGET[lvl] ? { thinking_budget: QWEN_BUDGET[lvl] } : {}) };
  if ((p === 'amazon' || viaVercel(p)) && lvl !== 'off') return { reasoning_effort: lvl };
  return {};
}

// Web search (v0.32.0, Gary 25/12/26): only when the page sends search: true, which it does only for
// a Group chat Fact-checker whose "Search the web" box Gary ticked. Claude, ChatGPT and, from
// v0.38.2, Gemini Helium. Read 25/12/26:
// - Claude (web search tool guide): web_search_20250305 takes max_uses; usage.server_tool_use
//   .web_search_requests is the billed count; US$10 per 1,000, and what it reads is billed as input.
// - ChatGPT (web search guide, Responses API): tool web_search, capped by max_tool_calls; no count in
//   the usage, so the web_search_call items whose action is a search are counted; US$10 per 1,000,
//   and the page content at the model's input rate.
// - Gemini (Google Search and Interactions API pages): tool google_search on the Interactions API.
//   Google gives NO way to limit the searches in a call, so only the prompt asks for 3 at most. The
//   queries come in google_search_call steps, the cited pages as url_citation annotations. Billed
//   per query that is not empty, US$14 per 1,000 after 5,000 free a month. Google's pages do not
//   name Helium; it is the only Gemini model let through, for Gary's test call of 25/12/26.
const SEARCHES = new Set<Provider>(['anthropic', 'openai', 'gemini']);
const GEMINI_SEARCH = /^gemini-helium/;
const MAX_SEARCHES = 3; // Claude and ChatGPT: a hard limit the provider keeps

async function listModels(p: Provider, key: string): Promise<{ id: string; name?: string }[]> {
  const bad = p === 'amazon' ? bedrockKeyProblem(key) : null;
  if (bad) throw Object.assign(new Error(bad), { kind: 'key_format' });
  const cred = p === 'amazon' ? awsCred(key) : null;
  const headers: Record<string, string> =
    p === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : p === 'gemini' ? { 'x-goog-api-key': key }
    : cred ? await sigv4('GET', new URL(MODEL_LISTS[p]), '', cred, BEDROCK_REGION)
    : { authorization: `Bearer ${key}` };
  const res = await fetch(MODEL_LISTS[p], { headers, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${p} answered ${res.status}: ${providerMessage(text)}`), { kind: failKind(res.status, text, false, p) });
  const j = JSON.parse(text);
  let list: { id: string; name?: string }[];
  if (p === 'amazon') {
    list = (j.inferenceProfileSummaries ?? [])
      .map((m: any) => ({ id: String(m.inferenceProfileId), name: m.inferenceProfileName }))
      .filter((m: { id: string }) => /amazon\.ergo/i.test(m.id));
  } else if (p === 'gemini') {
    list = (j.models ?? [])
      // Gemini Omni (v0.23.0) answers through the Interactions API only, so it may not name generateContent.
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent') || /^models\/gemini-omni/.test(String(m.name)))
      .map((m: any) => ({ id: String(m.name).replace(/^models\//, ''), name: m.displayName }));
  } else {
    list = (j.data ?? []).map((m: any) => ({ id: String(m.id), name: m.display_name }));
  }
  if (p === 'openai') list = list.filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id));
  if (p === 'qwen') list = list.filter((m) => /^(qwen|qwq)/i.test(m.id));
  if (p === 'grok') list = list.filter((m) => GROK_ID.test(m.id) && !/imagine|video|voice/i.test(m.id));
  return list.filter((m) => (!NOT_CHAT.test(m.id) || (p === 'gemini' && OMNI.test(m.id))) && (p === 'gemini' || !IMAGE_MODEL.test(m.id)));
}

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? '';
  const ok = ALLOWED_ORIGINS.some((r) => r.test(o));
  return {
    'Access-Control-Allow-Origin': ok ? o : 'https://jeuron-hue.github.io',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function userId(req: Request): string | null {
  // verify_jwt is on, so the gateway has already checked the signature; read the subject.
  const tok = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const part = tok.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const p = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    return p.role === 'authenticated' && typeof p.sub === 'string' ? p.sub : null;
  } catch {
    return null;
  }
}

// Merge consecutive same-role turns (some providers insist on strict alternation) and make
// sure the list starts with the user.
function tidy(messages: Msg[]): Msg[] {
  const out: Msg[] = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      if (typeof last.content === 'string' && typeof m.content === 'string') last.content += '\n\n' + m.content;
      else last.content = [...parts(last.content), { type: 'text', text: '\n\n' }, ...parts(m.content)];
    } else out.push({ role: m.role, content: m.content });
  }
  if (out.length && out[0].role !== 'user') out.unshift({ role: 'user', content: '(conversation continues)' });
  return out;
}

function validate(b: any): string | null {
  if (!b || typeof b !== 'object') return 'body must be JSON';
  if (b.provider === 'vercel') return 'Ergo via Vercel was taken out of aichat on 30/12/26. Reload the page and pick Ergo. Nothing was sent.';
  if (!(b.provider in SECRET)) return 'unknown provider';
  if (typeof b.model !== 'string' || !/^[A-Za-z0-9._:\-\/]{1,100}$/.test(b.model)) return 'bad model id';
  if (b.provider === 'grok' && !GROK_ID.test(b.model)) return 'only Grok models (spacexai/grok-...) go through Vercel here. Nothing was sent.';
  if (b.system != null && (typeof b.system !== 'string' || b.system.length > 200_000)) return 'bad system text';
  if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 400) return 'messages must be a list of 1 to 400';
  let total = 0, data = 0, videos = 0;
  if (b.video_detail != null && !(b.video_detail in VIDEO_DETAIL)) return 'bad video detail';
  if (b.thinking != null && !LEVELS.has(b.thinking)) return 'bad thinking level';
  if (b.search != null && typeof b.search !== 'boolean') return 'bad web search setting';
  if (b.search && !(SEARCHES.has(b.provider) && (b.provider !== 'gemini' || GEMINI_SEARCH.test(b.model)))) return 'web search is on Claude, ChatGPT and Gemini Helium only';
  if (b.image != null) {
    const o = b.image;
    if (typeof o !== 'object' || Array.isArray(o)) return 'bad image options';
    if (b.provider !== 'gemini' || !NANO_BANANA.test(b.model)) return 'image options are for Nano Banana only';
    if (o.size != null && !IMG_SIZES.has(o.size)) return 'image size must be 1K, 2K, 4K or 8K';
    if (o.aspect != null && !IMG_ASPECTS.has(o.aspect)) return 'bad image shape';
    if (o.transparent != null && typeof o.transparent !== 'boolean') return 'bad transparent background';
  }
  const takes = b.provider === 'deepseek' && /flash/i.test(b.model) ? { image: true, pdf: false } : TAKES[b.provider as Provider];
  for (const m of b.messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return 'bad message';
    if (typeof m.content === 'string') { total += m.content.length; continue; }
    if (!Array.isArray(m.content) || !m.content.length || m.content.length > 40) return 'bad message';
    if (m.role !== 'user' && m.content.some((x: any) => x?.type !== 'text')) return 'attachments only in user turns';
    for (const x of m.content) {
      if (x?.type === 'text' && typeof x.text === 'string') { total += x.text.length; continue; }
      if (x?.type === 'video') {
        if (b.provider !== 'gemini') return 'only Gemini watches videos';
        if (typeof x.url !== 'string' || !YOUTUBE.test(x.url)) return 'videos must be YouTube watch links';
        if (++videos > MAX_VIDEOS) return `at most ${MAX_VIDEOS} videos in one call`;
        for (const k of ['start', 'end']) if (x[k] != null && (!Number.isInteger(x[k]) || x[k] < 0 || x[k] > MAX_VIDEO_SECS)) return `video ${k} must be whole seconds from 0 to ${MAX_VIDEO_SECS}`;
        if (x.end != null && x.end <= (x.start ?? 0)) return 'video end must be after its start';
        if (isPart(x) && IMAGE_MODEL.test(b.model)) return 'an image model cannot watch part of a video';
        continue;
      }
      if (x?.type !== 'image' && x?.type !== 'pdf') return 'bad message part';
      if (typeof x.data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(x.data)) return 'attachment data must be base64';
      if (x.type === 'image' && !IMAGE_MIME.test(x.mime)) return 'images must be JPEG, PNG, WebP or GIF';
      if (x.type === 'image' && !takes.image) return `${b.provider} does not take images`;
      if (x.type === 'pdf' && !takes.pdf) return `${b.provider} does not take PDFs`;
      data += x.data.length;
    }
  }
  if (total > 800_000) return 'conversation too long for one call';
  if (data > MAX_DATA) return 'attachments too large for one call';
  return null;
}

// Each reader turns the provider's SSE lines into calls of emit(text) and sets usage.
type Usage = { in?: number; out?: number; stop?: string; video?: number; img?: number; looks?: number; cread?: number; cwrite?: number; search?: number; pages?: number; token?: string };

// Sort a provider failure into one kind the page can explain in plain words. Providers say
// "bad key" in different ways: Gemini answers 400 "API key not valid", DeepSeek 402
// "Insufficient Balance", OpenAI 429 "insufficient_quota".
function failKind(status: number, text: string, video = false, p?: Provider, search = false): string {
  const t = text.toLowerCase();
  // Web search asked for and refused: switched off for the account, or not taken by the model.
  if (search && (status === 400 || status === 403) && /(web|google)[ _-]?search|search as (a )?tool|grounding|max_tool_calls/.test(t)) return 'no_search';
  // Thinking (v0.13.0): OpenAI gives reasoning summaries only to verified organisations; a
  // model that does not take the chosen thinking level or the off switch says so in a 400.
  if (p === 'openai' && status === 400 && /verif/.test(t) && /summar|reasoning/.test(t)) return 'needs_verification';
  // Nano Banana image options (v0.22.0): a 400 that names one of the imageConfig fields.
  if (p === 'gemini' && status === 400 && /image_?config|image_?size|aspect_?ratio|background/.test(t)) return 'bad_image';
  if (status === 400 && /effort|thinking|reasoning|enable_thinking|between_tools/.test(t) &&
      /not support|unsupported|invalid|not allowed|not available|does not support|must be|only (supported|available)|is not one of/.test(t)) return 'bad_level';
  // Amazon Bedrock: a quota or throttle is a wait, not a lack of credit; a refusal that is not
  // about the key means this AWS account may not use the model yet (free plan, model access,
  // a key without Bedrock permissions). Bedrock calls a bad key "security token" or "API key", and
  // a wrong secret access key "signature".
  if (p === 'amazon') {
    // An AWS account rule (an Organizations SCP, such as the free plan's) blocks the call.
    // "Operation not allowed" (400 ValidationException) comes after the key and IAM pass: AWS has
    // not cleared the account to run Bedrock models (common on new accounts; an AWS Support case
    // lifts it). Any model, any Region, so the page does not mark the model unavailable (v0.12.3).
    if (/operation not allowed/.test(t)) return 'account_blocked';
    if (/service control polic|explicit deny/.test(t)) return 'no_access';
    if (status === 429 || /throttl|too many (tokens|requests)|servicequotaexceeded|service quota/.test(t)) return 'rate_limit';
    if ((status === 401 || status === 403) && /security token|api[ _-]?key|bearer|expired|signature|unrecogni[sz]ed|invalid.*(token|key|credential)/.test(t)) return 'key_rejected';
    if (status === 403 || /accessdenied|access denied|don't have access|do not have access|not authori[sz]ed|free plan|marketplace|subscription|not available for (your|this) account/.test(t)) return 'no_access';
  }
  // Vercel AI Gateway (vercel.com/docs/ai-gateway/pricing, read 24/12/26): 402 is no credit, or a
  // spending budget reached (type quota_for_entity_exceeded); 403 naming the free tier is a model
  // that needs bought credit, customer_verification_required a missing payment method, and one
  // naming restrictions a team rule that blocks the model. None of these is a bad key.
  if (viaVercel(p)) {
    if (/quota_for_entity_exceeded/.test(t)) return 'budget';
    if (status === 402 || /customer_verification_required/.test(t)) return 'no_credit';
    if (status === 403 && /free.?tier/.test(t)) return 'not_free';
    if (status === 403 && /restrict|allow.?list/.test(t)) return 'no_access';
  }
  // Free tiers (Gemini, Qwen): a used-up daily or one-off free allowance is free_quota; a
  // per-minute free limit is only rate_limit. Gemini names the limit in quotaId, e.g.
  // "GenerateRequestsPerDayPerProjectPerModel-FreeTier"; Qwen says "free tier ... exhausted".
  const perMinute = /per ?minute/.test(t), perDay = /per ?day/.test(t);
  if (/free.?tier|free allocated quota|free quota/.test(t)) return perMinute && !perDay ? 'rate_limit' : 'free_quota';
  if (status === 429 && perMinute && !perDay) return 'rate_limit';
  if (status === 402 || /insufficient|quota|balance|credit|billing|payment|arrear|overdue|good standing/.test(t)) return 'no_credit';
  // A YouTube video Gemini could not watch: private, unlisted, removed, age-limited or not a
  // video. Gemini answers 400 (or 403 when it may not fetch the link), never about the key.
  if (video && (status === 400 || status === 403) && !/api[ _-]?key|apikey/.test(t) &&
      /youtube|video|offset|file_?uri|file_?data|url|fetch|permission|not accessible|unavailable|private|invalid argument/.test(t)) return 'video_unavailable';
  if (/api[ _-]?key|apikey|authenticat|unauthori[sz]ed|invalid.*key|incorrect.*key|permission_denied|access denied/.test(t) && (status === 400 || status === 401 || status === 403)) return 'key_rejected';
  if (status === 401 || status === 403) return 'key_rejected';
  if (status === 429) return 'rate_limit';
  // A model that cannot read images or PDFs, e.g. OpenAI 400 "image_url is only supported by
  // certain models", Qwen 400 "... does not support image input".
  if (status === 400 && /image|vision|multimodal|pdf|document|file|media/.test(t) &&
      /not support|unsupported|only supported|does not support|doesn't support|invalid content type|cannot (read|process|accept)|not (enabled|allowed|available) for/.test(t)) return 'no_vision';
  // "model" names the model, not a model turn ("Requests ending with a model turn are not supported").
  if (status === 404 || /model(?! turn).*(not.*(found|exist|support)|does not exist|invalid)|unknown model|no such model/.test(t)) return 'model_not_found';
  if (/safety|content.?filter|blocked|inappropriate|data_inspection/.test(t)) return 'blocked';
  if (status >= 500) return 'provider_down';
  return 'provider_error';
}

async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trimStart();
    }
  }
  if (buf.startsWith('data:')) yield buf.slice(5).trimStart();
}

// Each provider's own shape for one message's content.
function anthropicContent(c: string | Part[]) {
  if (typeof c === 'string') return c;
  // Claude refuses blank text blocks, so drop the joins tidy() adds.
  return c.filter((x) => x.type !== 'text' || x.text.trim()).map((x) => x.type === 'text' ? { type: 'text', text: x.text }
    : x.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: x.mime, data: x.data } }
    : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: x.data }, ...(x.name ? { title: x.name } : {}) });
}
// Videos go first: Gemini's video guide asks for the text after the video.
function geminiParts(c: string | Part[], fps?: number) {
  const ps = parts(c);
  return [...ps.filter((x) => x.type === 'video'), ...ps.filter((x) => x.type !== 'video')].map((x) => x.type === 'text' ? { text: x.text }
    : x.type === 'video' ? { fileData: { fileUri: x.url }, ...(fps ? { videoMetadata: { fps } } : {}) }
    : { inlineData: { mimeType: x.type === 'image' ? x.mime : 'application/pdf', data: x.data } });
}
// The Interactions API's own content blocks (auto video, v0.26.0): videos first. A whole video at
// Auto detail on Helium is set to auto; a part (v0.31.0), or any other detail, to static, with the
// detail's frame rate and resolution (Gemini 3 and later take a resolution per video).
function iaVideo(x: Part & { type: 'video' }, model: string, detail: string) {
  if (!isPart(x) && detail === 'auto' && AUTO_VIDEO.test(model)) return { type: 'video', uri: x.url, processing: 'auto' };
  const vd = VIDEO_DETAIL[detail];
  const res = vd.res && !/^gemini-[12]\b/.test(model) ? { resolution: vd.res === 'MEDIA_RESOLUTION_LOW' ? 'low' : 'high' } : {};
  return { type: 'video', uri: x.url, ...res, processing: { type: 'static', ...(x.start ? { start_offset: `${x.start}s` } : {}), ...(x.end != null ? { end_offset: `${x.end}s` } : {}), ...(vd.fps ? { fps: vd.fps } : {}) } };
}
function iaContent(c: string | Part[], model: string, detail: string) {
  const ps = parts(c);
  const out = [...ps.filter((x) => x.type === 'video'), ...ps.filter((x) => x.type !== 'video')]
    .filter((x) => x.type !== 'text' || x.text.trim())
    .map((x) => x.type === 'text' ? { type: 'text', text: x.text }
      : x.type === 'video' ? iaVideo(x, model, detail)
      : x.type === 'image' ? { type: 'image', data: x.data, mime_type: x.mime }
      : { type: 'document', data: x.data, mime_type: 'application/pdf' });
  return out.length ? out : [{ type: 'text', text: '(empty)' }];
}
// The Responses API's own part names (ChatGPT, v0.13.0).
function responsesContent(c: string | Part[]) {
  if (typeof c === 'string') return c;
  return c.map((x) => x.type === 'text' ? { type: 'input_text', text: x.text }
    : x.type === 'image' ? { type: 'input_image', image_url: `data:${x.mime};base64,${x.data}` }
    : { type: 'input_file', filename: (x as any).name || 'document.pdf', file_data: `data:application/pdf;base64,${(x as any).data}` });
}
function openaiContent(c: string | Part[]) {
  if (typeof c === 'string') return c;
  return c.map((x) => x.type === 'text' ? { type: 'text', text: x.text }
    : x.type === 'image' ? { type: 'image_url', image_url: { url: `data:${x.mime};base64,${x.data}` } }
    : { type: 'file', file: { filename: x.name || 'document.pdf', file_data: `data:application/pdf;base64,${x.data}` } });
}

async function request(p: Provider, key: string, b: any): Promise<{ url: string; init: RequestInit; aws?: boolean; ia?: boolean }> {
  const msgs = tidy(b.messages as Msg[]);
  const maxTokens = Math.min(Math.max(Number(b.max_tokens) || 8000, 256), 32_000);
  const cred = p === 'amazon' ? awsCred(key) : null;
  if (cred) {
    // Bedrock ConverseStream, text only (Ergo reads no attachments); Converse refuses blank text.
    const url = new URL(`https://bedrock-runtime.${BEDROCK_REGION}.amazonaws.com/model/${encodeURIComponent(b.model)}/converse-stream`);
    const body = JSON.stringify({
      messages: msgs.map((m) => ({ role: m.role, content: [{ text: textOf(m.content).trim() ? textOf(m.content) : '(empty)' }] })),
      ...(b.system ? { system: [{ text: b.system }] } : {}),
      inferenceConfig: { maxTokens: Math.max(maxTokens, ERGO_MIN_OUT) },
      // Ergo's effort through Converse: the model's own field, passed on as is.
      ...(b.thinking && b.thinking !== 'off' ? { additionalModelRequestFields: { reasoning_effort: b.thinking } } : {}),
    });
    return { url: url.href, init: { method: 'POST', headers: await sigv4('POST', url, body, cred, BEDROCK_REGION), body }, aws: true };
  }
  if (p === 'anthropic') {
    return {
      url: 'https://api.anthropic.com/v1/messages',
      init: {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: b.model, max_tokens: maxTokens, stream: true, ...claudeThinking(b.model, b.thinking), ...(b.system ? { system: b.system } : {}), ...(b.search ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: MAX_SEARCHES }] } : {}), messages: msgs.map((m) => ({ role: m.role, content: anthropicContent(m.content) })) }),
      },
    };
  }
  const detail = b.video_detail ?? 'auto';
  if (p === 'gemini' && (b.search || (hasVideo(msgs) && (hasPart(msgs) || (AUTO_VIDEO.test(b.model) && detail === 'auto'))))) {
    return {
      url: IA_URL,
      ia: true,
      init: {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: b.model, stream: true, store: false,
          input: msgs.map((m) => ({ type: m.role === 'assistant' ? 'model_output' : 'user_input', content: iaContent(m.content, b.model, detail) })),
          ...(b.system ? { system_instruction: b.system } : {}),
          ...(b.search ? { tools: [{ type: 'google_search' }] } : {}),
          generation_config: { max_output_tokens: maxTokens, thinking_summaries: 'auto', ...(b.thinking && b.thinking !== 'off' ? { thinking_level: b.thinking } : {}) },
        }),
      },
    };
  }
  if (p === 'gemini') {
    const vd = hasVideo(msgs) ? VIDEO_DETAIL[b.video_detail ?? 'standard'] : {};
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(b.model)}:streamGenerateContent?alt=sse`,
      init: {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(b.system ? { systemInstruction: { parts: [{ text: b.system }] } } : {}),
          contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: geminiParts(m.content, vd.fps) })),
          // An image model answers with text and images when asked for both.
          generationConfig: { ...(NANO_BANANA.test(b.model) ? {} : { maxOutputTokens: b.hops ? hopLimit(b) : maxTokens }), ...geminiThinking(b.model, b.thinking), ...(IMAGE_MODEL.test(b.model) ? { responseModalities: ['TEXT', 'IMAGE'] } : {}), ...imageConfig(b.model, b.image), ...(vd.res ? { mediaResolution: vd.res } : {}) },
          ...(b.hop ? { continuationToken: b.hop.token } : {}),
        }),
      },
    };
  }
  if (p === 'openai') {
    // ChatGPT on the Responses API (v0.13.0): the only OpenAI API that returns reasoning
    // summaries. store: false: OpenAI stores no reply to fetch later, though its misuse logs may
    // hold the text for up to 30 days. summary is left out
    // when the page says this OpenAI organisation may not have summaries (needs_verification).
    // With background (carry) OpenAI holds the reply for about 10 minutes, then deletes it.
    const reasons = OAI_REASONS.test(b.model);
    const reasoning = { ...(b.thinking && b.thinking !== 'off' ? { effort: b.thinking } : {}), ...(b.reasoning_summary === false ? {} : { summary: 'auto' }) };
    return {
      url: RESPONSES,
      init: {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: b.model, stream: true, store: false, ...(b.carry === true ? { background: true } : {}), max_output_tokens: maxTokens,
          ...(b.system ? { instructions: b.system } : {}),
          ...(reasons && Object.keys(reasoning).length ? { reasoning } : {}),
          ...(b.search ? { tools: [{ type: 'web_search' }], max_tool_calls: MAX_SEARCHES } : {}),
          input: msgs.map((m) => ({ role: m.role, content: m.role === 'assistant' ? textOf(m.content) : responsesContent(m.content) })),
        }),
      },
    };
  }
  const conv = msgs.map((m) => ({ role: m.role, content: openaiContent(m.content) }));
  const all = b.system ? [{ role: 'system', content: b.system }, ...conv] : conv;
  // stream_options is not sent to Vercel (v0.14.0): its docs do not say it is accepted.
  const body: Record<string, unknown> = { model: b.model, messages: all, stream: true, ...(viaVercel(p) ? {} : { stream_options: { include_usage: true } }), ...chatThinking(p, b.thinking) };
  if (p === 'amazon' || viaVercel(p)) body.max_completion_tokens = Math.max(maxTokens, ERGO_MIN_OUT);
  else body.max_tokens = maxTokens;
  return {
    url: OPENAI_STYLE[p]!,
    init: { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) },
  };
}

// What a reader hands back besides text (v0.10.0). Every output part the provider returns
// reaches the page: images as images, reasoning as reasoning, anything else by name.
type Out = { text: (t: string) => void; sep: (k: 't' | 'th') => void; img: (mime: string, data: string) => void; think: (t: string) => void; other: (kind: string) => void; src: (url: unknown, title: unknown) => void; query: (q: unknown) => void; started: (id: string) => void };
// How a finished ChatGPT reply ended and what it cost; returns its reasoning tokens.
function oaiEnd(r: any, usage: Usage): number {
  const u = r?.usage;
  if (u) { usage.in = u.input_tokens; usage.out = u.output_tokens; }
  const why = r?.incomplete_details?.reason;
  if (why === 'max_output_tokens') usage.stop = 'length'; else if (why === 'content_filter') usage.stop = 'blocked';
  else if (r?.status === 'incomplete') usage.stop = 'length';
  return u?.output_tokens_details?.reasoning_tokens ?? 0;
}
const oaiHidden = (n: number) => `reasoning it did not show (${n.toLocaleString('en-US')} tokens)`;
// Follow a reply that runs at OpenAI by asking for its state, then pass on what the page lacks.
async function oaiFollow(key: string, cur: Carry, out: Out, usage: Usage, signal: AbortSignal, wait: () => void, search: boolean) {
  let r: any;
  for (;;) {
    let res: Response | null = null, text = '';
    try { res = await fetch(`${RESPONSES}/${cur.id}`, { headers: { authorization: `Bearer ${key}` }, signal }); text = await res.text(); }
    catch (e) { if (signal.aborted) throw e; res = null; } // OpenAI out of reach for a moment: ask again
    if (res?.ok) { try { r = JSON.parse(text); } catch { r = null; } if (r && r.status !== 'queued' && r.status !== 'in_progress') break; }
    else if (res && res.status !== 429 && res.status < 500) throw Object.assign(new Error(`openai answered ${res.status}: ${providerMessage(text)}`), { kind: res.status === 404 ? 'carry_lost' : failKind(res.status, text, false, 'openai') });
    wait();
    await new Promise<void>((ok) => { const t = setTimeout(ok, carryPollMs()); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
    if (signal.aborted) throw new Error('stopped waiting');
  }
  cur.ended = true;
  let t = cur.t, th = cur.th, s = cur.s, gap = cur.gap;
  const rest = (text: string, had: number) => (had >= text.length ? ['', had - text.length] : [text.slice(had), 0]) as [string, number];
  for (const item of r.output ?? []) {
    if (item?.type === 'reasoning') {
      for (const x of [...(item.summary ?? []), ...(item.content ?? [])]) {
        const had = th; let more: string;
        [more, th] = rest(String(x?.text ?? ''), th);
        if (more) { if (!had && cur.th) out.sep('th'); cur.th += more.length; out.think(more); }
      }
    } else if (item?.type === 'message') {
      for (const x of item.content ?? []) {
        if (x?.type !== 'output_text' && x?.type !== 'refusal') { if (x?.type) out.other(String(x.type).replace(/_/g, ' ')); continue; }
        let more: string;
        [more, t] = rest(String(x.text ?? x.refusal ?? ''), t);
        if (more) { if (gap && cur.t) out.sep('t'); gap = false; cur.t += more.length; out.text(more); }
        for (const a of x.annotations ?? []) if (a?.type === 'url_citation') out.src(a.url, a.title);
      }
    } else if (search && item?.type === 'web_search_call') {
      const a = item.action ?? {};
      if (item.status === 'failed') out.other('a web search that failed');
      else if (!a.type || a.type === 'search') {
        if (s > 0) { s--; continue; }
        usage.search = (usage.search ?? 0) + 1; gap = true;
        for (const q of Array.isArray(a.queries) && a.queries.length ? a.queries : [a.query]) out.query(q);
      }
    } else if (item?.type) out.other(String(item.type).replace(/_/g, ' '));
  }
  const hidden = oaiEnd(r, usage);
  if (r.status === 'failed' || r.status === 'cancelled' || r.status === 'canceled') throw new Error(r.error?.message ?? `the reply was ${r.status} at OpenAI`);
  if (!cur.th && hidden > 0) out.other(oaiHidden(hidden));
}
// Stop a reply at OpenAI. Its answer may carry the count of what was used so far.
async function oaiCancel(key: string, id: string): Promise<any> {
  try {
    const r = await fetch(`${RESPONSES}/${id}/cancel`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
// What a reply that has ended cost: OpenAI may refuse to cancel one that is already finished.
async function oaiState(key: string, id: string): Promise<any> {
  try {
    const r = await fetch(`${RESPONSES}/${id}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
// OpenAI-style delta keys that carry no output of their own. reasoning_details, phase and
// provider_metadata come on every Vercel AI Gateway reply (v0.14.1, Gary 06/12/26):
// reasoning_details repeats delta.reasoning (Vercel's reasoning docs, read 05/12/26), and the
// other two carry no output. Any other unexpected key is still named.
const QUIET_KEYS = new Set(['role', 'content', 'refusal', 'reasoning_content', 'reasoning', 'reasoning_details', 'phase', 'provider_metadata', 'images', 'annotations', 'logprobs', 'obfuscation', 'function_call', 'tool_calls', 'audio']);
const dataUrl = (u: unknown) => { const m = /^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/s.exec(String(u ?? '')); return m ? { mime: m[1], data: m[2] } : null; };

// AWS event stream (Bedrock ConverseStream): binary frames of [total length, headers length,
// prelude CRC, headers, JSON payload, CRC]. Headers name the event (:event-type) or, for a
// failure, :message-type "exception" and :exception-type. TLS already guards the bytes, so the
// CRCs are not checked.
const HEADER_SIZE: Record<number, number> = { 0: 0, 1: 0, 2: 1, 3: 2, 4: 4, 5: 8, 8: 8, 9: 16 };
async function* awsEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<{ type: string; kind: string; data: any }> {
  const dec = new TextDecoder();
  let buf = new Uint8Array(0);
  for await (const chunk of body) {
    const joined = new Uint8Array(buf.length + chunk.length); joined.set(buf); joined.set(chunk, buf.length); buf = joined;
    while (buf.length >= 12) {
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const total = dv.getUint32(0), hlen = dv.getUint32(4);
      if (total < 16 || buf.length < total) break;
      const h: Record<string, string> = {};
      let i = 12;
      const hend = 12 + hlen;
      while (i < hend) {
        const nl = buf[i];
        const name = dec.decode(buf.subarray(i + 1, i + 1 + nl));
        i += 1 + nl;
        const t = buf[i++];
        if (t === 6 || t === 7) { const l = dv.getUint16(i); if (t === 7) h[name] = dec.decode(buf.subarray(i + 2, i + 2 + l)); i += 2 + l; }
        else i += HEADER_SIZE[t] ?? hend - i;
      }
      const text = dec.decode(buf.subarray(hend, total - 4));
      buf = buf.slice(total);
      let data: any = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
      yield { type: h[':message-type'] ?? 'event', kind: h[':event-type'] ?? h[':exception-type'] ?? '', data };
    }
  }
}
const spaced = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase().trim();

async function readStream(p: Provider, body: ReadableStream<Uint8Array>, out: Out, usage: Usage, aws = false, ia = false, search = false, cur: Carry | null = null, hops = false) {
  if (aws) {
    for await (const ev of awsEvents(body)) {
      const d = ev.data ?? {};
      if (ev.type !== 'event') throw new Error(`${ev.kind || 'error'}: ${d.message ?? d.Message ?? 'no detail'}`);
      if (ev.kind === 'contentBlockDelta') {
        const x = d.delta ?? {};
        if (typeof x.text === 'string') { if (x.text) out.text(x.text); }
        else if (x.reasoningContent) {
          if (typeof x.reasoningContent.text === 'string') { if (x.reasoningContent.text) out.think(x.reasoningContent.text); }
          else if (x.reasoningContent.redactedContent) out.other('hidden reasoning');
          // a signature carries no output of its own
        } else { const k = Object.keys(x)[0]; if (k) out.other(spaced(k)); }
      } else if (ev.kind === 'contentBlockStart') {
        const k = Object.keys(d.start ?? {})[0];
        if (k) out.other(spaced(k));
      } else if (ev.kind === 'messageStop') {
        const r = d.stopReason;
        if (r === 'max_tokens' || r === 'model_context_window_exceeded') usage.stop = 'length';
        else if (r === 'content_filtered' || r === 'guardrail_intervened') usage.stop = 'blocked';
      } else if (ev.kind === 'metadata' && d.usage) {
        // Bedrock's inputTokens leaves out what it read from or wrote to its prompt cache, which it
        // does by itself for Ergo (v0.29.1): total input = the three added up (AWS prompt caching guide).
        const cr = Number(d.usage.cacheReadInputTokens) || 0, cw = Number(d.usage.cacheWriteInputTokens) || 0;
        usage.in = d.usage.inputTokens == null ? undefined : d.usage.inputTokens + cr + cw; usage.out = d.usage.outputTokens;
        if (cr) usage.cread = cr;
        if (cw) usage.cwrite = cw;
      }
    }
    return;
  }
  // Reasoning the provider billed but did not show (v0.13.0): a Claude thinking block that came
  // back empty, or reasoning tokens counted with no summary text. Named, never dropped.
  // A carried-on reply (v0.53.0) starts from what the page already has.
  let shown = !!cur?.th, unshown = false, hiddenTokens = 0, looks = 0;
  // Web search (v0.32.0): `gap` parts the text before a search from the text after it; `args` is the
  // search Claude is writing.
  let wrote = !!cur?.t, gap = !!cur?.gap, args: string | null = null, firstIn = 0;
  const say = (t: string) => { if (!t) return; if (gap && wrote) out.sep('t'); gap = false; wrote = true; out.text(t); };
  // Gemini lists what it searched for; each query is billed, an empty one is not (v0.38.2).
  const gQueries = (qs: unknown) => { for (const q of Array.isArray(qs) ? qs : []) if (typeof q === 'string' && q.trim()) { searched(); out.query(q); } };
  const gCites = (as: unknown) => { for (const a of Array.isArray(as) ? as : []) if (a?.type === 'url_citation') out.src(a.url, a.title); };
  const searched = () => { usage.search = (usage.search ?? 0) + 1; gap = true; };
  const think = (t: string) => { if (t) { out.think(t); shown = true; } };
  for await (const data of sseData(body)) {
    if (!data || data === '[DONE]') continue;
    let j: any;
    try { j = JSON.parse(data); } catch { continue; }
    if (ia) {
      // Interactions API stream (auto video, v0.26.0): step.start names a step, step.delta carries
      // its text or thought summary, interaction.completed brings the usage. A processing_call is
      // one look into the video (agentic); what it loads is billed as tool-use input tokens.
      const ev = String(j.event_type ?? '');
      if (ev === 'step.start') {
        const t = String(j.step?.type ?? '');
        if (t === 'thought') { if (shown) out.think('\n\n'); }
        else if (t === 'processing_call') looks++;
        else if (search && t === 'google_search_call') { gap = true; gQueries(j.step.arguments?.queries); }
        else if (search && t === 'google_search_result') { if (j.step.is_error) out.other('a web search that failed'); }
        else if (t && t !== 'model_output' && t !== 'processing_result' && t !== 'user_input') out.other(t.replace(/_/g, ' '));
      } else if (ev === 'step.delta') {
        const d = j.delta ?? {};
        if (d.type === 'text') { if (search) { say(d.text ?? ''); gCites(d.annotations); } else if (d.text) out.text(d.text); }
        else if (search && d.type === 'google_search_call') gQueries(d.arguments?.queries);
        else if (search && d.type === 'google_search_result') { if (d.is_error) out.other('a web search that failed'); } // else the queries again, as Google's own search chips
        else if (search && /^text_annotation/.test(String(d.type))) gCites(d.annotations ?? (d.annotation ? [d.annotation] : []));
        else if (d.type === 'thought_summary') think(d.content?.text ?? d.text ?? '');
        else if (d.type === 'image' && d.data) out.img(d.mime_type || 'application/octet-stream', d.data);
        else if (d.type && d.type !== 'thought_signature' && d.type !== 'signature' && !/^processing/.test(d.type)) out.other(String(d.type).replace(/_/g, ' '));
      } else if (ev === 'interaction.completed') {
        const it = j.interaction ?? {}, u = it.usage ?? {};
        const tool = Number(u.total_tool_use_tokens) || 0, thought = Number(u.total_thought_tokens) || 0;
        if (Number.isFinite(u.total_input_tokens) && Number.isFinite(u.total_output_tokens)) {
          usage.in = u.total_input_tokens + tool; usage.out = u.total_output_tokens + thought;
        }
        hiddenTokens = thought;
        if (search) {
          // Google's own count wins if it is higher than the queries that were listed.
          const n = (Array.isArray(u.grounding_tool_count) ? u.grounding_tool_count : []).filter((x: any) => x?.type === 'google_search').reduce((k: number, x: any) => k + (Number(x.count) || 0), 0);
          if (n > (usage.search ?? 0)) usage.search = n;
          if (usage.search && tool) usage.pages = tool;
        }
        const media = [...(u.input_tokens_by_modality ?? []), ...(u.tool_use_tokens_by_modality ?? [])].filter((d: any) => d?.modality === 'video' || d?.modality === 'audio');
        if (media.length) usage.video = media.reduce((n: number, d: any) => n + (Number(d.tokens) || 0), 0);
        if (it.status === 'incomplete') usage.stop = 'length';
        else if (it.status === 'failed') throw new Error(it.error?.message ?? 'the interaction failed');
      } else if (ev === 'error') throw new Error(j.error?.message ?? 'provider error');
    } else if (p === 'anthropic') {
      if (j.type === 'content_block_start') {
        const t = j.content_block?.type;
        if (t === 'redacted_thinking') out.other('hidden reasoning');
        else if (t === 'thinking') { if (shown) out.think('\n\n'); unshown = true; }
        else if (search && t === 'server_tool_use' && j.content_block.name === 'web_search') { args = ''; gap = true; }
        else if (search && t === 'web_search_tool_result') {
          // A failed search is not billed; one past the limit was never run.
          const bad = Array.isArray(j.content_block.content) ? '' : String(j.content_block.content?.error_code ?? 'no reason given');
          if (!bad) searched();
          else out.other(bad === 'max_uses_exceeded' ? `a web search past the limit of ${MAX_SEARCHES}, not run` : `a web search that failed (${bad.replace(/_/g, ' ')})`);
        }
        else if (t && t !== 'text') out.other(String(t).replace(/_/g, ' '));
      }
      else if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') { if (search) say(j.delta.text); else out.text(j.delta.text); }
      else if (search && j.type === 'content_block_delta' && j.delta?.type === 'input_json_delta') { if (args != null) args += j.delta.partial_json ?? ''; }
      else if (search && j.type === 'content_block_delta' && j.delta?.type === 'citations_delta') out.src(j.delta.citation?.url, j.delta.citation?.title);
      else if (args != null && j.type === 'content_block_stop') { try { out.query(JSON.parse(args).query); } catch { /* cut short */ } args = null; }
      else if (j.type === 'content_block_delta' && j.delta?.type === 'thinking_delta') { if (j.delta.thinking) unshown = false; think(j.delta.thinking ?? ''); }
      else if (j.type === 'content_block_stop' && unshown) { out.other('hidden reasoning'); unshown = false; }
      else if (j.type === 'message_start') { usage.in = j.message?.usage?.input_tokens; firstIn = usage.in ?? 0; }
      else if (j.type === 'message_delta') {
        usage.out = j.usage?.output_tokens;
        const r = j.delta?.stop_reason;
        if (search) {
          // The closing count is the bill: what the searches brought in is part of the input tokens.
          const n = j.usage?.server_tool_use?.web_search_requests;
          if (Number.isFinite(n)) usage.search = n;
          if (j.usage?.input_tokens > firstIn) usage.in = j.usage.input_tokens;
          if (usage.search && usage.in != null) usage.pages = usage.in - firstIn;
          if (r === 'pause_turn') out.other('a pause before the reply was finished (Claude stopped searching midway)');
        }
        if (r === 'max_tokens') usage.stop = 'length'; else if (r === 'refusal') usage.stop = 'blocked';
      }
      else if (j.type === 'error') throw new Error(j.error?.message ?? 'provider error');
    } else if (p === 'gemini') {
      for (const part of j.candidates?.[0]?.content?.parts ?? []) {
        if (typeof part.text === 'string') { if (part.thought) think(part.text); else if (part.text) out.text(part.text); }
        else if (part.inlineData?.data) {
          if (part.thought) out.other('draft image from its thinking');
          else out.img(part.inlineData.mimeType || 'application/octet-stream', part.inlineData.data);
        }
        else {
          const k = Object.keys(part).find((x) => x !== 'thought' && x !== 'thoughtSignature');
          if (k) out.other(k.replace(/([A-Z])/g, ' $1').toLowerCase());
        }
      }
      if (j.usageMetadata) {
        usage.in = j.usageMetadata.promptTokenCount; usage.out = (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0);
        hiddenTokens = j.usageMetadata.thoughtsTokenCount ?? 0;
        // Google's own cache, on by itself: a reply written in stretches reads the earlier ones from it.
        const cr = hops ? Math.min(Number(j.usageMetadata.cachedContentTokenCount) || 0, usage.in ?? 0) : 0;
        if (cr) usage.cread = cr;
        // A watched video counts as VIDEO and AUDIO input tokens (part of promptTokenCount).
        const media = (j.usageMetadata.promptTokensDetails ?? []).filter((d: any) => d?.modality === 'VIDEO' || d?.modality === 'AUDIO');
        if (media.length) usage.video = media.reduce((n: number, d: any) => n + (Number(d.tokenCount) || 0), 0);
        // Output tokens that were images (v0.22.1): the rest of out is text and thinking, billed at
        // the lower text rate, so it is recorded apart as '<model>:text'.
        const imgOut = (j.usageMetadata.candidatesTokensDetails ?? []).filter((d: any) => d?.modality === 'IMAGE');
        if (imgOut.length) usage.img = imgOut.reduce((n: number, d: any) => n + (Number(d.tokenCount) || 0), 0);
      }
      const fr = j.candidates?.[0]?.finishReason;
      if (hops && typeof j.candidates?.[0]?.continuationToken === 'string') usage.token = j.candidates[0].continuationToken;
      if (fr === 'MAX_TOKENS' || (hops && fr === 'CONTINUATION')) usage.stop = 'length';
      else if (fr && fr !== 'STOP' && fr !== 'FINISH_REASON_UNSPECIFIED') usage.stop = 'blocked';
      if (j.promptFeedback?.blockReason) usage.stop = 'blocked';
      if (j.error) throw new Error(j.error.message ?? 'provider error');
    } else if (p === 'openai') {
      // Responses API stream (v0.13.0): typed events.
      const t = String(j.type ?? '');
      if (cur) {
        if (!cur.id && typeof j.response?.id === 'string') { cur.id = j.response.id; out.started(cur.id); }
        if (typeof j.delta === 'string') {
          if (t === 'response.output_text.delta' || t === 'response.refusal.delta') cur.t += j.delta.length;
          else if (t === 'response.reasoning_summary_text.delta' || t === 'response.reasoning_text.delta') cur.th += j.delta.length;
        }
        if (t === 'response.completed' || t === 'response.incomplete' || t === 'response.failed') cur.ended = true;
      }
      if (t === 'response.output_text.delta' || t === 'response.refusal.delta') { if (search) say(j.delta ?? ''); else if (j.delta) out.text(j.delta); }
      else if (t === 'response.reasoning_summary_text.delta' || t === 'response.reasoning_text.delta') think(j.delta ?? '');
      else if (t === 'response.reasoning_summary_part.added') { if (shown) out.sep('th'); }
      else if (t === 'response.output_item.added') {
        const k = j.item?.type;
        if (search && k === 'web_search_call') gap = true; // counted when it is done
        else if (k && k !== 'message' && k !== 'reasoning') out.other(String(k).replace(/_/g, ' '));
      }
      else if (t === 'response.content_part.added') {
        const k = j.part?.type;
        if (k && k !== 'output_text' && k !== 'refusal' && k !== 'reasoning_text') out.other(String(k).replace(/_/g, ' '));
      }
      else if (search && t === 'response.output_item.done' && j.item?.type === 'web_search_call') {
        // Opening a page or looking inside one is not a search, and only a search has a fee.
        const a = j.item.action ?? {};
        if (j.item.status === 'failed') out.other('a web search that failed');
        else if (!a.type || a.type === 'search') { searched(); for (const q of Array.isArray(a.queries) && a.queries.length ? a.queries : [a.query]) out.query(q); }
      }
      else if (search && t === 'response.output_text.annotation.added') { if (j.annotation?.type === 'url_citation') out.src(j.annotation.url, j.annotation.title); }
      else if (t === 'response.completed' || t === 'response.incomplete') {
        hiddenTokens = oaiEnd(j.response, usage);
        if (t === 'response.incomplete' && !usage.stop) usage.stop = 'length';
      }
      else if (t === 'response.failed') throw new Error(j.response?.error?.message ?? 'provider error');
      else if (t === 'error') throw new Error(j.message ?? j.error?.message ?? 'provider error');
      // The place to go on from: only an event that was passed on in full counts, and keepalives
      // count the connection, not the reply.
      if (cur && Number.isInteger(j.sequence_number) && t !== 'keepalive') { cur.after = j.sequence_number; cur.s = usage.search ?? 0; cur.gap = gap; }
    } else {
      const d = j.choices?.[0]?.delta ?? {};
      if (typeof d.content === 'string' && d.content) out.text(d.content);
      else if (Array.isArray(d.content)) {
        for (const x of d.content) {
          if (x?.type === 'text' && x.text) out.text(x.text);
          else if (x?.type === 'image_url' && dataUrl(x.image_url?.url)) { const u = dataUrl(x.image_url.url)!; out.img(u.mime, u.data); }
          else if (x?.type) out.other(String(x.type).replace(/_/g, ' '));
        }
      }
      if (typeof d.refusal === 'string' && d.refusal) out.text(d.refusal);
      const r = d.reasoning_content ?? d.reasoning;
      if (typeof r === 'string' && r) think(r);
      for (const im of Array.isArray(d.images) ? d.images : []) {
        const u = dataUrl(im?.image_url?.url ?? im?.url);
        if (u) out.img(u.mime, u.data); else out.other('image given as a link');
      }
      if (d.audio) out.other('audio');
      if (Array.isArray(d.tool_calls) && d.tool_calls.length) out.other('tool call');
      for (const [k, v] of Object.entries(d)) if (!QUIET_KEYS.has(k) && v != null && v !== '' && !(Array.isArray(v) && !v.length)) out.other(k.replace(/_/g, ' '));
      if (j.usage) { usage.in = j.usage.prompt_tokens; usage.out = j.usage.completion_tokens; hiddenTokens = j.usage.completion_tokens_details?.reasoning_tokens ?? 0;
        // Grok's cached input costs a quarter of the normal rate (v0.30.0); it is part of prompt_tokens.
        const cr = p === 'grok' ? Math.min(Number(j.usage.prompt_tokens_details?.cached_tokens) || 0, usage.in ?? 0) : 0;
        if (cr) usage.cread = cr;
        // xAI counts reasoning apart from completion_tokens; the total says whether it was left out.
        const rest = p === 'grok' ? Number(j.usage.total_tokens) - (usage.in ?? 0) : 0;
        if (rest > (usage.out ?? 0)) usage.out = rest;
      }
      const fr = j.choices?.[0]?.finish_reason;
      if (fr === 'length') usage.stop = 'length'; else if (fr === 'content_filter') usage.stop = 'blocked';
      if (j.error) throw new Error(j.error.message ?? 'provider error');
    }
  }
  if (unshown) out.other('hidden reasoning');
  // Each look Helium took into the video (v0.26.1): a count for the reply's quiet line, not an
  // output part, so it rides on usage rather than {other}.
  if (looks) usage.looks = looks;
  if (!shown && hiddenTokens > 0) out.other(oaiHidden(hiddenTokens));
}

// ---------- Gemini Omni video (v0.23.0, Gary chose it 19/12/26) ----------
// Veo was shut down on the Gemini API on 22/10/26 (ai.google.dev/gemini-api/docs/veo); Google's
// video model there is Gemini Omni Flash. Facts from aistudio.google.com/docs/omni and the
// Interactions API reference (read 19/12/26): model gemini-omni-1.2-flash (1.1 routes to it),
// called only through the Interactions API, POST /v1beta/interactions with model, input (text,
// or a list of { type: "text" | "image", ... }), response_format { type: "video", duration
// "3s" to "15s" (default 10s), resolution 360p | 720p | 1080p | 4k (720p default; 1080p and 4k
// upscaled), aspect_ratio 16:9 | 9:16 }, previous_interaction_id to edit the last video, and
// background: true to run it as a job (GET /v1beta/interactions/{id}, which returns the video
// as base64 in steps[].content[] { type: "video", mime_type, data }; POST .../cancel stops it).
// No system instruction, no YouTube links, no documents. Usage comes as total_input_tokens,
// total_output_tokens and total_thought_tokens. Price (aistudio.google.com/docs/pricing):
// US$1.50 in, 12 video out, 9 text and thinking out; no free tier.
// A video takes from about half a minute to a few minutes, longer than a Supabase function may
// run, so the job runs in the background at Google: this function starts it, checks it every
// 5 s and streams { wait: seconds } meanwhile; near its own time limit it hands the job
// to the page as { job: id }, and the page calls again with { job } to keep waiting. The call that
// sees the video sends { vid: { mime, data } } and { done, usage, iid } and records the usage, so
// a video is counted once. Stop pressed in the page cancels the job at Google.
const OMNI = /^gemini-omni/;
const OMNI_BASE = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const OMNI_RES = new Set(['360p', '720p', '1080p', '4k']);
const OMNI_ASPECT = new Set(['16:9', '9:16']);
// Check every 5 s; hand the job to the page after 115 s. checks/fn.test.mjs shortens both
// through globalThis.acOmniTiming, which nothing sets when deployed.
const omniPollMs = () => (globalThis as any).acOmniTiming?.poll ?? 5_000;
const omniHandMs = () => (globalThis as any).acOmniTiming?.hand ?? 115_000;
const OMNI_ID = /^[A-Za-z0-9_\-]{1,400}$/;
const OMNI_DONE = new Set(['completed']);
const OMNI_FAILED = new Set(['failed', 'cancelled', 'canceled', 'incomplete', 'expired', 'requires_action']);

function omniValidate(b: any): string | null {
  const v = b.vid;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'Gemini Omni makes videos in AI chat only (it needs the video options)';
  if (!Number.isInteger(v.secs) || v.secs < 3 || v.secs > 15) return 'video length must be 3 to 15 seconds';
  if (!OMNI_RES.has(v.res)) return 'video resolution must be 360p, 720p, 1080p or 4k';
  if (!OMNI_ASPECT.has(v.aspect)) return 'video shape must be 16:9 or 9:16';
  if (b.prev != null && (typeof b.prev !== 'string' || !OMNI_ID.test(b.prev))) return 'bad previous video id';
  if (b.job != null && (typeof b.job !== 'string' || !OMNI_ID.test(b.job))) return 'bad job id';
  if (b.billed != null && typeof b.billed !== 'boolean') return 'bad billed';
  if (b.job == null && hasVideo(b.messages)) return 'Gemini Omni cannot use YouTube links';
  if (b.job == null && tidy(b.messages).slice(-1).some((m) => parts(m.content).some((x) => x.type === 'pdf'))) return 'Gemini Omni does not take PDFs';
  return null;
}

// The newest user turn becomes the prompt: its text and photos. Earlier turns reach Omni through
// previous_interaction_id (the last video it made in this chat), not as text.
function omniInput(msgs: Msg[]): unknown[] {
  const last = [...tidy(msgs)].reverse().find((m) => m.role === 'user');
  const out: unknown[] = [];
  for (const x of parts(last?.content ?? '')) {
    if (x.type === 'image') out.push({ type: 'image', data: x.data, mime_type: x.mime });
    else if (x.type === 'text' && x.text.trim()) out.push({ type: 'text', text: x.text });
  }
  return out;
}

async function omniRun(req: Request, key: string, b: any, h: Record<string, string>, json: (s: number, o: unknown) => Response): Promise<Response> {
  const headers = { 'x-goog-api-key': key, 'content-type': 'application/json' };
  let id: string = b.job ?? '';
  const t0 = Date.now();
  // Stop pressed while the page held the job between two calls: cancel it at Google.
  if (id && b.cancel === true) {
    const r = await fetch(`${OMNI_BASE}/${id}/cancel`, { method: 'POST', headers, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    return json(200, { cancelled: !!r?.ok });
  }
  if (!id) {
    const input = omniInput(b.messages);
    if (!input.some((x: any) => x.type === 'text')) return json(400, { error: 'bad_request', message: 'a video needs a text prompt' });
    const body = {
      model: b.model, input, background: true, store: true,
      response_format: { type: 'video', duration: `${b.vid.secs}s`, resolution: b.vid.res, aspect_ratio: b.vid.aspect },
      ...(b.prev ? { previous_interaction_id: b.prev } : {}),
    };
    let res: Response;
    try { res = await fetch(OMNI_BASE, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) }); }
    catch (e) { return json(502, { error: 'network', message: `Could not reach gemini: ${(e as Error).message}` }); }
    const text = await res.text().catch(() => '');
    if (!res.ok) return json(502, { error: failKind(res.status, text, false, 'gemini'), status: res.status, message: `gemini answered ${res.status}: ${providerMessage(text)}` });
    try { id = JSON.parse(text).id; } catch { /* checked below */ }
    if (typeof id !== 'string' || !id) return json(502, { error: 'provider_error', message: 'gemini started no video job' });
  }
  const enc = new TextEncoder();
  let finished = false; // the video, a failure, or a hand-off: no cancel after any of them
  const cancel = () => {
    if (finished) return;
    finished = true;
    const job = fetch(`${OMNI_BASE}/${id}/cancel`, { method: 'POST', headers, signal: AbortSignal.timeout(10_000) }).catch(() => {});
    (globalThis as any).EdgeRuntime?.waitUntil?.(job);
  };
  req.signal.addEventListener('abort', cancel);
  const out = new ReadableStream<Uint8Array>({
    async start(c) {
      const send = (o: unknown) => { try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { /* page gone */ } };
      try {
        send({ job: id, started: true });
        for (;;) {
          if (req.signal.aborted) return;
          // A finished job answers with the whole video, which can be tens of MB: give it all the time this
          // call has left (v0.56.0; it was 30 s). What does not fit is asked for again by the next call.
          const r = await fetch(`${OMNI_BASE}/${id}`, { headers, signal: AbortSignal.timeout(Math.max(20_000, WALL_MS - 5_000 - (Date.now() - t0))) });
          const text = await r.text();
          if (!r.ok) {
            finished = true;
            // A job Google no longer knows is not a missing model (which would mark Omni unavailable).
            send({ error: r.status === 404 ? 'provider_error' : failKind(r.status, text, false, 'gemini'), message: `gemini answered ${r.status} for video job ${id}: ${providerMessage(text)}` });
            return;
          }
          const j = JSON.parse(text);
          const st = String(j.status ?? '').toLowerCase();
          if (OMNI_DONE.has(st)) { finished = true; await omniFinish(req, b, j, send); return; }
          if (OMNI_FAILED.has(st)) {
            finished = true;
            const why = (j.errors ?? []).map((x: any) => x?.message ?? '').filter(Boolean).join(' ') || `the video job ended as ${st}`;
            send({ error: failKind(400, why, false, 'gemini'), message: why });
            return;
          }
          if (Date.now() - t0 >= omniHandMs()) { finished = true; send({ job: id, hand: true }); return; }
          send({ wait: Math.round((Date.now() - t0) / 1000), status: st });
          await new Promise((ok) => setTimeout(ok, omniPollMs()));
        }
      } catch (e) {
        if (!req.signal.aborted) { finished = true; send({ job: id, hand: true, note: (e as Error).message }); }
      } finally {
        try { c.close(); } catch { /* already closed */ }
      }
    },
    cancel() { cancel(); },
  });
  return new Response(out, { headers: { ...h, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
}

// Pass on every part of a finished video job (nothing paid for is dropped) and record its usage:
// the video tokens under the model, thinking and any text under '<model>:text' (text rate).
// The usage goes first (v0.56.0): { billed } tells the page it is recorded, so when a large video breaks
// off on its way, the page asks for the same job again with billed: true and it counts once.
async function omniFinish(req: Request, b: any, j: any, send: (o: unknown) => void) {
  const steps = (j.steps ?? []).filter((s: any) => s?.type !== 'user_input');
  const vids = steps.flatMap((s: any) => (s?.type === 'thought' ? [] : s?.content ?? [])).filter((x: any) => x?.type === 'video' && typeof x.data === 'string' && x.data).length;
  const told = new Set<string>();
  const other = (k: string) => { if (!told.has(k)) { told.add(k); send({ other: k }); } };
  const u = j.usage ?? {};
  const tin = u.total_input_tokens, vout = u.total_output_tokens, th = u.total_thought_tokens ?? 0;
  const exact = Number.isFinite(tin) && Number.isFinite(vout);
  // No count from Google: an 8 s clip at 720p is about 46,000 video tokens (5,792 a second).
  const est = Math.round((b.vid?.secs ?? 8) * ({ '360p': 1931, '720p': 5792, '1080p': 8688, '4k': 17376 } as Record<string, number>)[b.vid?.res ?? '720p']);
  const usage = exact ? { in: tin, out: vout + th, img: vout } : vids ? { in: 0, out: est, img: est, est: true } : {};
  if (b.billed !== true && (exact || vids)) {
    const job = Promise.all(exact
      ? [recordUsage(req, 'gemini', b.model, tin, vout, false), ...(th ? [recordUsage(req, 'gemini', b.model + ':text', 0, th, false)] : [])]
      : [recordUsage(req, 'gemini', b.model, 0, est, true)]);
    (globalThis as any).EdgeRuntime?.waitUntil?.(job);
    await job;
  }
  send({ billed: true, usage, iid: j.id });
  for (const s of steps) {
    for (const x of s?.content ?? []) {
      if (s.type === 'thought' || x?.type === 'thought') { if (x?.text) send({ think: x.text }); continue; }
      if (x?.type === 'video' && typeof x.data === 'string' && x.data) send({ vid: { mime: x.mime_type || 'video/mp4', data: x.data } });
      else if (x?.type === 'video' && x.uri) other('a video Google kept as a file (not fetched)');
      else if (x?.type === 'text' && x.text) send({ t: x.text });
      else if (x?.type === 'image' && x.data) send({ img: { mime: x.mime_type || 'image/png', data: x.data } });
      else if (x?.type) other(String(x.type));
    }
    if (s?.type && s.type !== 'model_output' && s.type !== 'thought') other(String(s.type).replace(/_/g, ' '));
  }
  send({ done: true, usage, iid: j.id, ...(vids ? {} : { stop: 'novideo' }) });
}

// Write one usage row as the caller, through public.ac_usage_add (migration 0001). The
// function holds no service key: it forwards the caller's own JWT and the page's apikey.
async function recordUsage(req: Request, p: Provider, model: string, tin: number, tout: number, estimated: boolean) {
  const base = Deno.env.get('SUPABASE_URL');
  const apikey = req.headers.get('apikey');
  if (!base || !apikey) return;
  try {
    const r = await fetch(`${base}/rest/v1/rpc/ac_usage_add`, {
      method: 'POST',
      headers: { apikey, authorization: req.headers.get('authorization') ?? '', 'content-type': 'application/json' },
      body: JSON.stringify({ p_provider: DB_PROVIDER[p] ?? p, p_model: model, p_in: tin, p_out: tout, p_estimated: estimated }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!r.ok) console.error('usage not recorded', r.status, (await r.text()).slice(0, 200));
  } catch (e) {
    console.error('usage not recorded', (e as Error).message);
  }
}

function providerMessage(text: string): string {
  try {
    const j = JSON.parse(text);
    const e = Array.isArray(j) ? j[0]?.error : j.error;
    const m = typeof e === 'string' ? e : e?.message ?? j.message;
    if (m) return String(m).slice(0, 500);
  } catch { /* not JSON */ }
  return text.slice(0, 500);
}

Deno.serve(async (req) => {
  const h = cors(req);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...h, 'content-type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return json(405, { error: 'method', message: 'POST only' });

  const uid = userId(req);
  if (!uid) return json(401, { error: 'signin', message: 'Not signed in.' });
  if (!ALLOWED_USERS.has(uid)) return json(403, { error: 'forbidden', message: 'This account may not use the chat.' });

  let b: any;
  try { b = await req.json(); } catch { return json(400, { error: 'bad_request', message: 'body must be JSON' }); }
  if (b?.action === 'models') {
    if (!(b.provider in SECRET)) return json(400, { error: 'bad_request', message: 'unknown provider' });
    const key = Deno.env.get(SECRET[b.provider as Provider])?.trim();
    if (!key) return json(500, { error: 'no_key', message: `The ${SECRET[b.provider as Provider]} secret is not set in Supabase.` });
    try {
      return json(200, { models: await listModels(b.provider, key) });
    } catch (e) {
      return json(502, { error: (e as any).kind ?? 'network', message: (e as Error).message });
    }
  }
  const omni = b?.provider === 'gemini' && typeof b.model === 'string' && OMNI.test(b.model);
  if (omni && b.job != null && !Array.isArray(b.messages)) b.messages = [{ role: 'user', content: '(video job)' }];
  const going: Carry | null = b?.carry && typeof b.carry === 'object' ? b.carry : null; // the rest of a reply
  if (going && !Array.isArray(b.messages)) b.messages = [{ role: 'user', content: '(the rest of a reply)' }];
  const bad = validate(b) ?? carryBad(b) ?? hopBad(b) ?? (omni ? omniValidate(b) : null);
  if (bad) return json(400, { error: 'bad_request', message: bad });

  const p = b.provider as Provider;
  const key = Deno.env.get(SECRET[p])?.trim();
  if (!key) return json(500, { error: 'no_key', message: `The ${SECRET[p]} secret is not set in Supabase.` });
  if (omni) return omniRun(req, key, b, h, json);
  const keyBad = p === 'amazon' ? bedrockKeyProblem(key) : null;
  if (keyBad) return json(500, { error: 'key_format', message: keyBad });

  if (going && b.cancel === true) return json(200, { cancelled: !!(await oaiCancel(key, going.id)) });

  const enc = new TextEncoder();
  const inChars = going?.in ?? (b.system?.length ?? 0) + (b.messages as Msg[]).reduce((n, m) => n + textOf(m.content).length, 0);
  // A reply that may take several calls (v0.53.0), and where it has got to.
  const cur: Carry | null = going ? { id: going.id, after: going.after, t: going.t, th: going.th, s: going.s, in: going.in, gap: going.gap, att: going.att }
    : b.carry === true ? { id: '', after: 0, t: 0, th: 0, s: 0, in: inChars, gap: false, att: (b.messages as Msg[]).some((m) => parts(m.content).some((x) => x.type !== 'text')) } : null;

  const ctl = new AbortController();
  const t0 = Date.now();
  const lap = !!cur && b.overlap === true;
  let owner = true, over = false; // see Overlap above; over: nothing more to hand on
  const timer = setTimeout(() => ctl.abort(), lap ? lapMs() : cur ? carryMs() : WALL_MS);
  let nextTimer: ReturnType<typeof setTimeout> | undefined;
  let gone = false; // Stop pressed, or the page closed
  const leave = () => { gone = true; ctl.abort(); };
  req.signal.addEventListener('abort', leave);

  const { url, init, aws, ia } = going
    ? { url: `${RESPONSES}/${going.id}?stream=true&starting_after=${going.after}`, init: { headers: { authorization: `Bearer ${key}` } } as RequestInit, aws: false, ia: false }
    : await request(p, key, b);
  let res: Response | null = null;
  if (!going) {
    try {
      res = await fetch(url, { ...init, signal: ctl.signal });
    } catch (e) {
      clearTimeout(timer);
      return json(502, { error: 'network', message: `Could not reach ${p}: ${(e as Error).message}` });
    }
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      const text = await res.text().catch(() => '');
      // A 400 to a request that Google took before means that it will not go on from the token.
      return json(502, { error: b.hop && res.status === 400 ? 'hop_refused' : failKind(res.status, text, hasVideo(b.messages), p, !!b.search), status: res.status, message: `${p} answered ${res.status}: ${providerMessage(text)}` });
    }
  }

  const usage: Usage = going?.s ? { search: going.s } : {};
  let outChars = going ? going.t + going.th : 0;
  const out = new ReadableStream<Uint8Array>({
    async start(c) {
      const send = (o: unknown) => { try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { /* page gone */ } };
      let handed = false; // the page has been told to call again: the reply is not over
      const next = () => {
        if (over || !owner || !cur || cur.ended || ctl.signal.aborted) return;
        if (!cur.id || due.t || due.th) { nextTimer = setTimeout(next, 200); return; } // not yet, or a blank line is due
        owner = false;
        send({ next: { ...cur } });
      };
      const due = { t: false, th: false };
      if (lap) nextTimer = setTimeout(next, nextMs(!going));
      // How long OpenAI took to go on with a reply: numbers only, for the function's log.
      let waited = !!going;
      const moving = () => { if (waited) { waited = false; console.log(`carry: first new text after ${Date.now() - t0} ms, from event ${going!.after}`); } };
      // A piece with its place in the reply; g asks for a blank line before it.
      const piece = (k: 't' | 'th', s: string) => { const g = due[k]; due[k] = false; return { at: cur![k] - s.length, ...(g ? { g: 1 } : {}) }; };
      try {
        // An unnamed kind is sent once per reply; the page counts images itself.
        const told = new Set<string>(), srcs = new Set<string>();
        const sink: Out = {
          text: (t) => { outChars += t.length; moving(); send(lap ? { t, ...piece('t', t) } : { t }); },
          sep: (k) => { if (lap) due[k] = true; else if (k === 't') sink.text('\n\n'); else sink.think('\n\n'); },
          img: (mime, data) => { outChars += 1000; send({ img: { mime, data } }); },
          think: (t) => { outChars += t.length; moving(); send(lap ? { think: t, ...piece('th', t) } : { think: t }); },
          other: (k) => { outChars += 1; if (!told.has(k)) { told.add(k); send({ other: k }); } },
          // Web search (v0.32.0): each cited page once, and what was searched for.
          src: (url, title) => { if (typeof url === 'string' && /^https?:\/\//i.test(url) && !srcs.has(url)) { srcs.add(url); send({ src: { url, title: String(title || url).slice(0, 300) } }); } },
          query: (q) => { if (typeof q === 'string' && q.trim()) { outChars += q.length; send({ query: q.trim().slice(0, 500), ...(lap ? { n: usage.search } : {}) }); } },
          started: (id) => send(lap ? { started: id, from: { ...cur! } } : { started: id }), // from: where to begin again
        };
        try {
          if (going) {
            res = await fetch(url, { ...init, signal: ctl.signal });
            if (!res.ok || !res.body) throw new Error(`openai would not go on with the stream (${res.status})`);
          }
          await readStream(p, res!.body!, sink, usage, aws, ia, !!b.search, cur, b.hops === true);
          if (cur?.id && !cur.ended) throw new Error('the stream broke off');
        } catch (e) {
          // The reply still runs at OpenAI: go on by asking for it, without paying again.
          if (!cur?.id || cur.ended || ctl.signal.aborted || !owner) throw e;
          await oaiFollow(key, cur, sink, usage, ctl.signal, () => send({ wait: Math.round((Date.now() - t0) / 1000) }), !!b.search);
        }
        // ChatGPT gives no count of what its searches brought in: the input past the prompt, at 4
        // characters a token. Not possible with a photo or PDF in the call.
        if (p === 'openai' && usage.search && usage.in != null && !(cur ? cur.att : (b.messages as Msg[]).some((m) => parts(m.content).some((x) => x.type !== 'text')))) usage.pages = Math.max(0, usage.in - Math.ceil(inChars / 4));
        const { stop, token, ...u } = usage;
        // The stretch is full: where the next one starts, sized to what this one's speed fits in a call.
        const used = (b.hop?.used ?? 0) + (u.out ?? 0);
        const more: Hop | null = b.hops && stop === 'length' && token && u.out
          ? { token, used, size: Math.round(Math.min(HOP_MAX, Math.max(HOP_MIN, (u.out / Math.max(1, Date.now() - t0)) * HOP_MS))) } : null;
        if (more && used < hopTotal(b) - 200) send({ more, usage: u });
        else if (more) send({ done: true, usage: u, stop, more });
        else if (!owner) send({ over: true, usage: u, ...(stop ? { stop } : {}) });
        else send(stop ? { done: true, usage: u, stop } : { done: true, usage: u });
      } catch (e) {
        const timedOut = ctl.signal.aborted && !gone;
        if (!owner) { /* the call that took over reports what happened */ }
        else if (timedOut && cur?.id && !cur.ended) { handed = true; send({ carry: cur }); }
        else send(timedOut
          ? cur ? { error: 'provider_down', message: `No sign of a reply within ${(lap ? lapMs() : carryMs()) / 1000} s.` } : { error: 'timeout', message: 'Reply cut off at the 140 s limit.' }
          : { error: gone ? 'stream' : (e as any).kind ?? failKind(0, (e as Error).message, false, p), message: (e as Error).message });
      } finally {
        clearTimeout(timer); clearTimeout(nextTimer); over = true;
        if (!handed && owner) {
          const job = settle();
          (globalThis as any).EdgeRuntime?.waitUntil?.(job);
          await job;
        }
        try { c.close(); } catch { /* already closed */ }
      }
    },
    cancel() { leave(); },
  });

  // Usage meter (Gary, 03/12/26): one row per reply, also when it took several calls. When the
  // provider gave no count (Stop pressed, failure mid-reply), estimate at 4 characters a token and
  // flag it.
  async function settle() {
    if (gone && cur?.id && !cur.ended) {
      const u = ((await oaiCancel(key!, cur.id)) ?? (await oaiState(key!, cur.id)))?.usage; // nobody is left to read it
      if (u?.output_tokens) { usage.in = u.input_tokens; usage.out = u.output_tokens; }
    }
    const jobs: Promise<void>[] = [];
    const exact = usage.in != null && usage.out != null;
    if (exact || outChars > 0) {
      // An image model's reply that names its image tokens is two rows (v0.22.1): the images
      // under the model, its text and thinking under '<model>:text', priced at the text rate.
      const split = exact && usage.img != null && IMAGE_MODEL.test(b.model);
      const img = split ? Math.min(usage.img!, usage.out!) : 0;
      // Cached input has its own rates (v0.29.1): '<model>:cache-read' and '<model>:cache-write' rows.
      const cr = usage.cread ?? 0, cw = usage.cwrite ?? 0;
      if (exact && (cr || cw)) {
        jobs.push(recordUsage(req, p, b.model, usage.in! - cr - cw, usage.out!, false));
        if (cr) jobs.push(recordUsage(req, p, b.model + ':cache-read', cr, 0, false));
        if (cw) jobs.push(recordUsage(req, p, b.model + ':cache-write', cw, 0, false));
      } else if (split) jobs.push(recordUsage(req, p, b.model, usage.in!, img, false), recordUsage(req, p, b.model + ':text', 0, usage.out! - img, false));
      else jobs.push(recordUsage(req, p, b.model, exact ? usage.in! : Math.ceil(inChars / 4), exact ? usage.out! : Math.ceil(outChars / 4), !exact));
    }
    // Web searches carry a fee each (v0.32.0): their number goes in as the '<model>:search' row.
    if (usage.search) jobs.push(recordUsage(req, p, b.model + ':search', usage.search, 0, !exact));
    await Promise.all(jobs);
  }
  return new Response(out, { headers: { ...h, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
});
