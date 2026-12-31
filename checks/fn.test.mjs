// ac-chat behaviour checks, run in Node with Deno shimmed and every provider mocked.
// node --experimental-strip-types checks/fn.test.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const env = { SUPABASE_URL: 'https://ref.supabase.co', AC_ANTHROPIC_API_KEY: 'k-a', AC_OPENAI_API_KEY: 'k-o', AC_GEMINI_API_KEY: 'k-g', AC_DEEPSEEK_API_KEY: 'k-d', AC_QWEN_API_KEY: 'k-q', AC_BEDROCK_API_KEY: 'ABSKkb', AC_VERCEL_API_KEY: 'k-v' };
globalThis.acOmniTiming = { poll: 1, hand: 60000 };
globalThis.acCarryTiming = { poll: 5, hand: 60 };
let handler;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };

const calls = [];
// Provider failures as each provider really words them, keyed by a test model id.
const FAILS = {
  'a-401': { status: 401, body: '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}', want: 'key_rejected' },
  'g-400key': { status: 400, body: '{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}', want: 'key_rejected' },
  'o-quota': { status: 429, body: '{"error":{"message":"You exceeded your current quota, please check your plan and billing details.","type":"insufficient_quota"}}', want: 'no_credit' },
  'o-rate': { status: 429, body: '{"error":{"message":"Rate limit reached for requests","type":"requests"}}', want: 'rate_limit' },
  'd-402': { status: 402, body: '{"error":{"message":"Insufficient Balance","type":"unknown_error"}}', want: 'no_credit' },
  'q-401': { status: 401, body: '{"error":{"message":"Incorrect API key provided.","type":"invalid_request_error","code":"invalid_api_key"}}', want: 'key_rejected' },
  'g-freeday': { status: 429, body: '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 250","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaMetric":"generativelanguage.googleapis.com/generate_content_free_tier_requests","quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}', want: 'free_quota' },
  'g-freemin': { status: 429, body: '{"error":{"code":429,"message":"You exceeded your current quota. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 10","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}]}}', want: 'rate_limit' },
  'g-paidmin': { status: 429, body: '{"error":{"code":429,"message":"Quota exceeded","status":"RESOURCE_EXHAUSTED","details":[{"violations":[{"quotaId":"GenerateContentInputTokensPerModelPerMinute"}]}]}}', want: 'rate_limit' },
  'q-free': { status: 403, body: '{"error":{"code":"AllocationQuota.FreeTierOnly","message":"The free tier of the model has been exhausted. If you wish to continue access the model on a paid basis, please disable the \\"use free tier only\\" mode in the management console."}}', want: 'free_quota' },
  'o-novision': { status: 400, body: '{"error":{"message":"Invalid content type. image_url is only supported by certain models.","type":"invalid_request_error"}}', want: 'no_vision' },
  'q-novision': { status: 400, body: '{"error":{"code":"invalid_parameter_error","message":"The model does not support image input."}}', want: 'no_vision' },
  'q-arrear': { status: 400, body: '{"code":"Arrearage","message":"Access denied, please make sure your account is in good standing."}', want: 'no_credit' },
  'o-404': { status: 404, body: '{"error":{"message":"The model `x` does not exist or you do not have access to it.","code":"model_not_found"}}', want: 'model_not_found' },
  'g-404': { status: 404, body: '{"error":{"code":404,"message":"models/x is not found for API version v1beta","status":"NOT_FOUND"}}', want: 'model_not_found' },
  'a-529': { status: 529, body: '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}', want: 'provider_down' },
  'x-html': { status: 503, body: '<html>Service Unavailable</html>', want: 'provider_down' },
  'g-imgcfg': { status: 400, body: '{"error":{"code":400,"message":"Invalid value at \'generation_config.image_config.aspect_ratio\'","status":"INVALID_ARGUMENT"}}', want: 'bad_image' },
  'g-modelturn': { status: 400, body: '{"error":{"code":400,"message":"Requests ending with a model turn are not supported.","status":"INVALID_ARGUMENT"}}', want: 'provider_error' },
  // Amazon Bedrock (Ergo, v0.12.0): a refused model, a bad key, a throttle and a wrong id.
  'e-noaccess': { status: 403, body: '{"message":"You don\'t have access to the model with the specified model ID."}', want: 'no_access' },
  'e-key': { status: 403, body: '{"Message":"Invalid API Key format: Must start with pre-defined prefix"}', want: 'key_rejected' },
  'e-token': { status: 403, body: '{"message":"The security token included in the request is invalid."}', want: 'key_rejected' },
  'e-throttle': { status: 429, body: '{"message":"Too many tokens per day, please wait before trying again."}', want: 'rate_limit' },
  'e-scp': { status: 401, body: '{"Message":"User: arn:aws:iam::123456789012:user/MantleApiKey-x is not authorized to perform: bedrock:CallWithBearerToken on resource: * with an explicit deny in a service control policy: arn:aws:organizations::111122223333:policy/o-abc/service_control_policy/p-xyz"}', want: 'no_access' },
  'e-sig': { status: 403, body: '{"message":"The request signature we calculated does not match the signature you provided. Check your AWS Secret Access Key and signing method."}', want: 'key_rejected' },
  'e-notallowed': { status: 400, body: '{"message":"Operation not allowed"}', want: 'account_blocked' },
  'spacexai/grok-402': { status: 402, body: '{"error":{"message":"Insufficient credits","type":"insufficient_funds"}}', want: 'no_credit' },
  'spacexai/grok-budget': { status: 402, body: '{"error":{"message":"Budget exceeded for this API key","type":"quota_for_entity_exceeded"}}', want: 'budget' },
  'spacexai/grok-free': { status: 403, body: '{"error":{"message":"This model is not available on the free tier. Purchase credits to use it.","type":"forbidden"}}', want: 'not_free' },
  'spacexai/grok-verify': { status: 403, body: '{"error":{"message":"Add a payment method to use AI Gateway","type":"customer_verification_required"}}', want: 'no_credit' },
  'spacexai/grok-rule': { status: 403, body: '{"error":{"message":"Model blocked by your team restrictions","type":"forbidden"}}', want: 'no_access' },
  'spacexai/grok-key': { status: 401, body: '{"error":{"message":"Invalid API key","type":"authentication_error"}}', want: 'key_rejected' },
  'spacexai/grok-effort': { status: 400, body: '{"error":{"message":"reasoning_effort max is not supported by this model"}}', want: 'bad_level' },
  'e-badid': { status: 400, body: '{"message":"The provided model identifier is invalid."}', want: 'model_not_found' },
  'o-verify': { status: 400, body: '{"error":{"message":"Your organization must be verified to generate reasoning summaries. Please go to: https://platform.openai.com/settings/organization/general and click on Verify Organization.","type":"invalid_request_error","param":"reasoning.summary","code":"unsupported_value"}}', want: 'needs_verification' },
  'o-effort': { status: 400, body: '{"error":{"message":"Unsupported value: \'reasoning.effort\' does not support \'xhigh\' with this model. Supported values are: \'low\', \'medium\', and \'high\'.","type":"invalid_request_error","param":"reasoning.effort","code":"unsupported_value"}}', want: 'bad_level' },
  'a-off': { status: 400, body: '{"type":"error","error":{"type":"invalid_request_error","message":"thinking.type: \'disabled\' is not supported for this model. Use effort to control thinking."}}', want: 'bad_level' },
  'q-inspect': { status: 400, body: '{"code":"DataInspectionFailed","message":"Input data may contain inappropriate content."}', want: 'blocked' },
};
// AWS event stream frames (Bedrock ConverseStream), with real CRCs, sent in 7-byte pieces.
const crc32 = (b) => { let crc = 0xFFFFFFFF; for (const x of b) { let c = (crc ^ x) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; };
const frame = (headers, payload) => {
  const hb = Buffer.concat(Object.entries(headers).map(([k, v]) => { const kb = Buffer.from(k), vb = Buffer.from(v); const o = Buffer.alloc(4 + kb.length + vb.length); o[0] = kb.length; kb.copy(o, 1); o[1 + kb.length] = 7; o.writeUInt16BE(vb.length, 2 + kb.length); vb.copy(o, 4 + kb.length); return o; }));
  const pb = Buffer.from(JSON.stringify(payload));
  const pre = Buffer.alloc(8); pre.writeUInt32BE(16 + hb.length + pb.length, 0); pre.writeUInt32BE(hb.length, 4);
  const pc = Buffer.alloc(4); pc.writeUInt32BE(crc32(pre));
  const body = Buffer.concat([pre, pc, hb, pb]);
  const mc = Buffer.alloc(4); mc.writeUInt32BE(crc32(body));
  return Buffer.concat([body, mc]);
};
const awsEv = (type, payload) => frame({ ':event-type': type, ':content-type': 'application/json', ':message-type': 'event' }, payload);
const awsExc = (type, message) => frame({ ':exception-type': type, ':content-type': 'application/json', ':message-type': 'exception' }, { message });
const awsStream = (frames) => new Response(new ReadableStream({ start(c) { const all = Buffer.concat(frames); for (let i = 0; i < all.length; i += 7) c.enqueue(new Uint8Array(all.subarray(i, i + 7))); c.close(); } }), { status: 200, headers: { 'content-type': 'application/vnd.amazon.eventstream' } });
const sse = (events) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const ev of events) c.enqueue(e.encode('data: ' + (typeof ev === 'string' ? ev : JSON.stringify(ev)) + '\n\n')); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
// Gemini Omni video jobs (v0.23.0): job id -> the statuses its GETs return, in order.
const OMNI_JOBS = {};
const omniDone = (id) => ({ id, status: 'completed', model: 'gemini-omni-1.2-flash', object: 'interaction', steps: [
  { type: 'user_input', content: [{ type: 'text', text: 'a cat' }] },
  { type: 'thought', content: [{ type: 'thought', text: 'Plan the shot' }] },
  { type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', data: 'AAAAIGZ0eXA=' }, { type: 'hologram' }] }],
  usage: { total_input_tokens: 12, total_output_tokens: 46336, total_thought_tokens: 300, total_tokens: 46648 } });
// Bedrock reports cached input apart from inputTokens (v0.29.1)
const E_CACHE = { 'e-cache': { cacheReadInputTokens: 4000, cacheWriteInputTokens: 600, totalTokens: 4646 }, 'e-cwrite': { cacheReadInputTokens: 0, cacheWriteInputTokens: 1500, totalTokens: 1546 } };
// OpenAI's background replies (v0.53.0), one per test, by model or id. `ev` are the stream's events; the
// first stream sends `first` of them, then hangs (or breaks off); a resumed one sends the rest after
// starting_after, unless OpenAI refuses it; GET without stream answers `states` in turn.
const BG = {};
function bgStream(evs, then, signal) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ start(c) {
    for (const x of evs) c.enqueue(enc.encode(`event: ${x.type}\ndata: ${JSON.stringify(x)}\n\n`));
    if (then === 'end') return c.close();
    signal?.addEventListener('abort', () => { try { c.error(new DOMException('aborted', 'AbortError')); } catch { /* closed */ } });
  } }), { headers: { 'content-type': 'text/event-stream' } });
}
function background([, id, cancel, query], url, init) {
  const r = BG[id ? id.replace('resp_', '') : calls.at(-1).body.model];
  if (!r) return new Response('{"error":{"message":"Response not found."}}', { status: 404 });
  if (cancel && r.noCancel) return new Response('{"error":{"message":"Cannot cancel a completed response."}}', { status: 400 });
  if (cancel) return Response.json({ id, status: 'cancelled', usage: r.cancelUsage ?? null });
  if (!id && r.late) { // the rest comes on the same stream after a while (v0.56.0)
    const enc = new TextEncoder(), put = (c, evs) => { for (const x of evs) c.enqueue(enc.encode(`data: ${JSON.stringify(x)}\n\n`)); };
    return new Response(new ReadableStream({ start(c) { put(c, r.ev.slice(0, r.first)); setTimeout(() => { try { put(c, r.ev.slice(r.first)); c.close(); } catch { /* gone */ } }, r.late); } }), { headers: { 'content-type': 'text/event-stream' } });
  }
  if (!id) return bgStream(r.ev.slice(0, r.first), r.breaks ? 'end' : r.first < r.ev.length ? 'hang' : 'end', init.signal);
  if (query) {
    if (r.refuse) return new Response('{"error":{"message":"This response can no longer be streamed because it is more than 5 minutes old."}}', { status: 400 });
    const after = Number(new URL(url).searchParams.get('starting_after'));
    const left = r.ev.filter((x) => x.sequence_number > after), k = r.next ?? left.length;
    return bgStream(left.slice(0, k), k < left.length ? 'hang' : 'end', init.signal);
  }
  const st = r.states.length > 1 ? r.states.shift() : r.states[0];
  return typeof st === 'number' ? new Response('{"error":{"message":"gone"}}', { status: st }) : Response.json({ id, ...st });
}
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
  const bg = /\/v1\/responses(?:\/([^/?]+)(\/cancel)?(\?.*)?)?$/.exec(url);
  if (bg && (bg[1] || calls.at(-1).body.background)) return background(bg, url, init);
  if (url.endsWith('/v1beta/interactions')) {
    const b = calls.at(-1).body;
    // Helium auto video (v0.26.0): a streamed Interactions call.
    if (b.stream) {
      const own = FAILS[b.model];
      if (own) return own.sse ? sse(own.sse) : new Response(own.body, { status: own.status });
      if (JSON.stringify(b.input).includes('ia-fail')) return new Response('{"error":{"code":400,"message":"Request contains an invalid argument.","status":"INVALID_ARGUMENT"}}', { status: 400 });
      return sse([
        { event_type: 'interaction.created', interaction: { id: 'int_h1', status: 'in_progress' } },
        { event_type: 'step.start', index: 0, step: { type: 'thought' } },
        { event_type: 'step.delta', index: 0, delta: { type: 'thought_summary', content: { type: 'text', text: 'Reading the transcript' } } },
        { event_type: 'step.delta', index: 0, delta: { type: 'thought_signature', signature: 'sig' } },
        { event_type: 'step.stop', index: 0 },
        { event_type: 'step.start', index: 1, step: { type: 'processing_call', id: 'call_01' } },
        { event_type: 'step.start', index: 2, step: { type: 'processing_result', call_id: 'call_01' } },
        { event_type: 'step.start', index: 3, step: { type: 'processing_call', id: 'call_02' } },
        { event_type: 'step.start', index: 4, step: { type: 'model_output' } },
        { event_type: 'step.delta', index: 4, delta: { type: 'text', text: 'Three points' } },
        { event_type: 'step.stop', index: 4 },
        { event_type: 'interaction.completed', interaction: { id: 'int_h1', status: 'completed', usage: { total_input_tokens: 400, total_output_tokens: 50, total_thought_tokens: 900, total_tool_use_tokens: 6000, input_tokens_by_modality: [{ modality: 'text', tokens: 400 }], tool_use_tokens_by_modality: [{ modality: 'video', tokens: 5000 }, { modality: 'text', tokens: 1000 }] } } },
        '[DONE]',
      ]);
    }
    if (b.input.some((x) => x.text === 'refuse')) return new Response('{"error":{"code":400,"message":"The prompt was blocked by safety filters.","status":"INVALID_ARGUMENT"}}', { status: 400 });
    const id = 'v1_' + (Object.keys(OMNI_JOBS).length + 1);
    OMNI_JOBS[id] = b.input.some((x) => x.text === 'fail') ? ['in_progress', 'failed'] : b.input.some((x) => x.text === 'slow') ? Array(500).fill('in_progress') : ['in_progress', 'in_progress', 'completed'];
    return Response.json({ id, status: 'in_progress' });
  }
  const oj = /\/v1beta\/interactions\/([^/]+?)(\/cancel)?$/.exec(url);
  if (oj) {
    if (oj[2]) return Response.json({ id: oj[1], status: 'cancelled' });
    const q = OMNI_JOBS[oj[1]];
    if (!q) return new Response('{"error":{"code":404,"message":"Interaction not found","status":"NOT_FOUND"}}', { status: 404 });
    const st = q.length > 1 ? q.shift() : q[0];
    if (st === 'completed') return Response.json(omniDone(oj[1]));
    if (st === 'failed') return Response.json({ id: oj[1], status: 'failed', errors: [{ message: 'Generated video was blocked by safety filters.' }] });
    return Response.json({ id: oj[1], status: st });
  }
  if (url.includes('ai-gateway.vercel.sh/v1/models')) return Response.json({ object: 'list', data: [{ id: 'amazon/ergo-1.0' }, { id: 'openai/gpt-5.5' }, { id: 'amazon/ergo-1.0-embed' }, { id: 'spacexai/grok-4.7' }, { id: 'spacexai/grok-imagine-image' }, { id: 'spacexai/grok-imagine-video' }] });
  if (url.includes('/inference-profiles?')) return Response.json({ inferenceProfileSummaries: [{ inferenceProfileId: 'global.amazon.ergo-1.0', inferenceProfileName: 'GLOBAL Amazon Ergo 1.0' }, { inferenceProfileId: 'global.anthropic.claude-opus-5-5', inferenceProfileName: 'GLOBAL Claude' }] });
  if (/\/models(\?|$)/.test(url)) {
    if (url.includes('anthropic')) return Response.json({ data: [{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }] });
    if (url.includes('googleapis')) return Response.json({ models: [{ name: 'models/gemini-omni-1.2-flash', supportedGenerationMethods: [] }, { name: 'models/gemini-4-argon', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] }, { name: 'models/gemini-4-argon-image', supportedGenerationMethods: ['generateContent'] }] });
    if (url.includes('openai')) return Response.json({ data: [{ id: 'gpt-6.2-sol' }, { id: 'gpt-6-realtime' }, { id: 'text-embedding-4' }, { id: 'tts-2' }] });
    return Response.json({ data: [{ id: 'qwen-max' }, { id: 'deepseek-flash' }] });
  }
  if (url.includes('/rest/v1/rpc/')) return new Response(null, { status: 204 });
  const conv = /\/model\/([^/]+)\/converse-stream$/.exec(url);
  const fb = FAILS[calls.at(-1).body?.model] ?? (conv && FAILS[decodeURIComponent(conv[1])]) ?? Object.entries(FAILS).find(([k]) => url.includes('/models/' + k + ':'))?.[1];
  if (fb) return fb.sse ? sse(fb.sse) : new Response(fb.body, { status: fb.status });
  const mdl = calls.at(-1).body?.model ?? (/models\/([^:]+):/.exec(url)?.[1]) ?? (conv && decodeURIComponent(conv[1]));
  if (conv && mdl === 'e-throttle-mid') return awsStream([awsEv('messageStart', { role: 'assistant' }), awsEv('contentBlockDelta', { contentBlockIndex: 0, delta: { text: 'par' } }), awsExc('throttlingException', 'Too many tokens, please wait before trying again.')]);
  if (conv) return awsStream([awsEv('messageStart', { role: 'assistant' }),
    awsEv('contentBlockDelta', { contentBlockIndex: 0, delta: { reasoningContent: { text: 'Think' } } }), awsEv('contentBlockDelta', { contentBlockIndex: 0, delta: { reasoningContent: { signature: 'sig' } } }),
    awsEv('contentBlockStop', { contentBlockIndex: 0 }), awsEv('contentBlockDelta', { contentBlockIndex: 1, delta: { text: 'Hello ' } }), awsEv('contentBlockDelta', { contentBlockIndex: 1, delta: { text: 'Gary' } }),
    awsEv('contentBlockStart', { contentBlockIndex: 2, start: { toolUse: { name: 'x' } } }),
    awsEv('messageStop', { stopReason: mdl === 'e-long' ? 'max_tokens' : 'end_turn' }), awsEv('metadata', { usage: { inputTokens: 12, outputTokens: 34, totalTokens: 46, ...(E_CACHE[mdl] ?? {}) }, metrics: { latencyMs: 5 } })]);
  if (mdl === 'g-image-split') return sse([{ candidates: [{ content: { parts: [{ text: 'Done' }, { inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }] } }], usageMetadata: { promptTokenCount: 110, candidatesTokenCount: 1700, thoughtsTokenCount: 544, candidatesTokensDetails: [{ modality: 'TEXT', tokenCount: 20 }, { modality: 'IMAGE', tokenCount: 1680 }] } }]);
  if (mdl === 'g-paint') return sse([{ candidates: [{ content: { parts: [{ text: 'Here you go' }, { inlineData: { mimeType: 'image/png', data: 'iVBORw0K' }, thought: true }, { inlineData: { mimeType: 'image/png', data: 'iVBORw0KGgo=' } }, { executableCode: { code: 'print(1)' } }, { executableCode: { code: 'print(2)' } }] } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 1300 } }]);
  if (url.endsWith('/v1/responses')) {
    if (mdl === 'o-paint') return sse([{ type: 'response.created' }, { type: 'response.output_item.added', item: { type: 'reasoning' } }, { type: 'response.reasoning_summary_part.added' }, { type: 'response.reasoning_summary_text.delta', delta: 'hmm' }, { type: 'response.reasoning_summary_part.added' }, { type: 'response.reasoning_summary_text.delta', delta: 'ok' }, { type: 'response.output_item.added', item: { type: 'message' } }, { type: 'response.content_part.added', part: { type: 'output_text' } }, { type: 'response.output_text.delta', delta: 'Pic' }, { type: 'response.output_item.added', item: { type: 'image_generation_call' } }, { type: 'response.content_part.added', part: { type: 'output_audio' } }, { type: 'response.completed', response: { usage: { input_tokens: 3, output_tokens: 900, output_tokens_details: { reasoning_tokens: 800 } } } }]);
    if (mdl === 'o-hidden') return sse([{ type: 'response.output_item.added', item: { type: 'reasoning' } }, { type: 'response.output_text.delta', delta: 'Hi' }, { type: 'response.completed', response: { usage: { input_tokens: 3, output_tokens: 1300, output_tokens_details: { reasoning_tokens: 1234 } } } }]);
    return sse([{ type: 'response.output_text.delta', delta: 'O' }, { type: 'response.output_text.delta', delta: 'K' }, { type: 'response.completed', response: { usage: { input_tokens: 7, output_tokens: 1 } } }]);
  }
  if (mdl === 'a-empty-think') return sse([{ type: 'message_start', message: { usage: { input_tokens: 2 } } }, { type: 'content_block_start', content_block: { type: 'thinking', thinking: '' } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '' } }, { type: 'content_block_stop' }, { type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Yes' } }, { type: 'message_delta', usage: { output_tokens: 50 } }]);
  if (mdl === 'a-two-think') return sse([{ type: 'content_block_start', content_block: { type: 'thinking' } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'One' } }, { type: 'content_block_stop' }, { type: 'content_block_start', content_block: { type: 'thinking' } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'Two' } }, { type: 'content_block_stop' }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Yes' } }]);
  if (mdl === 'd-think') return sse([{ choices: [{ delta: { content: 'A' } }] }, { choices: [], usage: { prompt_tokens: 3, completion_tokens: 500, completion_tokens_details: { reasoning_tokens: 400 } } }, '[DONE]']);
  if (mdl === 'o-paint') return sse([{ choices: [{ delta: { role: 'assistant', content: 'Pic', refusal: null, tool_calls: null } }] }, { choices: [{ delta: { images: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }] } }] }, { choices: [{ delta: { content: [{ type: 'image_url', image_url: { url: 'data:image/webp;base64,REVG' } }] } }] }, { choices: [{ delta: { reasoning_content: 'hmm' } }] }, { choices: [{ delta: { audio: { data: 'xx' } } }] }, { choices: [{ delta: { hologram: { a: 1 } } }] }, { choices: [], usage: { prompt_tokens: 3, completion_tokens: 900 } }, '[DONE]']);
  if (mdl === 'spacexai/grok-cached') return sse([{ choices: [{ delta: { role: 'assistant', reasoning: 'Plan' } }] }, { choices: [{ delta: { content: 'Done' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 50, total_tokens: 1350, completion_tokens_details: { reasoning_tokens: 300 }, prompt_tokens_details: { cached_tokens: 800 } } }, '[DONE]']);
  if (mdl === 'spacexai/grok-think') return sse([{ choices: [{ delta: { role: 'assistant', reasoning: 'Plan' } }] }, { choices: [{ delta: { content: 'Done' }, finish_reason: 'stop' }] }, '[DONE]']);
  if (mdl === 'spacexai/grok-meta') return sse([{ choices: [{ delta: { role: 'assistant', reasoning: 'Plan', reasoning_details: [{ type: 'reasoning.text', text: 'Plan' }], phase: 'final', provider_metadata: { gateway: { routing: {} } } } }] }, { choices: [{ delta: { weird_part: 'x' } }] }, { choices: [{ delta: { content: 'Done' }, finish_reason: 'stop' }] }, '[DONE]']);
  if (mdl === 'e-think') return sse([{ choices: [{ delta: { role: 'assistant', reasoning: 'Plan' } }] }, { choices: [{ delta: { reasoning_content: ' it' } }] }, { choices: [{ delta: { content: 'Done' }, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 9, completion_tokens: 40 } }, '[DONE]']);
  if (mdl === 'a-think') return sse([{ type: 'message_start', message: { usage: { input_tokens: 2 } } }, { type: 'content_block_start', content_block: { type: 'thinking' } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'Let me see' } }, { type: 'content_block_start', content_block: { type: 'redacted_thinking' } }, { type: 'content_block_start', content_block: { type: 'text' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Yes' } }, { type: 'content_block_start', content_block: { type: 'server_tool_use' } }, { type: 'message_delta', usage: { output_tokens: 50 } }]);
  if (url.includes('anthropic.com')) {
    if (calls.at(-1).body.model === 'bad') return new Response(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model: bad' } }), { status: 404 });
    return sse([{ type: 'message_start', message: { usage: { input_tokens: 11 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } }, { type: 'message_delta', usage: { output_tokens: 2 } }, { type: 'message_stop' }]);
  }
  if (url.includes('googleapis')) return sse([{ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'Gem' }] } }] }, { candidates: [{ content: { parts: [{ text: 'ini' }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } }]);
  return sse([{ choices: [{ delta: { content: 'O' } }] }, { choices: [{ delta: { content: 'K' } }] }, { choices: [], usage: { prompt_tokens: 7, completion_tokens: 1 } }, '[DONE]']);
};

const fn = path.resolve(import.meta.dirname, '../supabase/functions/ac-chat/index.ts');
await import(pathToFileURL(fn).href);
assert.ok(handler, 'Deno.serve called');

const jwt = (payload) => 'x.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.y';
const GARY = jwt({ sub: 'a1e638be-09d0-44f3-8cf7-54fc441d0525', role: 'authenticated' }); // garyaichat
const ERIC_AC = jwt({ sub: 'ce511d8f-6062-48b8-9576-43cc0c5787aa', role: 'authenticated' }); // ericaichat
const GARY_TB = jwt({ sub: '40d3790a-88d0-44f5-8425-2cedbaa6a147', role: 'authenticated' }); // travelboard sign-in
const ERIC = jwt({ sub: 'b6489367-7466-4f90-97ae-60b2d63ad242', role: 'authenticated' }); // travelboard sign-in
const post = (body, tok = GARY, origin = 'https://jeuron-hue.github.io') => handler(new Request('https://x/functions/v1/ac-chat', { method: 'POST', headers: { authorization: 'Bearer ' + tok, apikey: 'sb_publishable_test', origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const usageRows = () => calls.filter((c) => c.url.includes('/rest/v1/rpc/ac_usage_add'));
const lines = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
const msgs = [{ role: 'user', content: 'hi' }];
let n = 0; const ok = (m) => { n++; console.log('ok', m); };

// auth
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, 'nope')).status, 401); ok('no JWT is 401');
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, ERIC)).status, 403); ok("Eric's travelboard sign-in is 403");
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, GARY_TB)).status, 403); ok("Gary's travelboard sign-in is 403 (aichat has its own sign-ins from v0.9.0)");
assert.equal((await post({ action: 'models', provider: 'openai' }, ERIC_AC)).status, 200); ok('ericaichat is admitted');
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, jwt({ role: 'anon' }))).status, 401); ok('anon key is 401');
const pre = await handler(new Request('https://x', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }));
assert.equal(pre.headers.get('access-control-allow-origin'), 'https://jeuron-hue.github.io'); ok('CORS does not echo other origins');

