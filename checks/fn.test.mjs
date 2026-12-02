// ac-chat behaviour checks, run in Node with Deno shimmed and every provider mocked.
// node --experimental-strip-types checks/fn.test.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const env = { AC_ANTHROPIC_API_KEY: 'k-a', AC_OPENAI_API_KEY: 'k-o', AC_GEMINI_API_KEY: 'k-g', AC_DEEPSEEK_API_KEY: 'k-d', AC_QWEN_API_KEY: 'k-q' };
let handler;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };

const calls = [];
const sse = (events) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const ev of events) c.enqueue(e.encode('data: ' + (typeof ev === 'string' ? ev : JSON.stringify(ev)) + '\n\n')); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
  if (/\/models(\?|$)/.test(url)) {
    if (url.includes('anthropic')) return Response.json({ data: [{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }] });
    if (url.includes('googleapis')) return Response.json({ models: [{ name: 'models/gemini-4-argon', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] }, { name: 'models/gemini-4-argon-image', supportedGenerationMethods: ['generateContent'] }] });
    if (url.includes('openai')) return Response.json({ data: [{ id: 'gpt-6.2-sol' }, { id: 'gpt-6-realtime' }, { id: 'text-embedding-4' }, { id: 'tts-2' }] });
    return Response.json({ data: [{ id: 'qwen-max' }, { id: 'deepseek-flash' }] });
  }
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
const GARY = jwt({ sub: '40d3790a-88d0-44f5-8425-2cedbaa6a147', role: 'authenticated' });
const ERIC = jwt({ sub: 'b6489367-7466-4f90-97ae-60b2d63ad242', role: 'authenticated' });
const post = (body, tok = GARY, origin = 'https://jeuron-hue.github.io') => handler(new Request('https://x/functions/v1/ac-chat', { method: 'POST', headers: { authorization: 'Bearer ' + tok, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const lines = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
const msgs = [{ role: 'user', content: 'hi' }];
let n = 0; const ok = (m) => { n++; console.log('ok', m); };

// auth
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, 'nope')).status, 401); ok('no JWT is 401');
assert.equal((await post({ provider: 'anthropic', model: 'm', messages: msgs }, ERIC)).status, 403); ok('another travelboard user is 403');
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

calls.length = 0;
out = await lines(await post({ provider: 'gemini', model: 'gemini-4-argon', system: 'S', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'r' }, { role: 'user', content: 'q2' }] }));
assert.deepEqual(out, [{ t: 'Gem' }, { t: 'ini' }, { done: true, usage: { in: 5, out: 3 } }]);
assert.match(calls[0].url, /models\/gemini-4-argon:streamGenerateContent\?alt=sse$/);
assert.equal(calls[0].init.headers['x-goog-api-key'], 'k-g');
assert.deepEqual(calls[0].body.contents.map((c) => c.role), ['user', 'model', 'user']);
assert.equal(calls[0].body.systemInstruction.parts[0].text, 'S');
ok('Gemini streams, skips thought parts, maps roles');

for (const [p, host, key, tokField] of [['openai', 'api.openai.com', 'k-o', 'max_completion_tokens'], ['deepseek', 'api.deepseek.com', 'k-d', 'max_tokens'], ['qwen', 'dashscope-intl.aliyuncs.com', 'k-q', 'max_tokens']]) {
  calls.length = 0;
  out = await lines(await post({ provider: p, model: 'm-1', system: 'S', messages: msgs, max_tokens: 5 }));
  assert.deepEqual(out, [{ t: 'O' }, { t: 'K' }, { done: true, usage: { in: 7, out: 1 } }], p);
  assert.ok(calls[0].url.includes(host), p);
  assert.equal(calls[0].init.headers.authorization, 'Bearer ' + key);
  assert.equal(calls[0].body[tokField], 256, p + ' token floor');
  assert.equal(calls[0].body.messages[0].role, 'system');
}
ok('ChatGPT, DeepSeek, Qwen stream through the OpenAI format');

const bad = await post({ provider: 'anthropic', model: 'bad', messages: msgs });
assert.equal(bad.status, 502); assert.match((await bad.json()).message, /404: model: bad/); ok('provider error message passed on');

// model lists
let ml = await (await post({ action: 'models', provider: 'openai' })).json();
assert.deepEqual(ml.models.map((m) => m.id), ['gpt-6.2-sol']); ok('OpenAI list keeps chat models only');
ml = await (await post({ action: 'models', provider: 'gemini' })).json();
assert.deepEqual(ml.models.map((m) => m.id), ['gemini-4-argon']); ok('Gemini list keeps generateContent text models');
assert.equal((await post({ action: 'models', provider: 'gemini' }, ERIC)).status, 403); ok('model list also needs Gary');

// no key ever in a reply
for (const p of ['anthropic', 'openai', 'gemini']) { const t = await (await post({ provider: p, model: 'm', messages: msgs })).text(); assert.ok(!/k-[aog]/.test(t)); }
ok('keys never echoed');
console.log(`\n${n} checks passed`);