// validation
for (const [b, why] of [[{ provider: 'x', model: 'm', messages: msgs }, 'provider'], [{ provider: 'openai', model: 'a b', messages: msgs }, 'model'], [{ provider: 'openai', model: 'm', messages: [] }, 'empty'], [{ provider: 'openai', model: 'm', messages: [{ role: 'system', content: 'x' }] }, 'role']]) {
  assert.equal((await post(b)).status, 400, why);
}
ok('bad requests are 400');
delete env.AC_QWEN_API_KEY;
const nk = await post({ provider: 'qwen', model: 'qwen-max', messages: msgs });
assert.equal(nk.status, 500); assert.match((await nk.json()).message, /AC_QWEN_API_KEY/); ok('missing key names the secret');
env.AC_QWEN_API_KEY = 'k-q';

// each provider streams
calls.length = 0;
let out = await lines(await post({ provider: 'anthropic', model: 'claude-opus-5-5', system: 'S', messages: [{ role: 'assistant', content: 'a' }, { role: 'user', content: 'u1' }, { role: 'user', content: 'u2' }] }));
assert.deepEqual(out, [{ t: 'Hel' }, { t: 'lo' }, { done: true, usage: { in: 11, out: 2 } }]);
const ab = calls[0].body;
assert.equal(calls[0].init.headers['x-api-key'], 'k-a'); assert.equal(ab.system, 'S'); assert.equal(ab.stream, true);
assert.deepEqual(ab.messages, [{ role: 'user', content: '(conversation continues)' }, { role: 'assistant', content: 'a' }, { role: 'user', content: 'u1\n\nu2' }]);
ok('Claude streams; turns merged and start with user');
let ur = usageRows();
assert.equal(ur.length, 1);
assert.equal(ur[0].url, 'https://ref.supabase.co/rest/v1/rpc/ac_usage_add');
assert.deepEqual(ur[0].body, { p_provider: 'anthropic', p_model: 'claude-opus-5-5', p_in: 11, p_out: 2, p_estimated: false });
assert.equal(ur[0].init.headers.authorization, 'Bearer ' + GARY); assert.equal(ur[0].init.headers.apikey, 'sb_publishable_test');
assert.ok(!JSON.stringify(ur[0].body).includes('u1'), 'no chat text in the usage row');
ok('usage row written as the caller: provider, model, exact tokens, no text');

calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'gemini-4-argon', system: 'S', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'r' }, { role: 'user', content: 'q2' }] }));
assert.deepEqual(out, [{ think: 'thinking' }, { t: 'Gem' }, { t: 'ini' }, { done: true, usage: { in: 5, out: 3 } }]);
assert.match(calls[0].url, /models\/gemini-4-argon:streamGenerateContent\?alt=sse$/);
assert.equal(calls[0].body.generationConfig.responseModalities, undefined);
assert.equal(calls[0].init.headers['x-goog-api-key'], 'k-g');
assert.deepEqual(calls[0].body.contents.map((c) => c.role), ['user', 'model', 'user']);
assert.equal(calls[0].body.systemInstruction.parts[0].text, 'S');
ok('Gemini streams, passes thought text on as reasoning, maps roles');

for (const [p, host, key, tokField] of [['deepseek', 'api.deepseek.com', 'k-d', 'max_tokens'], ['qwen', 'dashscope-intl.aliyuncs.com', 'k-q', 'max_tokens']]) {
  calls.length = 0;
  out = await lines(await post({ provider: p, model: 'm-1', system: 'S', messages: msgs, max_tokens: 5 }));
  assert.deepEqual(out, [{ t: 'O' }, { t: 'K' }, { done: true, usage: { in: 7, out: 1 } }], p);
  assert.ok(calls[0].url.includes(host), p);
  assert.equal(calls[0].init.headers.authorization, 'Bearer ' + key);
  assert.equal(calls[0].body[tokField], 256, p + ' token floor');
  assert.equal(calls[0].body.messages[0].role, 'system');
}
ok('DeepSeek and Qwen stream through the OpenAI format');

// ChatGPT on the Responses API (v0.13.0)
calls.length = 0;
out = await lines(await post({ provider: 'openai', model: 'gpt-6.2-sol', system: 'S', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'r' }, { role: 'user', content: 'q2' }], max_tokens: 5 }));
assert.deepEqual(out, [{ t: 'O' }, { t: 'K' }, { done: true, usage: { in: 7, out: 1 } }]);
assert.equal(calls[0].url, 'https://api.openai.com/v1/responses');
assert.equal(calls[0].init.headers.authorization, 'Bearer k-o');
assert.deepEqual(calls[0].body, { model: 'gpt-6.2-sol', stream: true, store: false, max_output_tokens: 256, instructions: 'S', reasoning: { summary: 'auto' },
  input: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'r' }, { role: 'user', content: 'q2' }] });
calls.length = 0;
await lines(await post({ provider: 'openai', model: 'gpt-4o', messages: msgs }));
assert.equal(calls[0].body.reasoning, undefined, 'no reasoning field for a model that does not reason');
ok('ChatGPT streams through the Responses API, keeps nothing at OpenAI, asks for reasoning summaries');

// Ergo on Amazon Bedrock (v0.12.0): Chat Completions in Singapore with the Bedrock API key
calls.length = 0;
out = await lines(await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', system: 'S', messages: msgs, max_tokens: 8000 }));
assert.deepEqual(out, [{ t: 'O' }, { t: 'K' }, { done: true, usage: { in: 7, out: 1 } }]);
assert.equal(calls[0].url, 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1/chat/completions');
assert.equal(calls[0].init.headers.authorization, 'Bearer ABSKkb');
assert.equal(calls[0].body.model, 'global.amazon.ergo-1.0');
assert.equal(calls[0].body.max_completion_tokens, 16384, 'Ergo gets room to reason');
assert.equal(calls[0].body.max_tokens, undefined);
assert.equal(calls[0].body.messages[0].role, 'system');
assert.deepEqual(usageRows().at(-1).body, { p_provider: 'amazon', p_model: 'global.amazon.ergo-1.0', p_in: 7, p_out: 1, p_estimated: false });
out = await lines(await post({ provider: 'amazon', model: 'e-think', messages: msgs }));
assert.deepEqual(out, [{ think: 'Plan' }, { think: ' it' }, { t: 'Done' }, { done: true, usage: { in: 9, out: 40 } }]);
let refusedErgo = await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: [{ role: 'user', content: [{ type: 'image', mime: 'image/png', data: 'QUJD' }] }] });
assert.equal(refusedErgo.status, 400); assert.match((await refusedErgo.json()).message, /amazon does not take images/);
delete env.AC_BEDROCK_API_KEY;
const nkb = await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: msgs });
assert.equal(nkb.status, 500); assert.match((await nkb.json()).message, /AC_BEDROCK_API_KEY/);
env.AC_BEDROCK_API_KEY = 'ABSKkb';
ok('Ergo with a Bedrock API key: Chat Completions (bearer, room to reason), reasoning passed on, text only, missing key named');

// Ergo with an IAM access key (v0.12.1): ConverseStream signed with SigV4 in us-east-1
env.AC_BEDROCK_API_KEY = 'AKIAIOSFODNN7EXAMPLE:wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
calls.length = 0;
let raw = await (await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', system: 'S', messages: [{ role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }, { role: 'user', content: [{ type: 'text', text: 'q2' }, { type: 'text', text: '\n\n' }] }] })).text();
out = raw.trim().split('\n').map((l) => JSON.parse(l));
assert.deepEqual(out, [{ think: 'Think' }, { t: 'Hello ' }, { t: 'Gary' }, { other: 'tool use' }, { done: true, usage: { in: 12, out: 34 } }]);
assert.equal(calls[0].url, 'https://bedrock-runtime.us-east-1.amazonaws.com/model/global.amazon.ergo-1.0/converse-stream');
const h0 = calls[0].init.headers;
assert.match(h0.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/\d{8}\/us-east-1\/bedrock\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/);
assert.match(h0['x-amz-date'], /^\d{8}T\d{6}Z$/);
assert.deepEqual(calls[0].body, { messages: [{ role: 'user', content: [{ text: 'q1' }] }, { role: 'assistant', content: [{ text: 'a1' }] }, { role: 'user', content: [{ text: 'q2\n\n' }] }], system: [{ text: 'S' }], inferenceConfig: { maxTokens: 16384 } });
calls.length = 0;
await lines(await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: msgs, thinking: 'high' }));
assert.deepEqual(calls[0].body.additionalModelRequestFields, { reasoning_effort: 'high' }, 'Ergo effort through Converse');
assert.ok(!raw.includes('wJalrXUt') && !JSON.stringify(h0).includes('wJalrXUt'), 'secret never sent or echoed');
assert.deepEqual(usageRows().at(-1).body, { p_provider: 'amazon', p_model: 'global.amazon.ergo-1.0', p_in: 12, p_out: 34, p_estimated: false });
// cached input (v0.29.1): counted in usage.in, named apart, and recorded in rows of its own
calls.length = 0;
out = await lines(await post({ provider: 'amazon', model: 'e-cache', messages: msgs }));
assert.deepEqual(out.at(-1).usage, { in: 4612, out: 34, cread: 4000, cwrite: 600 });
const byModel = () => usageRows().map((c) => [c.body.p_model, c.body.p_in, c.body.p_out, c.body.p_estimated]).sort((x, y) => x[0].localeCompare(y[0]));
assert.deepEqual(byModel(), [['e-cache', 12, 34, false], ['e-cache:cache-read', 4000, 0, false], ['e-cache:cache-write', 600, 0, false]]);
calls.length = 0;
out = await lines(await post({ provider: 'amazon', model: 'e-cwrite', messages: msgs }));
assert.deepEqual(out.at(-1).usage, { in: 1512, out: 34, cwrite: 1500 });
assert.deepEqual(byModel(), [['e-cwrite', 12, 34, false], ['e-cwrite:cache-write', 1500, 0, false]]);
ok('Ergo on Bedrock: cache reads and writes are counted and recorded apart; no row for a zero');
out = await lines(await post({ provider: 'amazon', model: 'e-long', messages: msgs }));
assert.equal(out.at(-1).stop, 'length');
out = await lines(await post({ provider: 'amazon', model: 'e-throttle-mid', messages: msgs }));
assert.deepEqual(out, [{ t: 'par' }, { error: 'rate_limit', message: 'throttlingException: Too many tokens, please wait before trying again.' }]);
for (const m of ['e-scp', 'e-sig', 'e-noaccess', 'e-notallowed']) assert.equal((await (await post({ provider: 'amazon', model: m, messages: msgs })).json()).error, FAILS[m].want, m);
calls.length = 0;
const mlAws = await (await post({ action: 'models', provider: 'amazon' })).json();
assert.deepEqual(mlAws.models.map((m) => m.id), ['global.amazon.ergo-1.0']);
assert.match(calls[0].init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\//);
env.AC_BEDROCK_API_KEY = 'ABSKkb';
ok('Ergo with an IAM access key: ConverseStream signed with SigV4, event stream read in pieces, reasoning, other parts, length, mid-stream throttle, SCP and signature errors, signed model list');

// AC_BEDROCK_API_KEY however it was pasted (v0.12.2)
const ID = 'AKIAIOSFODNN7EXAMPLE', SEC = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
for (const v of [`${ID}:${SEC}\n`, ` ${ID} : ${SEC} `, `${ID} ${SEC}`, `${ID}\n${SEC}`, `Access key ID,Secret access key\n${ID},${SEC}`, `"${ID}","${SEC}"`, `Access key: ${ID}\nSecret access key: ${SEC}`]) {
  env.AC_BEDROCK_API_KEY = v; calls.length = 0;
  out = await lines(await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: msgs }));
  assert.equal(out.at(-1).done, true, JSON.stringify(v));
  assert.match(calls[0].init.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\//, JSON.stringify(v));
}
for (const [v, want] of [[ID, /has an access key ID but no 40-character secret/], [SEC, /has no access key ID/], ['MantleApiKey-abc123', /holds 19 characters, starting "Mant"/], [`${ID}:${SEC.slice(1)}`, /no 40-character secret/]]) {
  env.AC_BEDROCK_API_KEY = v; calls.length = 0;
  const r = await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: msgs });
  const j = await r.json();
  assert.equal(r.status, 500); assert.equal(j.error, 'key_format'); assert.match(j.message, want);
  assert.ok(!j.message.includes('wJalrXUt') && !j.message.includes('FODNN7'), 'secret never echoed');
  assert.equal(calls.length, 0, 'nothing sent to AWS');
  const ml = await post({ action: 'models', provider: 'amazon' });
  assert.equal((await ml.json()).error, 'key_format');
}
env.AC_BEDROCK_API_KEY = 'bedrock-api-key-xyz'; calls.length = 0;
await lines(await post({ provider: 'amazon', model: 'global.amazon.ergo-1.0', messages: msgs }));
assert.equal(calls[0].init.headers.authorization, 'Bearer bedrock-api-key-xyz');
env.AC_BEDROCK_API_KEY = 'ABSKkb';
ok('Ergo key read however it was pasted (colon, spaces, new line, IAM .csv, labels); anything else is key_format, says what it holds without the secret, and calls nothing');

// thinking (v0.13.0): each provider gets the picked level in its own words
const sent = async (b) => { calls.length = 0; await lines(await post({ messages: msgs, ...b })); return calls[0].body; };
let tb = await sent({ provider: 'anthropic', model: 'claude-opus-5-5' });
assert.deepEqual([tb.thinking, tb.output_config], [{ type: 'adaptive', display: 'summarized' }, undefined], 'Opus 5.5 default: summary asked for');
tb = await sent({ provider: 'anthropic', model: 'claude-opus-5-5', thinking: 'xhigh' });
assert.deepEqual([tb.thinking, tb.output_config], [{ type: 'adaptive', display: 'summarized' }, { effort: 'xhigh' }]);
assert.deepEqual((await sent({ provider: 'anthropic', model: 'claude-sonnet-5-5', thinking: 'off' })).thinking, { type: 'between_tools' });
tb = await sent({ provider: 'anthropic', model: 'claude-haiku-5-5', thinking: 'off' });
assert.deepEqual([tb.thinking, tb.output_config], [{ type: 'disabled' }, undefined]);
tb = await sent({ provider: 'anthropic', model: 'claude-opus-4-8' });
assert.equal(tb.thinking, undefined, 'Opus 4.8 runs without thinking by default, left so');
tb = await sent({ provider: 'anthropic', model: 'claude-haiku-4-5', thinking: 'high' });
assert.deepEqual([tb.thinking, tb.output_config], [undefined, undefined], 'older Claude models get nothing new');
tb = await sent({ provider: 'gemini', model: 'gemini-4-hydrogen' });
assert.deepEqual(tb.generationConfig.thinkingConfig, { includeThoughts: true });
tb = await sent({ provider: 'gemini', model: 'gemini-4-hydrogen', thinking: 'high' });
assert.deepEqual(tb.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'high' });
tb = await sent({ provider: 'gemini', model: 'gemini-helium', thinking: 'xhigh' });
assert.deepEqual(tb.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'xhigh' }, 'Gemini Helium takes a thinking level');
assert.deepEqual((await sent({ provider: 'gemini', model: 'gemini-helium' })).generationConfig.thinkingConfig, { includeThoughts: true });
assert.deepEqual((await sent({ provider: 'gemini', model: 'gemini-2.5-flash', thinking: 'low' })).generationConfig.thinkingConfig, { includeThoughts: true });
assert.equal((await sent({ provider: 'gemini', model: 'gemini-2.0-flash' })).generationConfig.thinkingConfig, undefined);
assert.deepEqual((await sent({ provider: 'openai', model: 'gpt-6.2-sol', thinking: 'high' })).reasoning, { effort: 'high', summary: 'auto' });
assert.deepEqual((await sent({ provider: 'openai', model: 'gpt-6.2-sol', thinking: 'low', reasoning_summary: false })).reasoning, { effort: 'low' });
assert.equal((await sent({ provider: 'openai', model: 'gpt-6.2-sol', reasoning_summary: false })).reasoning, undefined);
tb = await sent({ provider: 'deepseek', model: 'deepseek-flash', thinking: 'max' });
assert.deepEqual([tb.thinking, tb.reasoning_effort], [{ type: 'enabled' }, 'max']);
tb = await sent({ provider: 'deepseek', model: 'deepseek-flash', thinking: 'off' });
assert.deepEqual([tb.thinking, tb.reasoning_effort], [{ type: 'disabled' }, undefined]);
assert.equal((await sent({ provider: 'deepseek', model: 'deepseek-flash' })).thinking, undefined);
tb = await sent({ provider: 'qwen', model: 'qwen3.8-flash', thinking: 'low' });
assert.deepEqual([tb.enable_thinking, tb.thinking_budget], [true, 2048]);
tb = await sent({ provider: 'qwen', model: 'qwen3.8-flash', thinking: 'high' });
assert.deepEqual([tb.enable_thinking, tb.thinking_budget], [true, undefined]);
assert.equal((await sent({ provider: 'qwen', model: 'qwen4-max', thinking: 'off' })).enable_thinking, false);
assert.equal((await sent({ provider: 'amazon', model: 'global.amazon.ergo-1.0', thinking: 'max' })).reasoning_effort, 'max');
assert.equal((await post({ provider: 'openai', model: 'gpt-6.2-sol', messages: msgs, thinking: 'ultra' })).status, 400);
ok('thinking: Claude effort and summaries, Gemini levels and thoughts, ChatGPT reasoning, DeepSeek and Qwen switches, Ergo effort; bad level refused');

// Grok 4.7 via Vercel AI Gateway (v0.30.0, 24/12/26): same endpoint and key, usage filed under 'vercel'
calls.length = 0;
out = await lines(await post({ provider: 'grok', model: 'spacexai/grok-4.7', system: 'S', thinking: 'xhigh', messages: [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image', mime: 'image/png', data: 'QUJD' }] }] }));
assert.deepEqual(out, [{ t: 'O' }, { t: 'K' }, { done: true, usage: { in: 7, out: 1 } }]);
assert.equal(calls[0].url, 'https://ai-gateway.vercel.sh/v1/chat/completions');
assert.equal(calls[0].init.headers.authorization, 'Bearer k-v');
assert.deepEqual([calls[0].body.model, calls[0].body.reasoning_effort, calls[0].body.max_completion_tokens, calls[0].body.max_tokens, calls[0].body.stream_options], ['spacexai/grok-4.7', 'xhigh', 16384, undefined, undefined]);
assert.deepEqual(calls[0].body.messages[1].content[1], { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }, 'photos reach Grok');
assert.deepEqual(usageRows().at(-1).body, { p_provider: 'vercel', p_model: 'spacexai/grok-4.7', p_in: 7, p_out: 1, p_estimated: false }, 'filed under vercel, so no migration');
calls.length = 0;
out = await lines(await post({ provider: 'grok', model: 'spacexai/grok-cached', messages: msgs }));
assert.deepEqual(out.at(-1), { done: true, usage: { in: 1000, out: 350, cread: 800 } }, 'reasoning left out of completion_tokens is counted');
assert.deepEqual(usageRows().map((r) => [r.body.p_model, r.body.p_in, r.body.p_out]).sort(), [['spacexai/grok-cached', 200, 350], ['spacexai/grok-cached:cache-read', 800, 0]]);
const gPdf = await post({ provider: 'grok', model: 'spacexai/grok-4.7', messages: [{ role: 'user', content: [{ type: 'pdf', name: 'a.pdf', data: 'QUJD' }] }] });
assert.equal(gPdf.status, 400); assert.match((await gPdf.json()).message, /grok does not take PDFs/);
const mlK = await (await post({ action: 'models', provider: 'grok' })).json();
assert.deepEqual(mlK.models.map((m) => m.id), ['spacexai/grok-4.7']);
out = await lines(await post({ provider: 'grok', model: 'spacexai/grok-think', messages: msgs, thinking: 'high' }));
assert.deepEqual(out, [{ think: 'Plan' }, { t: 'Done' }, { done: true, usage: {} }]);
assert.equal(usageRows().at(-1).body.p_estimated, true, 'no usage object from Vercel: counted as an estimate');
// v0.14.1: Vercel's routine fields on every reply are not named; an unknown field still is.
out = await lines(await post({ provider: 'grok', model: 'spacexai/grok-meta', messages: msgs, thinking: 'medium' }));
assert.deepEqual(out, [{ think: 'Plan' }, { other: 'weird part' }, { t: 'Done' }, { done: true, usage: {} }]);
const noVk = (delete env.AC_VERCEL_API_KEY, await post({ provider: 'grok', model: 'spacexai/grok-4.7', messages: msgs }));
assert.equal(noVk.status, 500); assert.match((await noVk.json()).message, /AC_VERCEL_API_KEY/);
env.AC_VERCEL_API_KEY = 'k-v';
// v0.55.0 (Gary, 30/12/26): Ergo via Vercel is gone, and the key lets nothing but Grok through
calls.length = 0;
for (const [body, re] of [[{ provider: 'vercel', model: 'amazon/ergo-1.0', messages: msgs }, /taken out of aichat/], [{ provider: 'grok', model: 'amazon/ergo-1.0', messages: msgs }, /only Grok models/], [{ action: 'models', provider: 'vercel' }, /unknown provider/]]) {
  const r = await post(body); assert.equal(r.status, 400); assert.match((await r.json()).message, re);
}
assert.ok(!calls.some((c) => String(c.url).includes('vercel')), 'nothing reached Vercel');
ok('Ergo via Vercel is refused before anything is sent, under its own name and as a Grok model id');
ok('Grok via Vercel: Vercel key and endpoint, Thinking level, photos, cached input apart, PDFs refused, model list kept to Grok chat models');

// output that is not text (Gary, 03/12/26): images come through, nothing paid for is dropped
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'g-paint', messages: msgs }));
assert.deepEqual(out, [{ t: 'Here you go' }, { other: 'draft image from its thinking' }, { img: { mime: 'image/png', data: 'iVBORw0KGgo=' } }, { other: 'executable code' }, { done: true, usage: { in: 4, out: 1300 } }]);
assert.equal(calls[0].body.generationConfig.responseModalities, undefined, 'only image models are asked for images');
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-argon-image', messages: msgs }));
assert.deepEqual(calls[0].body.generationConfig.responseModalities, ['TEXT', 'IMAGE']);
assert.ok(calls[0].body.generationConfig.maxOutputTokens > 0);
// Nano Banana 3 (v0.21.0): an image model without -image in its id; thinking levels; no maxOutputTokens
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-nano-banana-3', thinking: 'minimal', messages: msgs }));
assert.match(calls[0].url, /models\/gemini-nano-banana-3:streamGenerateContent/);
assert.deepEqual(calls[0].body.generationConfig.responseModalities, ['TEXT', 'IMAGE']);
assert.deepEqual(calls[0].body.generationConfig.thinkingConfig, { includeThoughts: true, thinkingLevel: 'minimal' });
assert.equal(calls[0].body.generationConfig.maxOutputTokens, undefined);
assert.equal(calls[0].body.generationConfig.imageConfig, undefined, 'no image options, no imageConfig');
// image options (v0.22.0): size, shape and transparent background, Nano Banana only
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-nano-banana-3', image: { size: '4K', aspect: '16:9', transparent: true }, messages: msgs }));
assert.deepEqual(calls[0].body.generationConfig.imageConfig, { imageSize: '4K', aspectRatio: '16:9', background: 'TRANSPARENT' });
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-nano-banana-3', image: { aspect: '1:1' }, messages: msgs }));
assert.deepEqual(calls[0].body.generationConfig.imageConfig, { aspectRatio: '1:1' });
for (const [bad, why] of [[{ size: '4k' }, /1K, 2K, 4K or 8K/], [{ aspect: '7:3' }, /bad image shape/], [{ transparent: 'yes' }, /transparent/], [[1], /bad image options/]]) {
  const r = await post({ provider: 'gemini', model: 'gemini-nano-banana-3', image: bad, messages: msgs });
  assert.equal(r.status, 400); assert.match((await r.json()).message, why);
}
const notNb = await post({ provider: 'gemini', model: 'gemini-4-hydrogen', image: { size: '2K' }, messages: msgs });
assert.equal(notNb.status, 400); assert.match((await notNb.json()).message, /Nano Banana only/);
// image tokens apart (v0.22.1): usage.img, and two usage rows, the second at '<model>:text'
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'g-image-split', messages: msgs }));
assert.deepEqual(out.at(-1), { done: true, usage: { in: 110, out: 2244, img: 1680 } });
assert.deepEqual(usageRows().map((c) => [c.body.p_model, c.body.p_in, c.body.p_out]), [['g-image-split', 110, 1680], ['g-image-split:text', 0, 564]]);
ok('Gemini images reach the page; draft images and code parts are named, once each; image models (Nano Banana 3 too) are asked for images; its size, shape and transparent background go in imageConfig and are checked');
out = await lines(await post({ provider: 'openai', model: 'o-paint', messages: msgs }));
assert.deepEqual(out, [{ think: 'hmm' }, { think: '\n\n' }, { think: 'ok' }, { t: 'Pic' }, { other: 'image generation call' }, { other: 'output audio' }, { done: true, usage: { in: 3, out: 900 } }]);
ok('ChatGPT (Responses): reasoning summary parts, text, and unknown items are passed on, never dropped');
out = await lines(await post({ provider: 'deepseek', model: 'o-paint', messages: msgs }));
assert.deepEqual(out, [{ t: 'Pic' }, { img: { mime: 'image/png', data: 'QUJD' } }, { img: { mime: 'image/webp', data: 'REVG' } }, { think: 'hmm' }, { other: 'audio' }, { other: 'hologram' }, { done: true, usage: { in: 3, out: 900 } }]);
ok('OpenAI-style streams: images in either place, reasoning, and unknown parts are passed on, never dropped');
out = await lines(await post({ provider: 'openai', model: 'o-hidden', messages: msgs }));
assert.deepEqual(out, [{ t: 'Hi' }, { other: 'reasoning it did not show (1,234 tokens)' }, { done: true, usage: { in: 3, out: 1300 } }]);
out = await lines(await post({ provider: 'deepseek', model: 'd-think', messages: msgs }));
assert.deepEqual(out, [{ t: 'A' }, { other: 'reasoning it did not show (400 tokens)' }, { done: true, usage: { in: 3, out: 500 } }]);
out = await lines(await post({ provider: 'anthropic', model: 'a-empty-think', messages: msgs }));
assert.deepEqual(out, [{ other: 'hidden reasoning' }, { t: 'Yes' }, { done: true, usage: { in: 2, out: 50 } }]);
out = await lines(await post({ provider: 'anthropic', model: 'a-two-think', messages: msgs }));
assert.deepEqual(out.slice(0, 4), [{ think: 'One' }, { think: '\n\n' }, { think: 'Two' }, { t: 'Yes' }]);
ok('reasoning billed but not shown is named with its token count; Claude thinking blocks are kept apart');
out = await lines(await post({ provider: 'anthropic', model: 'a-think', messages: msgs }));
assert.deepEqual(out, [{ think: 'Let me see' }, { other: 'hidden reasoning' }, { t: 'Yes' }, { other: 'server tool use' }, { done: true, usage: { in: 2, out: 50 } }]);
ok('Claude: thinking is passed on, hidden reasoning and tool blocks are named');

// attachments: each provider gets images and PDFs in its own shape (Gary, 03/12/26)
const IMG = { type: 'image', mime: 'image/jpeg', data: 'AAAA' }, PDF = { type: 'pdf', name: 'spec.pdf', data: 'JVBERg==' };
const withAtt = [{ role: 'user', content: [{ type: 'text', text: 'look' }, IMG, PDF] }, { role: 'assistant', content: 'seen' }, { role: 'user', content: 'and?' }];
calls.length = 0;
await lines(await post({ provider: 'anthropic', model: 'claude-opus-5-5', messages: withAtt }));
assert.deepEqual(calls[0].body.messages[0].content, [
  { type: 'text', text: 'look' },
  { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
  { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERg==' }, title: 'spec.pdf' }]);
assert.equal(calls[0].body.messages[2].content, 'and?');
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', messages: withAtt }));
assert.deepEqual(calls[0].body.contents[0].parts, [{ text: 'look' }, { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } }, { inlineData: { mimeType: 'application/pdf', data: 'JVBERg==' } }]);
calls.length = 0;
await lines(await post({ provider: 'openai', model: 'gpt-6-luna', messages: withAtt }));
assert.deepEqual(calls[0].body.input[0].content, [{ type: 'input_text', text: 'look' },
  { type: 'input_image', image_url: 'data:image/jpeg;base64,AAAA' },
  { type: 'input_file', filename: 'spec.pdf', file_data: 'data:application/pdf;base64,JVBERg==' }]);
assert.equal(calls[0].body.input[1].content, 'seen');
ok('images and PDFs reach Claude, Gemini and ChatGPT in each one\'s format');
calls.length = 0;
await lines(await post({ provider: 'qwen', model: 'qwen-vl-max', messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }, IMG] }] }));
assert.equal(calls[0].body.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,AAAA');
let refused = await post({ provider: 'qwen', model: 'qwen-vl-max', messages: [{ role: 'user', content: [PDF] }] });
assert.equal(refused.status, 400); assert.match((await refused.json()).message, /qwen does not take PDFs/);
refused = await post({ provider: 'deepseek', model: 'deepseek-v4-pro', messages: [{ role: 'user', content: [IMG] }] });
assert.equal(refused.status, 400); assert.match((await refused.json()).message, /deepseek does not take images/);
refused = await post({ provider: 'deepseek', model: 'deepseek-flash', messages: [{ role: 'user', content: [PDF] }] });
assert.equal(refused.status, 400); assert.match((await refused.json()).message, /deepseek does not take PDFs/);
calls.length = 0;
await lines(await post({ provider: 'deepseek', model: 'deepseek-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }, IMG] }] }));
assert.equal(calls[0].body.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,AAAA');
refused = await post({ provider: 'openai', model: 'gpt-6-luna', messages: [{ role: 'user', content: [{ type: 'image', mime: 'image/heic', data: 'AAAA' }] }] });
assert.equal(refused.status, 400);
refused = await post({ provider: 'openai', model: 'gpt-6-luna', messages: [{ role: 'user', content: [{ type: 'image', mime: 'image/png', data: 'not base64!' }] }] });
assert.equal(refused.status, 400);
refused = await post({ provider: 'openai', model: 'gpt-6-luna', messages: [{ role: 'user', content: [{ type: 'image', mime: 'image/png', data: 'A'.repeat(14_000_004) }] }] });
assert.equal(refused.status, 400); assert.match((await refused.json()).message, /too large/);
ok('Qwen and deepseek-flash take images, not PDFs; other DeepSeek models text only; bad or oversized attachments refused');
calls.length = 0;
await lines(await post({ provider: 'anthropic', model: 'claude-opus-5-5', messages: [{ role: 'user', content: [IMG] }, { role: 'user', content: 'and this' }] }));
assert.deepEqual(calls[0].body.messages[0].content.map((x) => x.type), ['image', 'text']);
ok('merged user turns keep their attachments, with no blank text blocks for Claude');

// YouTube videos (v0.11.0): Gemini gets the link as fileData, video first, and watches it
const YT = 'https://www.youtube.com/watch?v=9hE5-98ZeCg';
const VID = { type: 'video', url: YT };
FAILS['g-video'] = { sse: [{ candidates: [{ content: { parts: [{ text: 'It shows' }] } }], usageMetadata: { promptTokenCount: 57500, candidatesTokenCount: 40, promptTokensDetails: [{ modality: 'TEXT', tokenCount: 500 }, { modality: 'VIDEO', tokenCount: 42000 }, { modality: 'AUDIO', tokenCount: 15000 }] } }] };
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'g-video', messages: [{ role: 'user', content: [{ type: 'text', text: 'walk me through this' }, VID] }] }));
assert.deepEqual(out, [{ t: 'It shows' }, { done: true, usage: { in: 57500, out: 40, video: 57000 } }]);
assert.deepEqual(calls[0].body.contents[0].parts, [{ fileData: { fileUri: YT } }, { text: 'walk me through this' }]);
assert.equal(calls[0].body.generationConfig.mediaResolution, undefined, 'standard leaves Gemini at its default');
ok('Gemini gets a YouTube link as a video part before the text; video tokens reported');
delete FAILS['g-video'];
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', video_detail: 'light', messages: [{ role: 'user', content: [VID, { type: 'text', text: 'sum up' }] }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'more' }] }));
assert.equal(calls[0].body.generationConfig.mediaResolution, 'MEDIA_RESOLUTION_LOW');
assert.deepEqual(calls[0].body.contents[0].parts[0], { fileData: { fileUri: YT }, videoMetadata: { fps: 0.2 } });
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', video_detail: 'high', messages: [{ role: 'user', content: [VID] }] }));
assert.equal(calls[0].body.generationConfig.mediaResolution, 'MEDIA_RESOLUTION_HIGH');
assert.equal(calls[0].body.contents[0].parts[0].videoMetadata, undefined);
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', video_detail: 'high', messages: msgs }));
assert.equal(calls[0].body.generationConfig.mediaResolution, undefined, 'no video, no media setting');
ok('Light asks for low resolution at one frame every 5 s; High for high resolution; only when a video is in the call');
// Helium auto video (v0.26.0): a Standard YouTube turn on Helium goes to the Interactions API.
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'gemini-helium', system: 'S', thinking: 'low', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }, { role: 'user', content: [{ type: 'text', text: 'sum up' }, VID] }] }));
assert.match(calls[0].url, /\/v1beta\/interactions$/);
assert.deepEqual([calls[0].body.stream, calls[0].body.store, calls[0].body.system_instruction, calls[0].body.generation_config.thinking_level, calls[0].body.generation_config.thinking_summaries], [true, false, 'S', 'low', 'auto']);
assert.deepEqual(calls[0].body.input.map((x) => x.type), ['user_input', 'model_output', 'user_input']);
assert.deepEqual(calls[0].body.input[2].content, [{ type: 'video', uri: YT, processing: 'auto' }, { type: 'text', text: 'sum up' }]);
assert.deepEqual(out, [{ think: 'Reading the transcript' }, { t: 'Three points' }, { done: true, usage: { in: 6400, out: 950, video: 5000, looks: 2 } }]);
ok('Helium with a YouTube link at Auto (or no detail) uses the Interactions API, video set to auto, store off; look count in usage, tool-use tokens counted as input');
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-helium', video_detail: 'light', messages: [{ role: 'user', content: [VID] }] }));
assert.match(calls[0].url, /streamGenerateContent/);
// Standard on Helium watches every frame (v0.27.1); auto on another model watches like standard.
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-helium', video_detail: 'standard', messages: [{ role: 'user', content: [VID] }] }));
assert.match(calls[0].url, /streamGenerateContent/); assert.equal(calls[0].body.generationConfig.mediaResolution, undefined);
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-helium', video_detail: 'auto', messages: [{ role: 'user', content: [VID] }] }));
assert.match(calls[0].url, /\/v1beta\/interactions$/);
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', video_detail: 'auto', messages: [{ role: 'user', content: [VID] }] }));
assert.match(calls[0].url, /streamGenerateContent/); assert.equal(calls[0].body.generationConfig.mediaResolution, undefined); assert.equal(calls[0].body.contents[0].parts[0].videoMetadata, undefined);
ok('Standard on Helium watches every frame through generateContent; Auto on another model watches like Standard');
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-helium', messages: [{ role: 'user', content: 'no video' }] }));
assert.match(calls[0].url, /streamGenerateContent/);
calls.length = 0;
await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', messages: [{ role: 'user', content: [VID] }] }));
assert.match(calls[0].url, /streamGenerateContent/);
let iaBad = await post({ provider: 'gemini', model: 'gemini-helium', messages: [{ role: 'user', content: [VID, { type: 'text', text: 'ia-fail' }] }] });
assert.equal((await iaBad.json()).error, 'video_unavailable');
ok('Light, High, no video, or another model keep generateContent; an Interactions refusal of a video reads as video_unavailable');
// Part of a video (v0.31.0): start and end go to the Interactions API as static clip offsets.
const iaVid = async (body) => { calls.length = 0; await lines(await post({ provider: 'gemini', model: 'gemini-helium', ...body })); return calls[0]; };
let pc = await iaVid({ video_detail: 'auto', messages: [{ role: 'user', content: [{ ...VID, start: 750, end: 1200 }, { type: 'text', text: 'sum up' }] }] });
assert.match(pc.url, /\/v1beta\/interactions$/); assert.equal(pc.body.store, false);
assert.deepEqual(pc.body.input[0].content[0], { type: 'video', uri: YT, processing: { type: 'static', start_offset: '750s', end_offset: '1200s' } });
pc = await iaVid({ video_detail: 'light', messages: [{ role: 'user', content: [{ ...VID, start: 750 }] }] });
assert.deepEqual(pc.body.input[0].content[0], { type: 'video', uri: YT, resolution: 'low', processing: { type: 'static', start_offset: '750s', fps: 0.2 } });
pc = await iaVid({ model: 'gemini-4-hydrogen', video_detail: 'high', messages: [{ role: 'user', content: [{ ...VID, start: 0, end: 90 }] }] });
assert.match(pc.url, /\/v1beta\/interactions$/);
assert.deepEqual(pc.body.input[0].content[0], { type: 'video', uri: YT, resolution: 'high', processing: { type: 'static', end_offset: '90s' } });
pc = await iaVid({ messages: [{ role: 'user', content: [{ ...VID, start: 5, end: 9 }, VID] }] });
assert.deepEqual(pc.body.input[0].content.map((x) => x.processing), [{ type: 'static', start_offset: '5s', end_offset: '9s' }, 'auto']);
pc = await iaVid({ model: 'gemini-4-hydrogen', video_detail: 'auto', messages: [{ role: 'user', content: [{ ...VID, start: 5 }, VID] }] });
assert.deepEqual(pc.body.input[0].content.map((x) => x.processing), [{ type: 'static', start_offset: '5s' }, { type: 'static' }], 'only Helium skims');
ok('part of a video: any Gemini chat model goes to the Interactions API with static clip offsets; a whole video beside it still skims on Helium');
for (const [body, why] of [
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ ...VID, start: 90, end: 90 }] }] }, /end must be after its start/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ ...VID, end: 0 }] }] }, /end must be after its start/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ ...VID, start: '90s' }] }] }, /whole seconds/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ ...VID, start: -1 }] }] }, /whole seconds/],
  [{ provider: 'gemini', model: 'gemini-nano-banana-3', messages: [{ role: 'user', content: [{ ...VID, start: 5 }] }] }, /cannot watch part of a video/],
  [{ provider: 'anthropic', model: 'claude-opus-5-5', messages: [{ role: 'user', content: [VID] }] }, /only Gemini watches videos/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ type: 'video', url: 'https://evil.example/watch?v=9hE5-98ZeCg' }] }] }, /YouTube watch links/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: [{ type: 'video', url: 'https://youtu.be/9hE5-98ZeCg' }] }] }, /YouTube watch links/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'user', content: Array(11).fill(VID) }] }, /at most 10 videos/],
  [{ provider: 'gemini', model: 'g', video_detail: 'ultra', messages: [{ role: 'user', content: [VID] }] }, /bad video detail/],
  [{ provider: 'gemini', model: 'g', messages: [{ role: 'assistant', content: [VID] }, { role: 'user', content: 'x' }] }, /only in user turns/],
]) { const r = await post(body); assert.equal(r.status, 400, String(why)); assert.match((await r.json()).message, why); }
ok('videos refused for other AIs, for links that are not YouTube watch links, over 10 a call, in AI turns, and with an unknown detail');
FAILS['g-private'] = { status: 400, body: '{"error":{"code":400,"message":"Request contains an invalid argument.","status":"INVALID_ARGUMENT"}}', want: 'video_unavailable' };
FAILS['g-ytdenied'] = { status: 403, body: '{"error":{"code":403,"message":"The caller does not have permission","status":"PERMISSION_DENIED"}}', want: 'video_unavailable' };
for (const m of ['g-private', 'g-ytdenied', 'g-400key', 'g-freeday']) {
  const r = await post({ provider: 'gemini', model: m, messages: [{ role: 'user', content: [VID, { type: 'text', text: 'x' }] }] });
  assert.equal((await r.json()).error, FAILS[m].want, m);
}
assert.equal((await (await post({ provider: 'gemini', model: 'g-private', messages: msgs })).json()).error, 'provider_error');
ok('a video Gemini cannot watch is video_unavailable; a bad key or free-tier quota with a video keeps its own kind');
delete FAILS['g-private']; delete FAILS['g-ytdenied'];

const bad = await post({ provider: 'anthropic', model: 'bad', messages: msgs });
assert.equal(bad.status, 502); assert.match((await bad.json()).message, /404: model: bad/); ok('provider error message passed on');

// every failure gets a kind and a message naming the provider and status
for (const [model, f] of Object.entries(FAILS)) {
  const p = { a: 'anthropic', g: 'gemini', o: 'openai', d: 'deepseek', q: 'qwen', e: 'amazon', x: 'openai', s: 'grok' }[model[0]];
  const r = await post({ provider: p, model, messages: msgs });
  assert.equal(r.status, 502, model);
  const j = await r.json();
  assert.equal(j.error, f.want, model + ' kind');
  assert.match(j.message, new RegExp('^' + p + ' answered ' + f.status), model + ' message');
}
ok('provider failures sorted: key rejected, no credit, rate limit, model not found, down, blocked');
FAILS['g-safety'] = { sse: [{ candidates: [{ finishReason: 'SAFETY' }] }] };
out = await lines(await post({ provider: 'gemini', model: 'g-safety', messages: msgs }));
assert.deepEqual(out, [{ done: true, usage: {}, stop: 'blocked' }]); ok('Gemini safety stop reported as blocked');
FAILS['o-len'] = { sse: [{ choices: [{ delta: { content: 'abc' } }] }, { choices: [{ delta: {}, finish_reason: 'length' }] }] };
out = await lines(await post({ provider: 'deepseek', model: 'o-len', messages: msgs }));
assert.equal(out.at(-1).stop, 'length');
FAILS['o-len2'] = { sse: [{ type: 'response.output_text.delta', delta: 'abc' }, { type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' }, usage: { input_tokens: 1, output_tokens: 9 } } }] };
out = await lines(await post({ provider: 'openai', model: 'o-len2', messages: msgs }));
assert.deepEqual(out.at(-1), { done: true, usage: { in: 1, out: 9 }, stop: 'length' });
FAILS['o-fail'] = { sse: [{ type: 'response.output_text.delta', delta: 'ab' }, { type: 'response.failed', response: { error: { message: 'Server overloaded' } } }] };
out = await lines(await post({ provider: 'openai', model: 'o-fail', messages: msgs }));
assert.deepEqual(out, [{ t: 'ab' }, { error: 'provider_error', message: 'Server overloaded' }]);
ok('cut at the length limit reported; a Responses failure mid-reply is passed on');
FAILS['a-midstream'] = { sse: [{ type: 'content_block_delta', delta: { type: 'text_delta', text: 'par' } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }] };
out = await lines(await post({ provider: 'anthropic', model: 'a-midstream', messages: msgs }));
assert.deepEqual(out, [{ t: 'par' }, { error: 'provider_error', message: 'Overloaded' }]); ok('error mid-reply passed on after the partial text');
ur = usageRows().at(-1);
assert.deepEqual(ur.body, { p_provider: 'anthropic', p_model: 'a-midstream', p_in: 1, p_out: 1, p_estimated: true });
ok('a reply that failed part way is recorded as an estimate');
calls.length = 0;
await post({ provider: 'openai', model: 'o-quota', messages: msgs });
assert.equal(usageRows().length, 0); ok('a call refused before any reply records nothing');
const mlist = await post({ action: 'models', provider: 'qwen' });
assert.equal(mlist.status, 200);

// model lists
let ml = await (await post({ action: 'models', provider: 'openai' })).json();
assert.deepEqual(ml.models.map((m) => m.id), ['gpt-6.2-sol']); ok('OpenAI list keeps chat models only');
ml = await (await post({ action: 'models', provider: 'gemini' })).json();
assert.deepEqual(ml.models.map((m) => m.id), ['gemini-omni-1.2-flash', 'gemini-4-argon', 'gemini-4-argon-image']); ok('Gemini list keeps generateContent models, image models included');
ml = await (await post({ action: 'models', provider: 'amazon' })).json();
assert.deepEqual(ml.models, [{ id: 'global.amazon.ergo-1.0', name: 'GLOBAL Amazon Ergo 1.0' }]);
assert.equal(calls.at(-1).url, 'https://bedrock.us-east-1.amazonaws.com/inference-profiles?typeEquals=SYSTEM_DEFINED&maxResults=1000');
assert.equal(calls.at(-1).init.headers.authorization, 'Bearer ABSKkb'); ok('Ergo list: Bedrock inference profiles in us-east-1, Ergo only');
assert.equal((await post({ action: 'models', provider: 'gemini' }, ERIC)).status, 403); ok('model list also needs an aichat sign-in');

// no key ever in a reply
for (const p of ['anthropic', 'openai', 'gemini']) { const t = await (await post({ provider: p, model: 'm', messages: msgs })).text(); assert.ok(!/k-[aog]/.test(t)); }
ok('keys never echoed');
// Gemini Omni video (v0.23.0)
const OMNI_VID = { secs: 8, res: '720p', aspect: '16:9' };
const omniCall = (extra) => post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'a cat' }, { type: 'image', mime: 'image/png', data: 'iVBORw0K' }] }], vid: OMNI_VID, ...extra });
calls.length = 0;
out = await lines(await omniCall({ prev: 'v1_0' }));
const start = calls.find((c) => c.url.endsWith('/v1beta/interactions'));
assert.deepEqual(start.body, { model: 'gemini-omni-1.2-flash', input: [{ type: 'text', text: 'a cat' }, { type: 'image', data: 'iVBORw0K', mime_type: 'image/png' }], background: true, store: true, response_format: { type: 'video', duration: '8s', resolution: '720p', aspect_ratio: '16:9' }, previous_interaction_id: 'v1_0' });
assert.equal(start.init.headers['x-goog-api-key'], 'k-g');
assert.deepEqual(out[0], { job: out[0].job, started: true });
assert.ok(out.some((x) => x.wait != null));
assert.deepEqual(out.filter((x) => x.think || x.vid || x.other), [{ think: 'Plan the shot' }, { vid: { mime: 'video/mp4', data: 'AAAAIGZ0eXA=' } }, { other: 'hologram' }]);
assert.deepEqual(out.at(-1), { done: true, usage: { in: 12, out: 46636, img: 46336 }, iid: out[0].job });
ok('Omni: background job started with the options, polled, video and thinking passed on, other parts named');
assert.deepEqual(usageRows().map((r) => r.body), [
  { p_provider: 'gemini', p_model: 'gemini-omni-1.2-flash', p_in: 12, p_out: 46336, p_estimated: false },
  { p_provider: 'gemini', p_model: 'gemini-omni-1.2-flash:text', p_in: 0, p_out: 300, p_estimated: false }]);
ok('Omni: video tokens recorded under the model, thinking under :text');
for (const [vid, why] of [[undefined, 'no options'], [{ ...OMNI_VID, secs: 16 }, 'too long'], [{ ...OMNI_VID, secs: 2 }, 'too short'], [{ ...OMNI_VID, res: '480p' }, 'resolution'], [{ ...OMNI_VID, aspect: '1:1' }, 'shape']]) {
  const r = await post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', messages: msgs, vid });
  assert.equal(r.status, 400, why);
}
assert.equal((await post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }, { type: 'pdf', name: 'a.pdf', data: 'QUJD' }] }], vid: OMNI_VID })).status, 400);
ok('Omni: no options (group chat), bad length, resolution, shape or a PDF is 400');
let r = await omniCall({ messages: [{ role: 'user', content: 'refuse' }] });
assert.equal(r.status, 502); assert.equal((await r.json()).error, 'blocked');
out = await lines(await omniCall({ messages: [{ role: 'user', content: 'fail' }] }));
assert.deepEqual(out.at(-1), { error: 'blocked', message: 'Generated video was blocked by safety filters.' });
ok('Omni: a refused prompt and a failed job come back as blocked');
globalThis.acOmniTiming.hand = 0;
calls.length = 0;
out = await lines(await omniCall({ messages: [{ role: 'user', content: 'slow' }] }));
const slowId = out[0].job;
assert.deepEqual(out.at(-1), { job: slowId, hand: true });
assert.equal(usageRows().length, 0);
ok('Omni: near the time limit the job is handed to the page, with nothing recorded yet');
globalThis.acOmniTiming.hand = 60000;
OMNI_JOBS[slowId] = ['completed'];
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', job: slowId, vid: OMNI_VID }));
assert.equal(calls.filter((c) => c.url.endsWith('/v1beta/interactions')).length, 0);
assert.ok(out.some((x) => x.vid)); assert.equal(out.at(-1).iid, slowId);
ok('Omni: a call with job keeps waiting on that job without starting another');
calls.length = 0;
r = await post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', job: 'v1_9', vid: OMNI_VID, cancel: true });
assert.deepEqual(await r.json(), { cancelled: true });
assert.ok(calls.some((c) => c.url.endsWith('/interactions/v1_9/cancel') && c.init.method === 'POST'));
out = await lines(await post({ provider: 'gemini', model: 'gemini-omni-1.2-flash', job: 'v1_gone', vid: OMNI_VID }));
assert.equal(out.at(-1).error, 'provider_error');
ok('Omni: cancel stops the job at Google; a lost job is not a missing model');
ml = await (await post({ action: 'models', provider: 'gemini' })).json();
assert.ok(ml.models.some((m) => m.id === 'gemini-omni-1.2-flash')); ok('Omni stays in the Gemini model list');
// v0.29.3: a long Group chat paste is passed on whole, whoever answers
const LONG = 'LONG-START ' + 'lorem ipsum '.repeat(8000) + 'LONG-END'; // about 96,000 characters
for (const [provider, model] of [['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-6-luna'], ['gemini', 'gemini-4-hydrogen'], ['deepseek', 'deepseek-flash'], ['qwen', 'qwen3.8-flash'], ['amazon', 'global.amazon.ergo-1.0'], ['grok', 'spacexai/grok-4.7']]) {
  calls.length = 0;
  await (await post({ provider, model, messages: [{ role: 'user', content: LONG }] })).text();
  assert.ok(calls.some((c) => c.init?.method === 'POST' && typeof c.init.body !== 'undefined' && String(c.init.body).includes(LONG)), provider);
}
ok('a 96,000-character message reaches every provider whole');
// Web search (v0.32.0): only when the page asks, Claude and ChatGPT only, 3 searches a call
const A_SEARCH = (count, blocks) => ({ sse: [{ type: 'message_start', message: { usage: { input_tokens: 200 } } }, ...blocks,
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 5200, output_tokens: 90, ...(count == null ? {} : { server_tool_use: { web_search_requests: count } }) } }] });
const aQuery = (q) => [{ type: 'content_block_start', content_block: { type: 'server_tool_use', name: 'web_search', input: {} } }, { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: '{"que' } }, { type: 'content_block_delta', delta: { type: 'input_json_delta', partial_json: `ry": "${q}"}` } }, { type: 'content_block_stop' }];
const aFound = [{ type: 'content_block_start', content_block: { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://a.example/1', title: 'One' }] } }, { type: 'content_block_stop' }];
const aErr = (code) => [{ type: 'content_block_start', content_block: { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: code } } }, { type: 'content_block_stop' }];
const aText = (t, ...cites) => [{ type: 'content_block_start', content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: t } }, ...cites.map((c) => ({ type: 'content_block_delta', delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', ...c } } })), { type: 'content_block_stop' }];
const ONE = { url: 'https://a.example/1', title: 'One' };
FAILS['a-search'] = A_SEARCH(2, [...aText('Let me check.'), ...aQuery('thf bp'), ...aFound, ...aQuery('2-methf bp'), ...aFound, ...aText('THF boils at ', ONE), ...aText('66 C.', ONE, { url: 'javascript:alert(1)', title: 'bad' })]);
calls.length = 0;
out = await lines(await post({ provider: 'anthropic', model: 'a-search', search: true, messages: msgs }));
assert.deepEqual(calls[0].body.tools, [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }]);
assert.deepEqual(out, [{ t: 'Let me check.' }, { query: 'thf bp' }, { query: '2-methf bp' }, { t: '\n\n' }, { t: 'THF boils at ' }, { src: ONE }, { t: '66 C.' }, { done: true, usage: { in: 5200, out: 90, search: 2, pages: 5000 } }]);
assert.deepEqual(usageRows().map((c) => [c.body.p_provider, c.body.p_model, c.body.p_in, c.body.p_out, c.body.p_estimated]), [['anthropic', 'a-search', 5200, 90, false], ['anthropic', 'a-search:search', 2, 0, false]]);
assert.ok(!/thf|example/i.test(JSON.stringify(usageRows().map((c) => c.body))), 'no query or page in the usage rows');
ok('Claude searches the web when asked: 3 at most, sources once each, the fee row and the page tokens counted');

FAILS['a-search-bad'] = A_SEARCH(null, [...aQuery('x'), ...aErr('unavailable'), ...aQuery('y'), ...aFound, ...aQuery('z'), ...aErr('max_uses_exceeded'), ...aText('Done.')]);
calls.length = 0;
out = await lines(await post({ provider: 'anthropic', model: 'a-search-bad', search: true, messages: msgs }));
assert.deepEqual(out.filter((x) => x.other).map((x) => x.other), ['a web search that failed (unavailable)', 'a web search past the limit of 3, not run']);
assert.equal(out.at(-1).usage.search, 1);
ok('a search that failed or was over the limit is named and carries no fee');

FAILS['a-search-cut'] = { sse: [{ type: 'message_start', message: { usage: { input_tokens: 200 } } }, ...aQuery('x'), ...aFound, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }] };
calls.length = 0;
out = await lines(await post({ provider: 'anthropic', model: 'a-search-cut', search: true, messages: msgs }));
assert.ok(out.at(-1).error);
assert.deepEqual(usageRows().at(-1).body, { p_provider: 'anthropic', p_model: 'a-search-cut:search', p_in: 1, p_out: 0, p_estimated: true });
ok('a reply that breaks off after a search still counts the search');

const oCall = (action, status = 'completed') => [{ type: 'response.output_item.added', item: { type: 'web_search_call', status: 'in_progress' } }, { type: 'response.output_item.done', item: { type: 'web_search_call', status, action } }];
const oCite = (url, title) => ({ type: 'response.output_text.annotation.added', annotation: { type: 'url_citation', url, title, start_index: 0, end_index: 4 } });
FAILS['o-search'] = { sse: [...oCall({ type: 'search', query: 'thf bp', queries: ['thf bp', 'thf boiling point'] }), ...oCall({ type: 'open_page', url: 'https://b.example' }), ...oCall({ type: 'search', query: 'gone' }, 'failed'),
  { type: 'response.output_text.delta', delta: 'THF: 66 C.' }, oCite('https://b.example/x', 'Bee'), oCite('https://b.example/x', 'Bee'), { type: 'response.completed', response: { usage: { input_tokens: 9001, output_tokens: 40 } } }] };
calls.length = 0;
out = await lines(await post({ provider: 'openai', model: 'o-search', search: true, messages: msgs }));
assert.deepEqual([calls[0].body.tools, calls[0].body.max_tool_calls, calls[0].body.store], [[{ type: 'web_search' }], 3, false]);
assert.deepEqual(out, [{ query: 'thf bp' }, { query: 'thf boiling point' }, { other: 'a web search that failed' }, { t: 'THF: 66 C.' }, { src: { url: 'https://b.example/x', title: 'Bee' } }, { done: true, usage: { in: 9001, out: 40, search: 1, pages: 9000 } }]);
assert.deepEqual(usageRows().map((c) => [c.body.p_model, c.body.p_in]), [['o-search', 9001], ['o-search:search', 1]]);
ok('ChatGPT searches the web when asked: only a search has a fee, opening a page has none');

// Without search: no tool is offered, whatever the provider
for (const [provider, model] of [['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-6-luna'], ['gemini', 'gemini-helium'], ['deepseek', 'deepseek-flash'], ['qwen', 'qwen3.8-flash'], ['grok', 'spacexai/grok-4.7']]) for (const more of [{}, { search: false }]) {
  calls.length = 0;
  await (await post({ provider, model, messages: msgs, ...more })).text();
  const sent = calls.find((c) => !c.url.includes('/rpc/')).body;
  assert.ok(!('tools' in sent) && !('max_tool_calls' in sent), provider);
}
for (const provider of ['gemini', 'deepseek', 'qwen', 'amazon', 'grok']) assert.match((await (await post({ provider, model: provider === 'grok' ? 'spacexai/grok-4.7' : 'm', search: true, messages: msgs })).json()).message, /Claude, ChatGPT and Gemini Helium only/);
assert.equal((await post({ provider: 'openai', model: 'm', search: 'yes', messages: msgs })).status, 400);
ok('nothing searches the web without search: true, and the other AIs are refused it');

// Gemini Helium (v0.38.2): Google Search on the Interactions API, one billed search per query that is not empty
const gStep = (type, more = {}) => ({ event_type: 'step.start', index: 0, step: { type, ...more } });
const gDelta = (delta) => ({ event_type: 'step.delta', index: 0, delta });
const gEnd = (usage) => ({ event_type: 'interaction.completed', interaction: { status: 'completed', usage } });
const gCite = (url, title) => ({ type: 'url_citation', url, title, start_index: 0, end_index: 3 });
FAILS['gemini-helium-s1'] = { sse: [gStep('thought'), gDelta({ type: 'thought_summary', content: { type: 'text', text: 'Look it up' } }), gStep('model_output'), gDelta({ type: 'text', text: 'Checking.' }),
  gStep('google_search_call', { id: 'x1' }), gDelta({ type: 'google_search_call', arguments: { queries: ['thf bp', '', 'thf peroxide'] } }), gStep('google_search_result', { call_id: 'x1' }), gDelta({ type: 'google_search_result', is_error: false, result: [{ search_suggestions: '<div>chips</div>' }] }),
  gStep('model_output'), gDelta({ type: 'text', text: 'THF: 66 C.' }), gDelta({ type: 'text_annotation_delta', annotations: [gCite('https://g.example/1', 'Gee'), gCite('https://g.example/1', 'Gee'), gCite('javascript:x', 'bad')] }),
  gEnd({ total_input_tokens: 300, total_output_tokens: 20, total_thought_tokens: 80, total_tool_use_tokens: 1500 })] };
calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'gemini-helium-s1', search: true, system: 'sys', thinking: 'high', messages: msgs }));
assert.ok(calls[0].url.endsWith('/v1beta/interactions'));
assert.deepEqual([calls[0].body.tools, calls[0].body.store, calls[0].body.stream, calls[0].body.system_instruction, calls[0].body.generation_config.thinking_level], [[{ type: 'google_search' }], false, true, 'sys', 'high']);
assert.deepEqual(out, [{ think: 'Look it up' }, { t: 'Checking.' }, { query: 'thf bp' }, { query: 'thf peroxide' }, { t: '\n\n' }, { t: 'THF: 66 C.' }, { src: { url: 'https://g.example/1', title: 'Gee' } }, { done: true, usage: { in: 1800, out: 100, search: 2, pages: 1500 } }]);
assert.deepEqual(usageRows().map((c) => [c.body.p_provider, c.body.p_model, c.body.p_in, c.body.p_out]), [['gemini', 'gemini-helium-s1', 1800, 100], ['gemini', 'gemini-helium-s1:search', 2, 0]]);
assert.equal(calls.filter((c) => c.url.includes('/interactions')).length, 1, 'one call, no retry');
// queries on the step itself, sources on the text, Google's own higher count, a failed search
FAILS['gemini-helium-s2'] = { sse: [gStep('google_search_call', { arguments: { queries: ['a'] } }), gStep('google_search_result', { is_error: true }), gDelta({ type: 'text', text: 'Hm.', annotations: [gCite('https://g.example/2', '')] }),
  gEnd({ total_input_tokens: 10, total_output_tokens: 5, grounding_tool_count: [{ type: 'google_search', count: 3 }, { type: 'google_maps', count: 9 }] })] };
out = await lines(await post({ provider: 'gemini', model: 'gemini-helium-s2', search: true, messages: msgs }));
assert.deepEqual(out, [{ query: 'a' }, { other: 'a web search that failed' }, { t: 'Hm.' }, { src: { url: 'https://g.example/2', title: 'https://g.example/2' } }, { done: true, usage: { in: 10, out: 5, search: 3 } }]);
FAILS['gemini-helium-s3'] = { status: 400, body: '{"error":{"code":400,"message":"Tool google_search is not supported for this model.","status":"INVALID_ARGUMENT"}}' };
calls.length = 0;
assert.equal((await (await post({ provider: 'gemini', model: 'gemini-helium-s3', search: true, messages: msgs })).json()).error, 'no_search');
assert.equal(calls.filter((c) => c.url.includes('/interactions')).length, 1);
assert.match((await (await post({ provider: 'gemini', model: 'gemini-4-hydrogen', search: true, messages: msgs })).json()).message, /Gemini Helium only/);
ok('Gemini Helium searches when asked: queries, sources, fee row and pages; a refusal says so and is not tried again');

FAILS['a-nosearch'] = { status: 400, body: '{"type":"error","error":{"type":"invalid_request_error","message":"Web search is not enabled for this organization."}}' };
FAILS['o-nosearch'] = { status: 400, body: '{"error":{"message":"Hosted tool \'web_search\' is not supported with gpt-x.","type":"invalid_request_error","param":"tools"}}' };
assert.equal((await (await post({ provider: 'anthropic', model: 'a-nosearch', search: true, messages: msgs })).json()).error, 'no_search');
assert.equal((await (await post({ provider: 'openai', model: 'o-nosearch', search: true, messages: msgs })).json()).error, 'no_search');
ok('a refused web search says so');
// A ChatGPT reply longer than one call (v0.53.0, Gary 30/12/26): one reply at OpenAI, over several calls.
{
  const num = (a) => a.map((x, i) => ({ ...x, sequence_number: i }));
  const T = (delta) => ({ type: 'response.output_text.delta', delta }), H = (delta) => ({ type: 'response.reasoning_summary_text.delta', delta });
  const made = (id) => ({ type: 'response.created', response: { id: 'resp_' + id, status: 'queued' } });
  const use = { input_tokens: 156, output_tokens: 9000, output_tokens_details: { reasoning_tokens: 1200 } };
  const end = { type: 'response.completed', response: { status: 'completed', usage: use } };
  const ask = (model, more = {}) => post({ provider: 'openai', model, system: 'S', max_tokens: 12000, messages: msgs, carry: true, ...more });
  const go = (model, carry, more = {}) => post({ provider: 'openai', model, carry, ...more });
  const said = (ls, k = 't') => ls.map((l) => l[k] ?? '').join('');
  const rows = () => usageRows().map((c) => [c.body.p_model, c.body.p_in, c.body.p_out, c.body.p_estimated]);
  const cancels = () => calls.filter((c) => c.url.endsWith('/cancel')).map((c) => [c.init.method, c.url]);
  const settled = () => new Promise((r) => setTimeout(r, 30));

  // three calls: the text joins up, the last place is asked for, and the usage is one exact row
  BG['bg-long'] = { ev: num([made('bg-long'), H('Think'), T('One '), { type: 'keepalive' }, T('two '), T('three '), T('four.'), end]), first: 3, next: 2 };
  calls.length = 0;
  const a1 = await lines(await ask('bg-long'));
  assert.equal(calls[0].body.background, true); assert.equal(calls[0].body.store, false); assert.equal(calls[0].body.stream, true);
  assert.deepEqual(a1[0], { started: 'resp_bg-long' });
  assert.deepEqual(a1.at(-1), { carry: { id: 'resp_bg-long', after: 2, t: 4, th: 5, s: 0, in: 3, gap: false, att: false } });
  assert.deepEqual(rows(), []); assert.deepEqual(cancels(), []);
  const a2 = await lines(await go('bg-long', a1.at(-1).carry));
  assert.equal(calls.at(-1).url, 'https://api.openai.com/v1/responses/resp_bg-long?stream=true&starting_after=2');
  assert.equal(calls.at(-1).init.headers.authorization, 'Bearer k-o');
  assert.equal(a2.at(-1).carry.after, 4, 'a keepalive is not a place to go on from'); assert.equal(a2.at(-1).carry.t, 8);
  BG['bg-long'].next = undefined;
  const a3 = await lines(await go('bg-long', a2.at(-1).carry));
  assert.equal(said([...a1, ...a2, ...a3]), 'One two three four.'); assert.equal(said([...a1, ...a2, ...a3], 'think'), 'Think');
  assert.deepEqual(a3.at(-1), { done: true, usage: { in: 156, out: 9000 } });
  assert.ok(!a3.some((l) => l.other), 'its reasoning was shown in the first call');
  assert.deepEqual(rows(), [['bg-long', 156, 9000, false]]); assert.deepEqual(cancels(), []);
  assert.equal(calls.filter((c) => c.init.method === 'POST' && c.url.endsWith('/v1/responses')).length, 1, 'asked for once');
  ok('a ChatGPT reply longer than one call is handed over, goes on where it was, and counts once');

  // overlap (v0.56.0): { next } comes early and the call streams on; only the newest call records the usage
  globalThis.acCarryTiming = { poll: 5, hand: 60, next: 20, lap: 90 };
  const R = (t) => ({ type: 'response.reasoning_summary_text.delta', delta: t }), P = { type: 'response.reasoning_summary_part.added' };
  BG['bg-lap'] = { ev: num([made('bg-lap'), R('Think'), P, R('More'), T('One '), T('two '), T('three.'), end]), first: 5 };
  calls.length = 0;
  const v1 = await lines(await ask('bg-lap', { overlap: true }));
  const none = { id: 'resp_bg-lap', after: 0, t: 0, th: 0, s: 0, in: 3, gap: false, att: false }, place = { ...none, after: 4, t: 4, th: 9 };
  assert.deepEqual(v1, [{ started: 'resp_bg-lap', from: none }, { think: 'Think', at: 0 }, { think: 'More', at: 5, g: 1 }, { t: 'One ', at: 0 }, { next: place }]);
  assert.deepEqual(rows(), []); assert.deepEqual(cancels(), []);
  const v2 = await lines(await go('bg-lap', place, { overlap: true }));
  assert.deepEqual(v2, [{ t: 'two ', at: 4 }, { t: 'three.', at: 8 }, { done: true, usage: { in: 156, out: 9000 } }]);
  assert.deepEqual(rows(), [['bg-lap', 156, 9000, false]]);
  // the older call sees the end first: it says so and records nothing
  Object.assign(BG['bg-lap'], { late: 45 }); calls.length = 0;
  const v3 = await lines(await ask('bg-lap', { overlap: true }));
  assert.deepEqual(v3.slice(4), [{ next: place }, { t: 'two ', at: 4 }, { t: 'three.', at: 8 }, { over: true, usage: { in: 156, out: 9000 } }]);
  assert.deepEqual(rows(), []);
  // the page goes: the older call leaves the reply alone, the newest cancels it; one that had already ended is counted from its state
  BG['bg-lap'] = { ...BG['bg-lap'], late: 0, next: 1 }; calls.length = 0;
  let rl = (await ask('bg-lap', { overlap: true })).body.getReader();
  await new Promise((r) => setTimeout(r, 40)); await rl.cancel(); await settled();
  assert.deepEqual(cancels(), []); assert.deepEqual(rows(), []);
  Object.assign(BG['bg-lap'], { noCancel: true, states: [{ status: 'completed', usage: use }] });
  rl = (await go('bg-lap', place, { overlap: true })).body.getReader(); await rl.read(); await rl.cancel(); await settled();
  assert.equal(cancels().length, 1); assert.deepEqual(rows(), [['bg-lap', 156, 9000, false]]);
  assert.equal((await ask('bg-lap', { overlap: 'yes' })).status, 400);
  globalThis.acCarryTiming = { poll: 5, hand: 60 };
  ok('overlapping calls: the next place comes early, every piece has its place, and one call records the usage');

  // OpenAI will not resume the stream: ask for its state, then only what the page lacks
  const full = { status: 'completed', usage: use, output: [{ type: 'reasoning', summary: [{ type: 'summary_text', text: 'Think' }, { type: 'summary_text', text: 'More' }] }, { type: 'message', content: [{ type: 'output_text', text: 'One two three four.', annotations: [] }] }] };
  BG['bg-old'] = { ev: [], refuse: true, states: [{ status: 'in_progress' }, 503, full] };
  calls.length = 0;
  const at = { id: 'resp_bg-old', after: 9, t: 8, th: 5, s: 0, in: 40, gap: false, att: false };
  const o = await lines(await go('bg-old', at));
  assert.equal(said(o), 'three four.'); assert.equal(said(o, 'think'), '\n\nMore'); assert.equal(o.filter((l) => 'wait' in l).length, 2);
  assert.deepEqual(o.at(-1), { done: true, usage: { in: 156, out: 9000 } }); assert.deepEqual(rows(), [['bg-old', 156, 9000, false]]);
  // still not finished when its time is up: handed over again, with the same place
  BG['bg-old'].states = [{ status: 'in_progress' }];
  assert.deepEqual((await lines(await go('bg-old', at))).at(-1), { carry: at });
  ok('a stream OpenAI will not resume is followed by its state, and only the missing text is sent');

  // the stream breaks off in the first call
  BG['bg-break'] = { ev: num([made('bg-break'), T('One '), T('two ')]), first: 3, breaks: true, states: [{ status: 'in_progress' }, full] };
  calls.length = 0;
  const b = await lines(await ask('bg-break'));
  assert.equal(said(b), 'One two three four.'); assert.equal(said(b, 'think'), 'Think\n\nMore'); assert.equal(b.at(-1).done, true); assert.equal(rows().length, 1);
  ok('a stream that breaks off is finished without a second paid call');

  // Stop: cancelled at OpenAI; its count if it gives one, else an estimate
  for (const [cancelUsage, row] of [[{ input_tokens: 156, output_tokens: 700 }, ['bg-stop', 156, 700, false]], [null, ['bg-stop', 1, 2, true]]]) {
    BG['bg-stop'] = { ev: num([made('bg-stop'), T('One two '), end]), first: 2, cancelUsage };
    calls.length = 0;
    const rd = (await ask('bg-stop')).body.getReader();
    await rd.read(); await rd.read(); await rd.cancel(); await settled();
    assert.deepEqual(cancels(), [['POST', 'https://api.openai.com/v1/responses/resp_bg-stop/cancel']]); assert.deepEqual(rows(), [row]);
  }
  calls.length = 0;
  assert.deepEqual(await (await go('bg-stop', { id: 'resp_bg-stop' }, { cancel: true })).json(), { cancelled: true });
  assert.equal(cancels().length, 1); assert.deepEqual(rows(), []);
  ok('Stop cancels the reply at OpenAI and still records what was used');

  // it is gone, or it failed
  calls.length = 0;
  const g = await lines(await go('bg-gone', { ...at, id: 'resp_bg-gone' }));
  assert.equal(g.at(-1).error, 'carry_lost'); assert.deepEqual(rows(), [['bg-gone', 10, 4, true]]);
  BG['bg-fail'] = { ev: num([made('bg-fail'), T('One '), { type: 'response.failed', response: { error: { message: 'The server had an error' } } }]), first: 3 };
  calls.length = 0;
  const f = await lines(await ask('bg-fail'));
  assert.match(f.at(-1).message, /server had an error/); assert.equal(calls.filter((c) => c.url.includes('resp_')).length, 0, 'a failed reply is not asked for again');
  BG['bg-mute'] = { ev: [], first: 0, breaks: false }; BG['bg-mute'].ev = num([made('bg-mute')]);
  assert.equal((await lines(await ask('bg-mute'))).at(-1).error, 'provider_down');
  ok('a reply that is gone, failed or never started says so');

  // web searches are counted once over the calls, and the blank line after a search is kept
  const find = { type: 'web_search_call', status: 'completed', action: { type: 'search', query: 'boiling point' } };
  BG['bg-web'] = { ev: num([made('bg-web'), T('Before.'), { type: 'response.output_item.done', item: find }, T('After.'), end]), first: 3 };
  calls.length = 0;
  const w1 = await lines(await ask('bg-web', { search: true })), w2 = await lines(await go('bg-web', w1.at(-1).carry, { search: true }));
  assert.deepEqual([w1.at(-1).carry.s, w1.at(-1).carry.gap], [1, true]); assert.equal(said([...w1, ...w2]), 'Before.\n\nAfter.');
  assert.equal(w2.at(-1).usage.search, 1); assert.equal(w2.at(-1).usage.pages, 155); assert.deepEqual(rows().map((r) => r.slice(0, 2)), [['bg-web', 156], ['bg-web:search', 1]]);
  BG['bg-web'].refuse = true; BG['bg-web'].states = [{ status: 'completed', usage: use, output: [find, { ...find, action: { type: 'search', queries: ['flash point'] } }, { type: 'message', content: [{ type: 'output_text', text: 'Before.After.' }] }] }];
  const w3 = await lines(await go('bg-web', w1.at(-1).carry, { search: true }));
  assert.equal(said(w3), '\n\nAfter.'); assert.equal(w3.at(-1).usage.search, 2); assert.deepEqual(w3.filter((l) => l.query), [{ query: 'flash point' }]);
  ok('web searches in a carried-on reply are counted once');

  // only when asked for, and only for ChatGPT
  calls.length = 0;
  await lines(await post({ provider: 'openai', model: 'gpt-6-luna', messages: msgs })); assert.ok(!('background' in calls[0].body));
  for (const bad of [{ provider: 'anthropic', model: 'm', messages: msgs, carry: true }, { provider: 'openai', model: 'm', carry: { id: '../x' } }, { provider: 'openai', model: 'm', carry: { ...at, t: -1 } }, { provider: 'openai', model: 'm', carry: { ...at, gap: 1 } }, { provider: 'openai', model: 'm', messages: msgs, carry: 'yes' }]) assert.equal((await post(bad)).status, 400);
  ok('a reply runs at OpenAI only when the page asks for it');
}

// ---------- a Gemini reply longer than one call (v0.57.0) ----------
{
  const M = 'gemini-4-hops', base = { provider: 'gemini', model: M, system: 'S', messages: msgs, max_tokens: 32000, hops: true };
  const reply = (parts, finishReason, u, token) => { FAILS[M] = { sse: [{ candidates: [{ content: { parts } }] }, { candidates: [{ finishReason, ...(token ? { continuationToken: token } : {}) }], usageMetadata: u }] }; };
  const go = async (more = {}) => { calls.length = 0; return lines(await post({ ...base, ...more })); };
  const cfg = () => calls[0].body.generationConfig.maxOutputTokens;
  const rows = () => usageRows().map((c) => [c.body.p_model, c.body.p_in, c.body.p_out, c.body.p_estimated]);
  // all thinking, and the stretch is full
  reply([{ text: 'Hm', thought: true }], 'MAX_TOKENS', { promptTokenCount: 100, thoughtsTokenCount: 8000 }, 'TOK1');
  let h = await go();
  assert.equal(cfg(), 8000); assert.ok(!('continuationToken' in calls[0].body));
  assert.deepEqual(h, [{ think: 'Hm' }, { more: { token: 'TOK1', used: 8000, size: 14000 }, usage: { in: 100, out: 8000 } }]);
  assert.deepEqual(rows(), [[M, 100, 8000, false]]);
  const first = calls[0].body;
  // the next stretch: the same request, the token and a higher limit; the earlier part is cached input
  reply([{ text: 'The answer.' }], 'STOP', { promptTokenCount: 8100, cachedContentTokenCount: 7000, thoughtsTokenCount: 500, candidatesTokenCount: 1000 });
  h = await go({ hop: { token: 'TOK1', used: 8000, size: 14000 } });
  assert.equal(cfg(), 22000); assert.equal(calls[0].body.continuationToken, 'TOK1');
  assert.deepEqual([calls[0].body.contents, calls[0].body.systemInstruction], [first.contents, first.systemInstruction]);
  assert.deepEqual(h.at(-1), { done: true, usage: { in: 8100, out: 1500, cread: 7000 } });
  assert.deepEqual(rows(), [[M, 1100, 1500, false], [M + ':cache-read', 7000, 0, false]]);
  assert.ok(!JSON.stringify(usageRows().map((c) => c.body)).includes('TOK1'));
  ok('a long Gemini reply goes on from its token in the next call, each call counted once');
  // the reply's own limit: it ends, and only the page can go on
  reply([{ text: 'Hm', thought: true }], 'MAX_TOKENS', { promptTokenCount: 100, thoughtsTokenCount: 10000 }, 'TOK3');
  h = await go({ hop: { token: 'TOK2', used: 22000, size: 14000 } });
  assert.equal(cfg(), 32000); assert.equal(calls.filter((c) => c.url.includes('googleapis')).length, 1);
  assert.deepEqual([h.at(-1).done, h.at(-1).stop, h.at(-1).more.token, h.at(-1).more.used], [true, 'length', 'TOK3', 32000]);
  reply([{ text: 'x' }], 'MAX_TOKENS', { promptTokenCount: 100, candidatesTokenCount: 8000 }); // no token
  assert.deepEqual((await go()).at(-1), { done: true, usage: { in: 100, out: 8000 }, stop: 'length' });
  ok('a Gemini reply stops at its own limit, with the place to go on from if Google gave one');
  FAILS[M] = { status: 400, body: '{"error":{"code":400,"message":"Continuation token has already used output tokens","status":"INVALID_ARGUMENT"}}' };
  calls.length = 0;
  let bad = await post({ ...base, hop: { token: 'T', used: 8000, size: 9000 } });
  assert.equal(bad.status, 502); assert.equal((await bad.json()).error, 'hop_refused'); assert.equal(usageRows().length, 0);
  FAILS[M] = { status: 503, body: '{"error":{"code":503,"message":"overloaded"}}' };
  assert.equal((await (await post({ ...base, hop: { token: 'T', used: 8000, size: 9000 } })).json()).error, 'provider_down');
  ok('a refused token says so; a busy Google keeps its own reason');
  delete FAILS[M];
  for (const x of [{ hop: { token: 'T', used: 1, size: 9000 }, hops: undefined }, { hop: { token: '', used: 1, size: 9000 } }, { hop: { token: 'T', used: 0, size: 9000 } }, { hop: { token: 'T', used: 9, size: 90000 } }, { provider: 'anthropic', model: 'm' }, { model: 'gemini-3.1-pro-preview' }, { model: 'gemini-4-x-image' }, { model: 'gemini-helium', search: true }, { messages: [{ role: 'user', content: [VID] }] }]) assert.equal((await post({ ...base, ...x })).status, 400, JSON.stringify(x));
  // without hops nothing changes
  calls.length = 0; await lines(await post({ provider: 'gemini', model: 'gemini-4-hydrogen', messages: msgs, max_tokens: 16000 })); assert.equal(cfg(), 16000);
  ok('stretches are for Gemini 4 and Helium text replies only, and only when the page asks');
}

console.log(`\n${n} checks passed`);
