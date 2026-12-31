// aichat page checks in headless Chromium, with ac-chat replaced by a local mock.
// node checks/ui.test.cjs   (Playwright preinstalled; no network needed)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
// A 160 x 100 PNG made here, standing in for an image a model returns (v0.10.0).
const PAINT = (() => {
  const zlib = require('zlib');
  const w = 160, h = 100, rows = [];
  for (let y = 0; y < h; y++) { const r = [0]; for (let x = 0; x < w; x++) r.push(20 + Math.round(200 * x / w), 120 + Math.round(100 * y / h), 160); rows.push(Buffer.from(r)); }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
})();
const line = (o) => JSON.stringify(o) + '\n';
const seen = []; // bodies the mock function received
function mockFn(body, res) {
  seen.push(body);
  if (body.action === 'models') {
    if (body.provider === 'qwen') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'no_key', message: 'The AC_QWEN_API_KEY secret is not set in Supabase.' })); }
    res.writeHead(200, { 'content-type': 'application/json' });
    const lists = { anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-mystery-9'], openai: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.5'] };
    return res.end(JSON.stringify({ models: (lists[body.provider] || []).map((id) => ({ id })) }));
  }
  const F = {
    nokey: [500, { error: 'no_key', message: 'The AC_OPENAI_API_KEY secret is not set in Supabase.' }],
    badkey: [502, { error: 'key_rejected', status: 401, message: 'openai answered 401: Incorrect API key provided.' }],
    credit: [502, { error: 'no_credit', status: 429, message: 'openai answered 429: You exceeded your current quota.' }],
    nofree: [502, { error: 'free_quota', status: 429, message: 'gemini answered 429: Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_input_token_count, limit: 0, model: nofree' }],
    freeq: [502, { error: 'free_quota', status: 429, message: 'gemini answered 429: Quota exceeded (GenerateRequestsPerDayPerProjectPerModel-FreeTier)' }],
    'gpt-5.5': [502, { error: 'model_not_found', status: 404, message: 'openai answered 404: This model is no longer available to new users.' }],
    gone: [502, { error: 'model_not_found', status: 404, message: 'openai answered 404: The model `gone` does not exist.' }],
    notallowed: [502, { error: 'account_blocked', status: 400, message: 'amazon answered 400: Operation not allowed' }],
    'spacexai/nocredit': [502, { error: 'no_credit', status: 402, message: 'grok answered 402: Insufficient credits' }],
    'spacexai/free': [502, { error: 'not_free', status: 403, message: 'grok answered 403: not available on the free tier' }],
    'spacexai/budget': [502, { error: 'budget', status: 402, message: 'grok answered 402: Budget exceeded' }],
    noaccess: [502, { error: 'no_access', status: 403, message: "amazon answered 403: You don't have access to the model with the specified model ID." }],
  };
  // a ChatGPT reply longer than one call (v0.53.0): bglong takes three, bgever never ends, bghang is
  // stopped halfway, bglost is gone when the page comes back for it
  if (/^bg/.test(body.model || '')) {
    if (body.cancel) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"cancelled":true}'); }
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    if (/^bglap|^bgdrop/.test(body.model)) return overlap(body, res, line);
    const c = typeof body.carry === 'object' ? body.carry : null, at = (after, t) => line({ carry: { id: 'resp_9', after, t, th: 5, s: 0, in: 20, gap: false, att: false } });
    if (!c) return res.end(line({ started: 'resp_9' }) + line({ think: 'Think' }) + line({ t: 'One two ' }) + at(5, 8));
    if (body.model === 'bghang') return res.write(line({ t: 'three ' }) + line({ wait: 5 }));
    if (body.model === 'bglost') return res.end(line({ error: 'carry_lost', message: 'openai answered 404: Response not found.' }));
    if (body.model === 'bgever') return res.end(at(c.after + 1, c.t));
    if (c.after === 5) return res.end(line({ t: 'three ' }) + at(9, 14));
    return res.end(line({ t: 'four.' }) + line({ done: true, usage: { in: 156, out: 9000 } }));
  }
  // a Gemini reply in stretches (v0.57.0): gemini-4-hoplong answers in the third, -hopthink only thinks,
  // -hopno is refused in the second, -hopnone gets no token, -hopbreak breaks off in the second
  if (/^gemini-4-hop/.test(body.model || '')) {
    const h = body.hop, m = body.model.slice(12), last = JSON.stringify(body.messages);
    const more = (token, used, usage) => ({ more: { token, used, size: 14000 }, usage });
    if (h && m === 'no') { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'hop_refused', status: 400, message: 'gemini answered 400: Bad token.' })); }
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    if (m === 'none') return res.end(line({ think: 'Hm.' }) + line({ done: true, usage: { in: 100, out: 8000 }, stop: 'length' }));
    if (!h) return res.end(line({ think: 'Think 1. ' }) + line(more('A', 8000, { in: 100, out: 8000 })));
    if (h.token === 'A' && m === 'break') return res.end(line({ t: 'lost half' }));
    if (h.token === 'A') return res.end(line({ think: 'Think 2. ' }) + line(more('B', 22000, { in: 8100, out: 14000, cread: 8000 })));
    if (h.token === 'B' && m === 'think') return res.end(line({ think: 'Think 3.' }) + line({ done: true, stop: 'length', ...more('C', 32000, { in: 22100, out: 10000, cread: 22000 }) }));
    return res.end(line({ t: 'The answer.' }) + line({ done: true, usage: { in: 22100, out: 500, cread: 22000 } }));
  }
  // group chat members: a short line, [pass] for the model "passer", slow for "slowg"
  // a member that answers with an image only, its reasoning, and a part the page cannot show
  if (/^You are a member of a group chat/.test(body.system || '') && body.model === 'gpaint') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    return res.end(line({ think: 'A flask, I think.' }) + line({ img: { mime: 'image/png', data: PAINT.toString('base64') } }) + line({ other: 'executable code' }) + line({ done: true, usage: { in: 50, out: 1300 } }));
  }
  // a member whose reasoning comes back only encrypted, as Ergo's does on Bedrock (v0.26.2)
  if (/^You are a member of a group chat/.test(body.system || '') && body.model === 'ghid') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    return res.end(line({ other: 'hidden reasoning' }) + line({ t: 'ghid says ok' }) + line({ done: true, usage: { in: 100, out: 20 } }));
  }
  if (/^You are a member of a group chat/.test(body.system || '') && !F[body.model]) {
    const last = body.messages[body.messages.length - 1].content;
    const text = body.model === 'passer' ? '[pass]' : body.model === 'rw' && /^Final rewrite\./m.test(typeof last === 'string' ? last : '') ? 'New passage.\n\nSecond para.' : `${body.model} says ok`;
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    const end = () => res.end(JSON.stringify({ t: text }) + '\n' + JSON.stringify({ done: true, usage: { in: 100, out: 20 } }) + '\n');
    return body.model === 'slowg' ? setTimeout(end, 1500) : end(), undefined;
  }
  F.privvid = [502, { error: 'video_unavailable', status: 400, message: 'gemini answered 400: Request contains an invalid argument.' }];
  F.ytfree = [502, { error: 'free_quota', status: 429, message: 'gemini answered 429: Quota exceeded (GenerateRequestsPerDayPerProjectPerModel-FreeTier)' }];
  // a Gemini call with a YouTube video in it (v0.11.0)
  if (!F[body.model] && !body.system?.startsWith('You are a member') && body.messages?.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'video'))) {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    return res.end(line({ t: 'I watched it: three steps.' }) + line({ done: true, usage: { in: 60000, out: 50, video: 57000 } }));
  }
  // OpenAI without a verified organisation refuses reasoning summaries (v0.13.0)
  if (body.model === 'gpt-6-unverified' && body.reasoning_summary !== false) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'needs_verification', status: 400, message: 'openai answered 400: Your organization must be verified to generate reasoning summaries.' })); }
  if (body.model === 'gpt-6-unverified') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(line({ t: 'Fine.' }) + line({ other: 'reasoning it did not show (321 tokens)' }) + line({ done: true, usage: { in: 5, out: 330 } })); }
  if (F[body.model]) { res.writeHead(F[body.model][0], { 'content-type': 'application/json' }); return res.end(JSON.stringify(F[body.model][1])); }
  // Ergo on Bedrock with cached input (v0.29.1)
  if (body.model === 'global.amazon.ergo-1.0') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(line({ t: 'Ergo here.' }) + line({ done: true, usage: { in: 5000, out: 1000, cread: 4000, cwrite: 900 } })); }
  if (body.model === 'gw') { res.writeHead(546, { 'content-type': 'text/plain' }); return res.end('WORKER_LIMIT'); }
  if (body.model === 'empty') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(JSON.stringify({ done: true, usage: {} }) + '\n'); }
  if (body.model === 'cut') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(JSON.stringify({ t: 'half an ans' }) + '\n' + JSON.stringify({ done: true, usage: {}, stop: 'length' }) + '\n'); }
  if (body.model === 'midfail') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(JSON.stringify({ t: 'partial ' }) + '\n' + JSON.stringify({ error: 'provider_down', message: 'Overloaded' }) + '\n'); }
  if (body.model === 'hang') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.write(JSON.stringify({ t: 'start' }) + '\n'); }
  if (body.model === 'filer') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    const t = 'Here it is.\n\n```notes.md\n# Plan\n\n- step <one> & two\n```\n\nAnd an example:\n\n```python\nprint(1)\n```\n';
    return res.end(JSON.stringify({ t }) + '\n' + JSON.stringify({ done: true, usage: { in: 3, out: 4 } }) + '\n');
  }
  if (body.model === 'painter') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    return res.end(line({ think: '**Sketching** a round-bottom flask.' }) + line({ t: 'Here is your flask.' }) + line({ img: { mime: 'image/png', data: PAINT.toString('base64') } }) + line({ other: 'executable code' }) + line({ done: true, usage: { in: 12, out: 1400 } }));
  }
  // Gemini Omni video (v0.23.0): a job that outlives the first call, then the video.
  if (body.model === 'gemini-omni-1.2-flash') {
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    const brk = JSON.stringify(body.messages || '').includes('break off');
    if (body.job === 'v1_8' && !body.billed) { res.write(line({ billed: true, usage: { in: 12, out: 46636, img: 46336 }, iid: 'v1_8' }) + '{"vid":{"mime":"video/mp4","da'); return setTimeout(() => res.destroy(), 30); }
    if (brk) return res.end(line({ job: 'v1_8', started: true }) + line({ job: 'v1_8', hand: true }));
    if (!body.job) return res.end(line({ job: 'v1_7', started: true }) + line({ wait: 5, status: 'in_progress' }) + line({ job: 'v1_7', hand: true }));
    return res.end(line({ wait: 3, status: 'in_progress' }) + line({ think: 'Plan the shot' }) + line({ vid: { mime: 'video/mp4', data: Buffer.from('not really an mp4').toString('base64') } }) + line({ done: true, usage: { in: 12, out: 46636, img: 46336 }, iid: body.job }));
  }
  if (body.model === 'painter0') { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); return res.end(line({ img: { mime: 'image/jpeg', data: PAINT.toString('base64') } }) + line({ done: true, usage: { in: 5, out: 1290 } })); }
  if (body.model === 'boom') { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'provider', message: 'openai answered 404: no such model' })); }
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  const last = body.messages[body.messages.length - 1].content;
  const reply = `**${body.provider}/${body.model}** heard: ${last.slice(0, 60)}`;
  const parts = reply.match(/.{1,7}/g);
  let i = 0;
  const slow = body.model === 'slow';
  const tick = () => {
    if (i < parts.length) { res.write(JSON.stringify({ t: parts[i++] }) + '\n'); setTimeout(tick, slow ? 400 : 5); }
    else { res.end(JSON.stringify({ done: true, usage: { in: 10, out: 5 } }) + '\n'); }
  };
  tick();
}
// v0.56.0: the first call says { next } and streams on; the second has the same text from there, later.
// bglap: the first sees the end. bgdrop: the second is cut off once, then answers.
const lapEnds = []; let drops = 0;
function overlap(body, res, line) {
  const from = { id: 'resp_8', after: 0, t: 0, th: 0, s: 0, in: 20, gap: false, att: false }, done = { usage: { in: 156, out: 9000 } };
  if (body.carry === true) {
    res.write(line({ started: 'resp_8', from }) + line({ think: 'Think', at: 0 }) + line({ think: 'More', at: 5, g: 1 }) + line({ t: 'One two ', at: 0 }) + line({ next: { ...from, after: 3, t: 8, th: 9 } }));
    if (body.model === 'bgdrop') return setTimeout(() => res.end(), 200);
    setTimeout(() => res.write(line({ t: 'three four.', at: 8 })), 300);
    return setTimeout(() => res.end(line({ t: 'Five.', at: 19, g: 1 }) + line({ over: true, ...done })), 450);
  }
  if (body.model === 'bgdrop') return drops++ ? res.end(line({ t: 'three four.', at: 8 }) + line({ done: true, ...done })) : res.destroy();
  setTimeout(() => res.write(line({ t: 'three fo', at: 8 })), 350);
  res.on('close', () => lapEnds.push(res.writableFinished ? 'read to the end' : 'cut off'));
  setTimeout(() => res.end(line({ t: 'ur.', at: 16 }) + line({ t: 'Five.', at: 19, g: 1 }) + line({ done: true, ...done })), 800);
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  if (req.url === '/fn') {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); return res.end(); }
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => mockFn(JSON.parse(b), res)); return;
  }
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  let monthCalls = 0, extraMonth = [];
  await ctx.route('**/rest/v1/rpc/ac_usage_summary', (r) => { monthCalls++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...extraMonth,
    { who: 'Gary', provider: 'anthropic', model: 'claude-opus-5-5', calls: 3, tokens_in: 1000000, tokens_out: 100000, estimated_calls: 0 },
    { who: 'Gary', provider: 'qwen', model: 'qwen-mystery', calls: 1, tokens_in: 500, tokens_out: 50, estimated_calls: 1 },
  ]) }); });
  // Supabase Auth for Change password: the current password is 'old-pass-1'.
  const authCalls = [];
  const fakeJwt = 'x.' + Buffer.from(JSON.stringify({ sub: 'a1e638be-09d0-44f3-8cf7-54fc441d0525', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' })).toString('base64url') + '.y';
  const authUser = { id: 'a1e638be-09d0-44f3-8cf7-54fc441d0525', aud: 'authenticated', role: 'authenticated', email: 'garyaichat@travelboard.local', app_metadata: {}, user_metadata: {}, created_at: '2026-12-03T05:49:52Z' };
  await ctx.route('**/auth/v1/token**', (r) => {
    const a = r.request().postDataJSON(); authCalls.push(['token', a]);
    if (a.password !== 'old-pass-1') return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) });
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: fakeJwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r1', user: authUser }) });
  });
  await ctx.route('**/auth/v1/user**', (r) => { authCalls.push(['user', r.request().method(), r.request().postDataJSON()]); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(authUser) }); });
  await ctx.route('**/auth/v1/logout**', (r) => r.fulfill({ status: 204, body: '' }));
  // Who is signed in (v0.9.0): Gary, who sets prices, unless a test switches to Eric.
  let meNow = { name: 'Gary', email: 'garyaichat@travelboard.local', can_price: true, people: ['Eric', 'Gary'] };
  await ctx.route('**/rest/v1/rpc/ac_me', (r) => (meNow ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(meNow) }) : r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'not allowed' }) })));
  // Prices (v0.7.0): a stand-in for ac.prices, kept in this test's memory.
  const priceRows = new Map(); const priceCalls = []; let staleNext = false;
  const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await ctx.route('**/rest/v1/rpc/ac_prices_get', (r) => json(r, [...priceRows.values()]));
  await ctx.route('**/rest/v1/rpc/ac_prices_set', (r) => {
    const a = r.request().postDataJSON(); priceCalls.push(['set', a]);
    const row = { model: a.p_model, provider: a.p_provider, price_in: a.p_price_in, price_out: a.p_price_out, updated_at: staleNext ? '2026-09-01T02:00:00+00:00' : new Date().toISOString() };
    priceRows.set(a.p_model, row); json(r, row);
  });
  await ctx.route('**/rest/v1/rpc/ac_prices_reset', (r) => { const a = r.request().postDataJSON(); priceCalls.push(['reset', a]); priceRows.delete(a.p_model); r.fulfill({ status: 204, body: '' }); });
  await ctx.addInitScript((fn) => { window.AC_FN_URL = fn; window.AC_TEST_TOKEN = 'test'; }, base + '/fn');
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  let n = 0; const ok = (m) => { n++; console.log('ok', m); };
  const lastReplies = (k) => page.$$eval('.reply', (els, k) => els.slice(-k).map((e) => ({ who: e.querySelector('.who').textContent, body: e.querySelector('.body').textContent, html: e.querySelector('.body').innerHTML, status: e.querySelector('.status').textContent, err: e.querySelector('.errbox').textContent })), k);
  // the provider and model selects sit behind each AI's chip
  const pk = async (n) => { if (!(await page.isVisible('#prov' + n))) await page.click(`#chip${n}-btn`); };
  // v0.56.1 (Gary, 30/12/26): Alt+Enter types a new line at the cursor and never sends
  const altEnter = async () => {
    const calls = seen.length, h = () => page.$eval('#input', (e) => e.offsetHeight), val = () => page.inputValue('#input');
    await page.fill('#input', ''); await page.focus('#input'); await page.keyboard.type('onetwo'); const h1 = await h();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Alt+Enter');
    assert.equal(await val(), 'one\ntwo'); assert.equal(await page.$eval('#input', (e) => e.selectionStart), 4);
    const h2 = await h(); assert.ok(h2 > h1, `${h1} then ${h2}`);
    await page.keyboard.press('Control+z'); assert.equal(await val(), 'onetwo'); assert.equal(await h(), h1);
    await page.keyboard.press('Shift+Enter'); assert.equal(await val(), 'one\ntwo'); assert.equal(await h(), h2);
    // a long draft: the box stops growing and keeps the cursor in view
    await page.keyboard.press('Control+End'); for (let i = 0; i < 40; i++) await page.keyboard.press('Alt+Enter');
    assert.equal(await val(), 'one\ntwo' + '\n'.repeat(40)); assert.ok(await page.$eval('#input', (e) => e.scrollHeight - e.clientHeight - e.scrollTop < 30));
    assert.equal(seen.length, calls); assert.match(await page.textContent('#hint-text'), /Shift\+Enter or Alt\+Enter for a new line/);
    await page.fill('#input', '');
  };
  const idle = () => page.waitForFunction(() => !document.getElementById('send').hidden && document.querySelectorAll('.cursor').length === 0);
  const say = async (t) => { await page.fill('#input', t); await page.press('#input', 'Enter'); await page.waitForTimeout(50); await idle(); };

  await page.goto(base + '/');
  await page.waitForSelector('#app:not([hidden])');
  ok('signed-in view shows');
  await page.waitForFunction(() => [...document.querySelectorAll('#more1 option')].some((o) => o.value === 'claude-mystery-9'));
  // the picks come from PROVIDERS, which the price run may extend with new models
  assert.deepEqual((await page.evaluate(() => PROVIDERS.anthropic.models)).slice(0, 4), ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2']);
  assert.deepEqual(await page.$$eval('#model1 option', (os) => os.map((o) => o.value)), [...await page.evaluate(() => PROVIDERS.anthropic.models), '__more__', '__other__']);
  assert.equal(await page.isVisible('#more1'), false);
  ok("live model list loads; the picker shows Gary's picks, the rest under More models");
  assert.equal(await page.inputValue('#model1'), 'claude-opus-5-5');

  // v0.9.1 colour pass: provider colours, the empty state names the AI, quiet Send, focus ring
  const bg = (sel) => page.$eval(sel, (e) => getComputedStyle(e).backgroundColor);
  assert.match(await page.textContent('#empty .sub'), /^You're talking to Claude · claude-opus-5-5Type your message below, or call in a second AI\.$/);
  assert.equal(await page.textContent('#empty .empty-tile'), 'C');
  assert.equal(await bg('#chip1-btn .tile'), 'rgb(169, 87, 47)'); // Claude, light tile #A9572F
  assert.ok(await page.$eval('#send', (e) => e.classList.contains('idle') && !e.disabled));
  await page.fill('#input', 'x'); await page.waitForTimeout(250);
  assert.equal(await page.$eval('#send', (e) => e.classList.contains('idle')), false);
  assert.equal(await page.$eval('.composer', (e) => getComputedStyle(e).borderTopColor), 'rgb(31, 122, 147)');
  await page.fill('#input', '');
  assert.ok(await page.$eval('#send', (e) => e.classList.contains('idle')));
  await page.evaluate(() => document.getElementById('input').blur()); await page.waitForTimeout(250);
  assert.notEqual(await page.$eval('.composer', (e) => getComputedStyle(e).borderTopColor), 'rgb(31, 122, 147)');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-empty-light.png') });
  ok('the empty chat names the AI in its colour; Send stays quiet until there is text; the box shows focus');

  // single AI
  await say('hello one');
  let r = await lastReplies(1);
  assert.equal(r[0].who, 'Claude'); assert.match(r[0].body, /anthropic\/claude-opus-5-5 heard: hello one/);
  assert.match(r[0].html, /<strong>/);
  let b = seen.filter((s) => !s.action).at(-1);
  assert.deepEqual(b.messages, [{ role: 'user', content: 'hello one' }]); assert.match(b.system, /^When you write a file for Gary.*fenced code block whose label is the file name/);
  ok('single AI streams a markdown reply');
  await say('second');
  b = seen.filter((s) => !s.action).at(-1);
  assert.deepEqual(b.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  ok('single AI keeps its own history');
  const head = await page.$eval('.reply .reply-head', (e) => getComputedStyle(e).backgroundColor);
  assert.match(head, /^(rgba|color)\(/); assert.notEqual(head, 'rgba(0, 0, 0, 0)');
  assert.ok(await page.$eval('.reply', (e) => e.classList.contains('pv-anthropic')));
  ok("each reply's head carries a faint wash of its AI's colour");

  // usage meter (Gary, 03/12/26)
  // the price run moves PRICES_CHECKED, so the expected date is read from the page (15/12/26)
  const checkedDmy = await page.evaluate(() => { const [y, m, d] = PRICES_CHECKED.split('-'); return `${d}/${m}/${y.slice(2)}`; });
  r = await page.$$eval('.reply .reply-foot .meta', (els) => els.map((e) => e.textContent));
  assert.match(r[0], /10 in \/ 5 out tokens · US\$0\.0001/); ok('each reply shows its tokens and estimated US$');
  await page.waitForFunction(() => /US\$6\.00/.test(document.getElementById('usage-btn').textContent), null, { timeout: 5000 });
  assert.match(await page.textContent('#usage-btn'), /^Chat US\$0\.0003 · \w{3} US\$6\.00$/);
  ok('usage button shows this chat and the month to date (from Supabase)');
  await page.click('#usage-btn');
  const ut = await page.$$eval('#usage-table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  assert.deepEqual(ut[0], ['Claude', 'claude-opus-5-5', '20', '10', '0.0003', '1,000,000', '100,000', '6.00']);
  assert.deepEqual(ut[1], ['Qwen', 'qwen-mystery', '0', '0', '', '~500', '50', 'no price']);
  assert.match(await page.textContent('#usage-note'), /1 model has no price on file/);
  assert.match(await page.textContent('#usage'), /aichat keeps only these token counts/);
  ok('usage table: per model, this chat and month, estimates and unpriced models marked');
  assert.equal(await page.textContent('#prices-asof'), `Prices as of ${checkedDmy}.`);
  ok('the usage panel says how old its prices are');

  // Prices editor (v0.7.0): rows for every model, no-price first, Save stamps the date
  await page.waitForSelector('#plist .prow[data-model]');
  const firstRow = await page.$eval('#plist .prow[data-model]', (r) => [r.dataset.model, r.querySelector('.tag') && r.querySelector('.tag').textContent]);
  assert.deepEqual(firstRow, ['qwen-mystery', 'no price']);
  const models = await page.$$eval('#plist .prow[data-model]', (rs) => rs.map((r) => r.dataset.model));
  for (const m of ['claude-opus-5-5', 'claude-fable-5-2', 'gpt-6-luna', 'deepseek-flash', 'qwen-plus']) assert.ok(models.includes(m), m);
  assert.equal(await page.getAttribute('#plist .prow[data-model="claude-opus-5-5"] .ppage', 'href'), 'https://platform.claude.com/docs/en/about-claude/pricing');
  assert.equal(await page.textContent('#plist .prow[data-model="claude-opus-5-5"] .pset'), `${checkedDmy} built in`);
  ok('Prices lists every model, unpriced first, with the built-in date and the pricing page');
  assert.equal(await page.$eval('#plist > .prow[data-model="claude-opus-5-5"]', () => true), true);
  assert.equal(await page.$eval('#plist .pmore .prow[data-model="claude-opus-4-6"]', () => true), true);
  assert.equal(await page.$eval('#plist .pmore', (d) => d.open), false);
  assert.match(await page.textContent('#plist .pmore summary'), /^More models \(\d+\)$/);
  ok("Prices shows Gary's picks and used models; the rest are folded under More models");
  await page.click('#set-prices');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Input price for qwen-mystery');
  ok('the no-price note links to the editor');
  const qrow = '#plist .prow[data-model="qwen-mystery"]';
  assert.ok(await page.isDisabled(qrow + ' .psave'));
  await page.fill(qrow + ' .pin input', '-1'); await page.fill(qrow + ' .pout input', '6');
  await page.click(qrow + ' .psave');
  assert.match(await page.textContent(qrow + ' .pmsg'), /numbers of 0 or more/);
  assert.equal(priceCalls.length, 0);
  ok('a negative price is refused before anything is saved');
  await page.fill(qrow + ' .pin input', '2'); await page.press(qrow + ' .pout input', 'Enter');
  await page.waitForFunction(() => /Saved/.test((document.querySelector('#plist .prow[data-model="qwen-mystery"] .pmsg') || {}).textContent || ''));
  assert.deepEqual(priceCalls.at(-1), ['set', { p_model: 'qwen-mystery', p_provider: 'qwen', p_price_in: 2, p_price_out: 6 }]);
  let ut2 = await page.$$eval('#usage-table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  assert.deepEqual(ut2[1].slice(-1), ['~0.0013']);
  assert.doesNotMatch(await page.textContent('#usage-note'), /no price on file/);
  const d = new Date(); const today = [d.getDate(), d.getMonth() + 1, d.getFullYear() % 100].map((n) => String(n).padStart(2, '0')).join('/');
  assert.equal(await page.textContent(qrow + ' .pset'), today);
  assert.ok(await page.isVisible(qrow + ' .preset'));
  ok('saving a price stamps today and every total follows at once');
  // a price over 45 days old: warning colour on the row and the as-of line, a dot on the usage pill
  staleNext = true;
  const crow = '#plist .prow[data-model="claude-opus-5-5"]';
  await page.fill('#price-find', 'opus-5-5');
  await page.fill(crow + ' .pin input', '4.5'); await page.click(crow + ' .psave');
  await page.waitForFunction(() => document.getElementById('prices-asof').classList.contains('stale'));
  assert.match(await page.textContent('#prices-asof'), /^Prices as of 01\/09\/26\. Prices may be out of date\. Check them in Prices\.$/);
  assert.equal(await page.locator('#usage-btn .wdot').count(), 1);
  assert.ok(await page.$eval(crow, (r) => r.classList.contains('stale')));
  ok('a price over 45 days old turns the row and the as-of line amber and puts a dot on the usage pill');
  await page.click(crow + ' .preset');
  await page.waitForFunction(() => /built-in/.test((document.querySelector('#plist .prow[data-model="claude-opus-5-5"] .pmsg') || {}).textContent || ''));
  assert.deepEqual(priceCalls.at(-1), ['reset', { p_model: 'claude-opus-5-5' }]);
  assert.equal(await page.locator('#usage-btn .wdot').count(), 0);
  assert.equal(await page.textContent('#prices-asof'), `Prices as of ${checkedDmy}.`);
  staleNext = false;
  ok('Reset to default brings the built-in price back');
  // the newer price wins: a built-in price the price run changed after Gary saved his beats it
  const win = await page.evaluate(() => {
    const keep = PRICES['claude-sonnet-5-5'];
    PRICES['claude-sonnet-5-5'] = [2, 10];
    saved.set('claude-sonnet-5-5', { provider: 'anthropic', p: [9, 9], at: new Date(2026, 10, 20) });
    const a = priceInfo('claude-sonnet-5-5');
    PRICES['claude-sonnet-5-5'] = [3, 12, '2026-11-25'];
    const b = priceInfo('claude-sonnet-5-5');
    saved.set('claude-sonnet-5-5', { provider: 'anthropic', p: [9, 9], at: new Date(2026, 10, 28) });
    const c = priceInfo('claude-sonnet-5-5');
    saved.delete('claude-sonnet-5-5'); PRICES['claude-sonnet-5-5'] = keep;
    return [a.p, a.own, b.p, b.own, !!b.over, c.p];
  });
  assert.deepEqual(win, [[9, 9], true, [3, 12], false, true, [9, 9]]);
  ok('a saved price wins unless the built-in price changed after it was saved');
  // a free model shows "free"
  await page.fill('#price-find', 'deepseek-flash');
  const drow = '#plist .prow[data-model="deepseek-flash"]';
  await page.fill(drow + ' .pin input', '0'); await page.fill(drow + ' .pout input', '0'); await page.click(drow + ' .psave');
  await page.waitForFunction(() => /free/.test((document.querySelector('#plist .prow[data-model="deepseek-flash"] .tag') || {}).textContent || ''));
  ok('a 0 price is allowed and shows as free');
  await page.fill('#price-find', '');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-usage.png') });
  await page.click('#usage-btn');

  // AI chips: colour tile, name and model; the picker sits behind the chip
  assert.equal(await page.textContent('#chip1-btn .tile'), 'C');
  assert.match(await page.textContent('#chip1-btn'), /Claude\s*claude-opus-5-5/);
  assert.equal(await page.isVisible('#prov1'), false);
  await page.click('#chip1-btn'); assert.ok(await page.isVisible('#prov1'));
  await page.keyboard.press('Escape'); assert.equal(await page.isVisible('#prov1'), false);
  ok('AI 1 chip shows its tile, name and model, and opens the provider and model choice');
  // Thinking (v0.13.0): each model lists only the levels it takes, starting on its default
  b = seen.filter((s) => !s.action).at(-1);
  assert.deepEqual([b.thinking, b.max_tokens], ['medium', 12000], 'Opus 5.5 sends its default, with room to think');
  assert.match(await page.textContent('#chip1-btn'), /claude-opus-5-5\s*thinking medium/);
  await pk(1);
  assert.deepEqual(await page.$$eval('#think1 option', (os) => os.map((o) => o.textContent)), ['Low', 'Medium (default)', 'High', 'Extra high', 'Max']);
  assert.match(await page.textContent('#thinknote1'), /billed as output.*cannot turn thinking off/);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-thinking-picker.png') });
  await page.selectOption('#think1', 'high');
  assert.match(await page.textContent('#chip1-btn'), /thinking high/);
  await page.selectOption('#model1', 'claude-sonnet-5-5');
  assert.deepEqual(await page.$$eval('#think1 option', (os) => os.map((o) => o.value)), ['off', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(await page.inputValue('#think1'), 'high');
  await page.selectOption('#think1', 'off');
  assert.match(await page.textContent('#chip1-btn'), /thinking off/);
  await page.selectOption('#model1', '__more__'); await page.selectOption('#more1', 'claude-mystery-9');
  assert.equal(await page.isVisible('#think1'), false);
  assert.match(await page.textContent('#thinknote1'), /its own default/);
  assert.doesNotMatch(await page.textContent('#chip1-btn'), /thinking/);
  await page.selectOption('#model1', 'claude-opus-5-5');
  assert.equal(await page.inputValue('#think1'), 'high', 'each model keeps its own level for the tab');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('ac-think1-anthropic:claude-sonnet-5-5')), 'off');
  await page.keyboard.press('Escape');
  ok('Thinking: only the levels a model takes, its default marked, Off only where allowed, kept per model for the tab');
  // side by side
  await page.click('#add2');
  assert.equal(await page.getAttribute('#input', 'placeholder'), 'Message both AIs');
  assert.equal(await page.textContent('#chip2-btn .tile'), 'G');
  await page.waitForFunction(() => [...document.querySelectorAll('#more2 option')].some((o) => o.value === 'gpt-5.5'));
  const before = seen.length;
  await say('both of you');
  r = await lastReplies(2);
  assert.deepEqual(r.map((x) => x.who), ['Claude', 'ChatGPT']);
  assert.match(r[1].body, /openai\/gpt-6.2-sol heard: both of you/);
  const sent = seen.slice(before).filter((s) => !s.action);
  const gpt = sent.find((s) => s.provider === 'openai');
  assert.deepEqual(gpt.messages.map((m) => m.role), ['user', 'user', 'user']); // never sees Claude's replies
  const cl = sent.find((s) => s.provider === 'anthropic');
  assert.deepEqual([cl.thinking, cl.max_tokens, gpt.thinking, gpt.max_tokens], ['high', 16000, 'medium', 12000]);
  assert.match(await page.locator('.pair .reply').first().locator('.meta').textContent(), /^thinking high · /);
  assert.equal(await page.$$eval('.pair', (e) => e.length), 1);
  ok('side by side: both answer, each sees only its own replies');
  const grid = await page.$eval('.pair', (e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  assert.equal(grid, 2); ok('side by side shows two columns on a wide screen');

  // relay
  await page.click('[data-mode="relay"]');
  const b2 = seen.length;
  await say('discuss X');
  const rel = seen.slice(b2).filter((s) => !s.action);
  assert.equal(rel.length, 2);
  assert.equal(rel[0].provider, 'anthropic'); assert.equal(rel[1].provider, 'openai');
  assert.match(rel[0].system, /You are Claude.*another AI, ChatGPT/);
  const lastMsg = rel[1].messages.at(-1);
  assert.equal(lastMsg.role, 'user'); assert.match(lastMsg.content, /^\[Claude\]: \*\*anthropic/);
  assert.equal(rel[1].messages.at(-2).content, 'discuss X');
  ok('relay: ChatGPT answers after Claude and is given Claude\'s reply, labelled');
  // switching from side by side to relay mid chat (Gary, 03/12/26)
  assert.match(rel[0].system, /Gary switched to "AI 2 replies to AI 1" during this chat/);
  assert.ok(rel[0].messages.some((m) => m.role === 'user' && /^\[ChatGPT\]: \*\*openai\/gpt-6.2-sol\*\* heard: both of you/.test(m.content)));
  assert.ok(rel[1].messages.some((m) => m.role === 'user' && /^\[Claude\]: \*\*anthropic\/claude-opus-5-5\*\* heard: both of you/.test(m.content)));
  ok('after a switch to relay, each AI is told and gets the other\'s earlier side-by-side replies');
  assert.ok(await page.isVisible('#again'));
  const b3 = seen.length;
  await page.click('#again'); await page.waitForTimeout(50); await idle();
  const again = seen.slice(b3).filter((s) => !s.action);
  assert.deepEqual(again.map((s) => s.provider), ['anthropic', 'openai']);
  assert.match(again[0].messages.at(-1).content, /^\[ChatGPT\]: /);
  ok('another round: Claude responds to ChatGPT, then ChatGPT again');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-wide-light.png') });

  // same provider twice gets numbered names
  await pk(2); await page.selectOption('#prov2', 'anthropic');
  await say('twins');
  r = await lastReplies(2);
  assert.deepEqual(r.map((x) => x.who), ['Claude (1)', 'Claude (2)']);
  assert.deepEqual(await page.$$eval('.reply', (els) => els.slice(-2).map((e) => e.querySelector('.tile').textContent)), ['C1', 'C2']);
  assert.deepEqual(await page.$$eval('#chip1-btn .tile, #chip2-btn .tile', (els) => els.map((e) => e.textContent)), ['C1', 'C2']);
  ok('same provider in both slots is numbered, and its tiles read C1 and C2 in the one colour');

  await altEnter();
  ok('Alt+Enter with two AIs adds a new line at the cursor, sends nothing, grows the box and undoes with Ctrl+Z');

  // stop
  await pk(2); await page.selectOption('#model2', '__other__');
  await pk(2); await page.fill('#custom2', 'slow');
  await page.fill('#input', 'stop me'); await page.press('#input', 'Enter');
  await page.waitForSelector('#stop:not([hidden])');
  await page.waitForTimeout(900);
  await page.click('#stop'); await idle();
  r = await lastReplies(1);
  assert.equal(r[0].status, 'Stopped');
  ok('Stop ends a reply and marks it Stopped');

  // provider error shown, chat carries on
  await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'openai');
  await pk(1); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'boom');
  await say('fail please');
  r = await lastReplies(1);
  assert.equal(r[0].status, 'Failed'); assert.match(r[0].err, /no such model/);
  ok('a provider error shows as Failed with its message');
  await pk(1); await page.fill('#custom1', 'gpt-6-unverified'); await page.press('#custom1', 'Tab');
  await say('think aloud');
  r = await lastReplies(1);
  assert.equal(r[0].status, 'Failed'); assert.match(r[0].err, /verified organisations.*Press Retry/);
  await page.locator('.reply').last().locator('.retry').click(); await page.waitForTimeout(50); await idle();
  r = await lastReplies(1);
  assert.match(r[0].body, /Fine\./);
  assert.match(await page.locator('.reply').last().locator('.notebox').textContent(), /reasoning it did not show \(321 tokens\).*billed/);
  assert.equal(seen.filter((s) => s.model === 'gpt-6-unverified').at(-1).reasoning_summary, false);
  ok('ChatGPT without a verified organisation: says why, Retry goes on without summaries, and the hidden reasoning is named');

  // every failure says which AI failed and why, in plain words (Gary, 03/12/26)
  const cases = [
    ['nokey', /No API key is set for ChatGPT\. Add the secret AC_OPENAI_API_KEY in Supabase/],
    ['badkey', /ChatGPT did not accept the API key\. Check that the Supabase secret AC_OPENAI_API_KEY.*Details: openai answered 401: Incorrect API key/],
    ['credit', /ChatGPT says the account is out of credit.*Details: openai answered 429/],
    ['gone', /ChatGPT does not offer the model gone/],
    ['gw', /The chat server failed\..*Details: HTTP 546: WORKER_LIMIT/],
    ['empty', /ChatGPT sent back an empty reply/],
    ['midfail', /ChatGPT's service is down or overloaded.*Details: Overloaded/],
  ];
  for (const [model, re] of cases) {
    await pk(1); await page.fill('#custom1', model);
    await say('case ' + model);
    r = await lastReplies(1);
    assert.equal(r[0].status, 'Failed', model);
    assert.match(r[0].err, re, model);
    assert.ok(await page.$eval('.reply:last-of-type .retry, .reply >> nth=-1', () => true));
    if (model === 'credit') {
      assert.match(await page.textContent('#chip1-btn'), /Out of credit/);
      ok('out of credit: the AI\'s chip says so');
    }
  }
  r = await lastReplies(1); assert.match(r[0].body, /partial/); ok('each failure kind shows a plain reason naming the AI, with details');
  assert.ok(await page.locator('.reply').last().locator('.retry').isVisible()); ok('a failed reply offers Retry');
  await pk(1); await page.fill('#custom1', 'gpt-6-luna'); await say('credit back');
  assert.doesNotMatch(await page.textContent('#chip1-btn'), /Out of credit/);
  ok('the out-of-credit mark clears once a call to that AI succeeds');
  await pk(1); await page.selectOption('#prov1', 'gemini');
  await pk(1); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'freeq');
  await say('free quota');
  r = await lastReplies(1);
  assert.match(r[0].err, /Gemini's free quota for freeq is used up for today\. It resets at midnight US Pacific time: 1600 hrs Singapore/);
  ok('a used-up free quota says so, and when Gemini resets');
  await pk(1); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'nofree');
  await say('not free');
  r = await lastReplies(1);
  assert.match(r[0].err, /nofree is not on Gemini's free tier, so it will not answer until billing is turned on/);
  ok('a model with no free tier (limit 0) says billing is needed, not "used up"');
  await pk(1); await page.selectOption('#prov1', 'openai');
  await pk(1); await page.selectOption('#model1', '__other__');
  await pk(1); await page.fill('#custom1', 'cut'); await say('cut me');
  const cutNote = await page.locator('.reply').last().locator('.notebox').textContent();
  assert.match(cutNote, /Cut off at the length limit/); ok('a reply cut at the length limit says so');

  // chat server unreachable
  await ctx.route('**/fn', (rt) => rt.abort('connectionrefused'));
  await pk(1); await page.fill('#custom1', 'x'); await say('offline');
  r = await lastReplies(1);
  assert.match(r[0].err, /Could not reach the chat server/); ok('no connection to the chat server says so');
  await ctx.unroute('**/fn');
  // Retry after the connection is back
  await page.locator('.reply').last().locator('.retry').click(); await page.waitForTimeout(50); await idle();
  r = await lastReplies(1); assert.equal(r[0].status, ''); assert.match(r[0].body, /heard: offline/); ok('Retry re-sends and succeeds');

  // a reply that starts and then goes silent ends at the page's time limit
  await page.evaluate(() => { window.__t = setTimeout; });
  await pk(1); await page.fill('#custom1', 'hang');
  await page.clock.install();
  await page.fill('#input', 'hang'); await page.press('#input', 'Enter');
  await page.waitForFunction(() => document.querySelector('.reply:last-of-type .body') && [...document.querySelectorAll('.reply')].pop().querySelector('.body').textContent.includes('start'));
  await page.clock.runFor(151_000);
  await idle();
  r = await lastReplies(1); assert.match(r[0].err, /No answer from ChatGPT after 150 s/); ok('a silent AI ends after 150 s with a message');

  // provider without a key: suggested list still offered
  await pk(1); await page.selectOption('#prov1', 'qwen');
  await page.waitForTimeout(200);
  const qopts = await page.$$eval('#model1 option', (os) => os.map((o) => o.value));
  assert.deepEqual(qopts, [...await page.evaluate(() => PROVIDERS.qwen.models), '__more__', '__other__']);
  assert.ok((await page.$$eval('#more1 option', (os) => os.map((o) => o.value))).includes('qwen-plus')); // built-in price list stands in
  assert.match(await page.textContent('#note1'), /No API key is set for Qwen\. Add the secret AC_QWEN_API_KEY/);
  ok('a provider whose key is missing says so beside the picker');
  assert.equal(await page.inputValue('#model1'), 'qwen3.8-flash'); assert.equal(await page.isVisible('#custom1'), false);
  ok('no key for a provider: suggested ids still offered');

  // Ergo on Amazon Bedrock (v0.12.0): its pick, and a plain reason when AWS refuses the model
  await pk(1); await page.selectOption('#prov1', 'amazon');
  await page.waitForTimeout(200);
  assert.equal(await page.inputValue('#model1'), 'global.amazon.ergo-1.0');
  assert.ok((await page.$$eval('#prov1 option', (os) => os.map((o) => o.textContent))).includes('Ergo'));
  await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'noaccess');
  await say('hello Ergo');
  r = await lastReplies(1); assert.match(r[0].err, /AWS would not let this account use noaccess on Amazon Bedrock\. Either an AWS account rule blocks this kind of call/);
  await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'notallowed');
  await say('hello again');
  r = await lastReplies(1); assert.match(r[0].err, /AWS accepted the key but would not run notallowed\. The AWS account needs "Activate advanced features".*for Bedrock cross-Region models such as Ergo/);
  ok('Ergo is in the AI list with its Bedrock id; an AWS refusal or an account not yet cleared says why in plain words');

  // cached input (v0.29.1): 100 at US$1, 4,000 read at 0.03, 900 written at 1.25, 1,000 out at 3
  await page.selectOption('#model1', 'global.amazon.ergo-1.0');
  await say('hello cache');
  assert.match(await page.locator('#log .reply .meta').last().textContent(), /5000 in \(4000 cached\) \/ 1000 out tokens.*US\$0\.0043/);
  if (await page.isHidden('#usage')) await page.click('#usage-btn');
  const ergoRows = await page.$$eval('#usage-table tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)).filter((c) => /ergo/.test(c[1])).map((c) => c.slice(1, 5)));
  assert.deepEqual(ergoRows, [['global.amazon.ergo-1.0', '100', '1,000', '0.0031'], ['global.amazon.ergo-1.0:cache-read', '4,000', '0', '0.0001'], ['global.amazon.ergo-1.0:cache-write', '900', '0', '0.0011']]);
  assert.equal(await page.evaluate(() => { const l = live.amazon; delete live.amazon; const m = moreModels('amazon'); if (l) live.amazon = l; return m.join(); }), 'us.amazon.ergo-1.0', 'price-only ids are never offered as models');
  await page.click('#usage-btn');
  ok('Ergo cached input: counted in the reply, priced at the cache rates, on rows of its own in Usage');

  // Grok 4.7 through Vercel (v0.30.0): an AI of its own, sent as 'grok', filed under 'vercel'
  await pk(1); await page.selectOption('#prov1', 'grok');
  await page.waitForTimeout(200);
  assert.equal(await page.inputValue('#model1'), 'spacexai/grok-4.7');
  assert.deepEqual(await page.$$eval('#think1 option', (os) => os.map((o) => o.value)), ['low', 'medium', 'high', 'xhigh']);
  assert.equal(await page.inputValue('#think1'), 'high');
  assert.deepEqual(await page.evaluate(() => takes('grok', 'spacexai/grok-4.7')), { image: true, pdf: false });
  await say('hello Grok');
  r = await lastReplies(1); assert.equal(r[0].err || '', '');
  const gb = seen.filter((b) => b.model === 'spacexai/grok-4.7').at(-1); assert.deepEqual([gb.provider, gb.thinking], ['grok', 'high']);
  for (const [id, re] of [['spacexai/nocredit', /Vercel says there is no credit left for Grok\. Buy credit in the Vercel dashboard/], ['spacexai/free', /Vercel runs spacexai\/free only on bought credit/], ['spacexai/budget', /The spending budget set in Vercel is used up, so Vercel stopped Grok/]]) {
    await page.selectOption('#model1', '__other__'); await page.fill('#custom1', id);
    await say('hello ' + id);
    r = await lastReplies(1); assert.match(r[0].err, re);
  }
  await page.selectOption('#model1', 'spacexai/grok-4.7');
  // month rows and saved prices come back as 'vercel': shown under Grok; the Ergo via Vercel rows from
  // before v0.55.0 keep their name and price
  const split = await page.evaluate(() => {
    const keep = month; month = [{ who: 'Gary', provider: 'vercel', model: 'spacexai/grok-4.7', tokens_in: 1e6, tokens_out: 1e6, estimated_calls: 0 }, { who: 'Gary', provider: 'vercel', model: 'spacexai/grok-4.7:cache-read', tokens_in: 1e6, tokens_out: 0, estimated_calls: 0 }, { who: 'Gary', provider: 'vercel', model: 'amazon/ergo-1.0', tokens_in: 1e6, tokens_out: 0, estimated_calls: 0 }];
    renderUsage();
    const rows = [...document.querySelectorAll('#usage-table tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent)).filter((c) => /grok-4|^amazon\//.test(c[1])).map((c) => [c[0], c[1], c[7]]);
    month = keep; renderUsage();
    return { rows, db: [toDb('grok'), toDb('vercel'), toDb('gemini')] };
  });
  assert.deepEqual(split, { rows: [['Grok', 'spacexai/grok-4.7', '8.00'], ['Grok', 'spacexai/grok-4.7:cache-read', '0.5000'], ['Ergo via Vercel', 'amazon/ergo-1.0', '0.9000']], db: ['vercel', 'vercel', 'gemini'] });
  ok('Grok is in the AI list with its Thinking levels; no credit, free tier and budget say what to do at Vercel; its usage shows apart from the earlier Ergo via Vercel');

  // Ergo via Vercel is gone (Gary, 30/12/26): not in a list, and a tab that had it picked gets Ergo
  assert.deepEqual(await page.$$eval('#prov1 option', (os) => os.map((o) => o.value)), ['anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon', 'grok']);
  assert.ok(!(await page.evaluate(() => priceRows().some((x) => x.model === 'amazon/ergo-1.0'))), 'no price to edit for it');
  assert.deepEqual(await page.evaluate(() => { const m = gSanitize({ members: [{ id: 'v', name: 'Ergo via Vercel', prov: 'vercel', model: 'amazon/ergo-1.0' }, { id: 'w', name: 'Sceptic', prov: 'vercel', model: 'amazon/ergo-1.0', persona: 'p' }] }).members; return [nowProv('vercel'), nowProv('grok'), m.map((x) => [x.name, x.prov, x.model, x.persona])]; }),
    ['amazon', 'grok', [['Ergo', 'amazon', 'global.amazon.ergo-1.0', ''], ['Sceptic', 'amazon', 'global.amazon.ergo-1.0', 'p']]]);
  ok('Ergo via Vercel is out of every list; a tab that still has it picked gets Ergo, by Amazon');

  // DeepSeek warns wherever it is picked (Gary, 30/12/26), and only there
  const WARN = /^DeepSeek stores what you send in China, sets no time limit on keeping it, and may train its AI on it\. .*Leave out anything private\. Who keeps what\.$/;
  assert.equal(await page.isVisible('#privwarn1'), false);
  await page.selectOption('#prov1', 'deepseek');
  assert.match(await page.innerText('#privwarn1'), WARN);
  assert.match(await page.getAttribute('#privwarn1 a', 'href'), /#privacy-who-keeps-what$/);
  await page.selectOption('#prov1', 'grok'); assert.equal(await page.isVisible('#privwarn1'), false);
  if (await page.locator('#add2').isVisible()) await page.click('#add2');
  await pk(2); await page.selectOption('#prov2', 'deepseek'); assert.match(await page.innerText('#privwarn2'), WARN);
  await page.selectOption('#prov2', 'anthropic'); assert.equal(await page.isVisible('#privwarn2'), false);
  const gw = await page.evaluate(() => { const keep = JSON.stringify(gs), was = [gsOpen, gOpenId]; const out = [];
    gsOpen = true; gOpenId = gs.members[0].id; renderSetup();
    const pick = (v) => { const f = document.querySelector('.f-prov'); f.value = v; f.dispatchEvent(new Event('change')); const w = document.querySelector('.gs-open-mem .privwarn'); out.push([w.hidden, w.textContent]); };
    pick('deepseek'); pick('qwen');
    gs = JSON.parse(keep); [gsOpen, gOpenId] = was; gSave(); return out; });
  assert.equal(gw[0][0], false); assert.match(gw[0][1], WARN); assert.deepEqual(gw[1], [true, '']);
  ok('DeepSeek warns where it is picked: AI 1, AI 2 and a group member; no other AI does');

  // attachments: files, photos, camera (Gary, 03/12/26)
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', 'claude-haiku-5-5');
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await page.setInputFiles('#pick-photo', { name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await page.setInputFiles('#pick-file', [
    { name: 'spec.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('secret notes line') },
  ]);
  await page.waitForFunction(() => document.querySelectorAll('#tray .att').length === 3);
  ok('photo, PDF and text file show in the tray before sending');
  await page.setInputFiles('#pick-file', { name: 'report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK') });
  await page.waitForFunction(() => /Cannot attach report\.docx/.test(document.getElementById('attach-note').textContent));
  assert.equal(await page.locator('#tray .att').count(), 3);
  ok('a Word file is refused with a plain reason');
  await say('what is in these?');
  let att = seen.filter((b) => b.messages).at(-1).messages.at(-1).content;
  assert.equal(att[0].type, 'text'); assert.match(att[0].text, /^what is in these\?\n\n\[File notes\.txt\]\nsecret notes line\n\[End of notes\.txt\]$/);
  assert.deepEqual(att.slice(1), [{ type: 'image', mime: 'image/png', data: PNG }, { type: 'pdf', name: 'spec.pdf', data: Buffer.from('%PDF-1.4 test').toString('base64') }]);
  assert.equal(await page.locator('#tray .att').count(), 0);
  assert.equal(await page.locator('.turn-user').last().locator('img').count(), 1);
  assert.match(await page.locator('.turn-user').last().textContent(), /spec\.pdf.*notes\.txt.*what is in these/);
  ok('Claude gets the photo and PDF as parts and the text file inline; the message shows them');
  // v0.54.0: Copy on what you sent takes your text alone; a refused copy says so, on every Copy button
  await page.evaluate(() => { window.__copied = null; window.__real = navigator.clipboard.writeText; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  const mine = page.locator('.turn-user').last();
  await mine.locator('.ucopy').click();
  assert.equal(await page.evaluate(() => window.__copied), 'what is in these?');
  assert.equal(await mine.locator('.ucopy').textContent(), 'Copied');
  const twoLines = '  **Bold** <b>tag</b>\n\n- line *two*  ';
  await say(twoLines); await page.locator('.turn-user').last().locator('.ucopy').click();
  assert.equal(await page.evaluate(() => window.__copied), twoLines.trim());
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  for (const [box, btn] of [['.turn-user', '.ucopy'], ['.reply', '.copy']]) {
    const b = page.locator(box).last();
    await b.locator(btn).click(); await b.locator(btn).click();
    assert.equal(await b.locator(btn).textContent(), 'Not copied');
    assert.equal(await b.locator('.copy-note').count(), 1);
    assert.match(await b.locator('.copy-note').textContent(), /blocked the copy/);
  }
  await page.evaluate(() => { navigator.clipboard.writeText = async () => {}; });
  for (const [box, btn] of [['.turn-user', '.ucopy'], ['.reply', '.copy']]) await page.locator(box).last().locator(btn).click();
  assert.equal(await page.locator('.copy-note').count(), 0);
  await page.waitForFunction(() => [...document.querySelectorAll('.ucopy, .copy')].every((b) => b.textContent === 'Copy'));
  assert.equal(await page.evaluate(() => { addUserBubble('', [{ name: 'alone.pdf' }], Date.now()); const d = $('log').lastChild; d.remove(); return d.querySelectorAll('button').length; }), 0);
  await page.evaluate(() => { navigator.clipboard.writeText = window.__real; });
  ok('Copy on your own message takes its exact text; a blocked copy says so; a message with only a file has no Copy');
  await pk(1); await page.selectOption('#prov1', 'deepseek'); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'deepseek-v4-pro');
  await page.setInputFiles('#pick-photo', { name: 'dot2.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await page.waitForFunction(() => /DeepSeek cannot see dot2\.png; it will get your text only/.test(document.getElementById('attach-note').textContent));
  ok('before sending, the page warns that DeepSeek cannot see the photo');
  await say('and this one?');
  const ds = seen.filter((b) => b.messages).at(-1).messages;
  assert.ok(ds.every((m) => typeof m.content === 'string'), 'DeepSeek gets text only');
  assert.match(ds.at(-1).content, /\[Gary attached dot2\.png \(photo\), which you cannot see here\.\]/);
  const first = ds.find((m) => m.content.startsWith('what is in these?'));
  assert.ok(first && /\[Gary attached dot\.png \(photo\)/.test(first.content) && /\[Gary attached spec\.pdf \(PDF\)/.test(first.content) && /\[File notes\.txt\]\nsecret notes line/.test(first.content), 'earlier turn: text file kept, photo and PDF named');
  assert.match(await page.locator('.reply').last().locator('.notebox').textContent(), /DeepSeek cannot see dot2\.png, so it got your text only/);
  ok('DeepSeek gets text only, told what it cannot see, and the reply says so');
  await pk(1); await page.fill('#custom1', 'deepseek-flash');
  await page.setInputFiles('#pick-photo', { name: 'dot3.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await page.waitForFunction(() => document.querySelectorAll('#tray .att').length === 1);
  assert.ok(!/DeepSeek cannot see/.test(await page.textContent('#attach-note')));
  await say('flash look');
  const fl = seen.filter((b) => b.messages).at(-1);
  assert.equal(fl.model, 'deepseek-flash');
  assert.deepEqual(fl.messages.at(-1).content.at(-1), { type: 'image', mime: 'image/png', data: PNG });
  const earlier = fl.messages.find((m) => Array.isArray(m.content) && m.content[0].text.startsWith('and this one?'));
  assert.deepEqual(earlier.content.slice(1), [{ type: 'image', mime: 'image/png', data: PNG }]);
  assert.ok(fl.messages.some((m) => Array.isArray(m.content) && /\[Gary attached spec\.pdf \(PDF\), which you cannot see here/.test(m.content[0].text)));
  ok('deepseek-flash gets photos, earlier ones too; PDFs stay named only');
  await page.click('#att-cam');
  await page.waitForFunction(() => /No camera found/.test(document.getElementById('attach-note').textContent));
  ok('Camera with no webcam says so plainly');
  // paste a screenshot into the message box (v0.15.0, Gary 07/12/26)
  const paste = (png, text) => page.$eval('#input', (el, [png, text]) => {
    const dt = new DataTransfer();
    if (text) dt.setData('text/plain', text);
    if (png) dt.items.add(new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    el.dispatchEvent(ev); return ev.defaultPrevented;
  }, [png, text]);
  assert.equal(await paste(PNG, ''), true);
  await page.waitForFunction(() => document.querySelectorAll('#tray .att').length === 1);
  assert.match(await page.textContent('#tray .att .nm'), /^pasted-\d{6}\.png$/);
  assert.equal(await paste(PNG, 'copied cells'), false);
  assert.equal(await paste(null, 'plain text'), false);
  assert.equal(await page.locator('#tray .att').count(), 1);
  ok('Ctrl+V of a screenshot attaches it as a photo; a paste that holds text is left to paste the text');
  await say('pasted shot');
  assert.deepEqual(seen.filter((b) => b.messages).at(-1).messages.at(-1).content.at(-1), { type: 'image', mime: 'image/png', data: PNG });
  ok('the pasted screenshot is sent as a picture');
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', 'claude-haiku-5-5');

  // context: typed and from a .md file, sent before the chat to every AI (Gary, 03/12/26)
  await page.click('#ctx-btn');
  await page.fill('#ctx-text', 'Be brief.');
  await page.setInputFiles('#ctx-file', { name: 'rules.md', mimeType: 'text/markdown', buffer: Buffer.from('# Rules\nSI units.') });
  await page.waitForFunction(() => /Loaded rules\.md/.test(document.getElementById('ctx-note').textContent));
  assert.equal(await page.inputValue('#ctx-text'), 'Be brief.\n\n# Rules\nSI units.');
  assert.equal(await page.textContent('#ctx-btn'), 'Instructions · on');
  assert.ok(await page.isVisible('#ctx-strip'));
  assert.equal(await page.textContent('#ctx-strip .strip-text'), 'Be brief.');
  ok('Instructions: the button says on, and one line shows at the top of the chat');
  await say('with context');
  assert.ok(seen.filter((b) => b.messages).at(-1).system.startsWith('Context from Gary for this chat:\n\nBe brief.\n\n# Rules\nSI units.\n\n'));
  ok('context typed and loaded from a .md file reaches the AI as its system text');

  // Save chat: the whole chat as a .md download, made in the browser
  await page.click('#save');
  assert.ok(await page.isVisible('#savemenu')); assert.equal((await page.textContent('#savemenu')).replace(/\s+/g, ' ').trim(), 'Markdown (.md) PDF');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.equal(await page.isVisible('#savemenu'), false);
  assert.match(dl.suggestedFilename(), /^aichat-\d{4}-\d{2}-\d{2}-\d{4}\.md$/);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  assert.match(saved, /^# AI chat, \d{2}\/\d{2}\/\d{2} \d{4} hrs\n\n## Instructions\n\nBe brief\.\n\n# Rules\nSI units\.\n\n## Chat\n/);
  assert.match(saved, /### Gary · \d{2}\/\d{2}\/\d{2} \d{4} hrs\n\n_Attached: dot\.png, spec\.pdf, notes\.txt_\n\nwhat is in these\?/);
  assert.match(saved, /### DeepSeek \(deepseek-v4-pro\) · [^\n]+\n\n[^\n]+\n\n_DeepSeek cannot see dot2\.png, so it got your text only\._/);
  assert.match(saved, /_Failed: /);
  ok('Save chat downloads the whole chat as Markdown, with context, attachments named and failures noted');

  // files the AI writes: a fenced block labelled with a file name becomes a file card
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'filer');
  await say('write me a plan file');
  const cards = await page.$$eval('.reply:last-of-type .filecard, .reply .filecard', (els) => els.map((c) => ({ name: c.dataset.file, size: c.querySelector('.file-size').textContent, code: c.querySelector('code').textContent })));
  assert.equal(cards.length, 1); assert.equal(cards[0].name, 'notes.md'); assert.equal(cards[0].code, '# Plan\n\n- step <one> & two');
  assert.match(cards[0].size, /^\d+ B$/);
  const lastReply = page.locator('.reply').last();
  assert.equal(await lastReply.locator('pre code').count(), 2, 'the python example stays an ordinary code block');
  const [fdl] = await Promise.all([page.waitForEvent('download'), lastReply.locator('.file-dl').click()]);
  assert.equal(fdl.suggestedFilename(), 'notes.md');
  assert.equal(fs.readFileSync(await fdl.path(), 'utf8'), '# Plan\n\n- step <one> & two\n');
  ok('a file the AI writes shows as a file card and downloads with its own name and exact text');
  const [rdl] = await Promise.all([page.waitForEvent('download'), lastReply.locator('.savemd').click()]);
  assert.match(rdl.suggestedFilename(), /^claude-\d{4}-\d{2}-\d{2}-\d{4}\.md$/);
  assert.match(fs.readFileSync(await rdl.path(), 'utf8'), /^Here it is\.\n\n```notes\.md\n# Plan/);
  ok('Save .md on a reply downloads that reply as Markdown');
  const fn = await page.evaluate(() => ['notes.md', 'python', 'python report.py', 'md title="a b.md"', 'title="plan.md"', 'docs/x.csv', 'c++', 'python3.11', '1.5'].map(fileNameOf));
  assert.deepEqual(fn, ['notes.md', null, 'report.py', 'a b.md', 'plan.md', 'x.csv', null, null, null]);
  ok('file names are read from the block label, ordinary language labels are not');

  // v0.10.0: nothing paid for is dropped. An image shows as a card with Download, reasoning
  // folds under the reply, and a part the page cannot show is named as billed.
  await pk(1); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'painter');
  await say('draw a flask');
  const pr = page.locator('.reply').last();
  assert.match(await pr.locator('.body').textContent(), /Here is your flask\./);
  assert.equal(await pr.locator('.imgcard').count(), 1);
  const iname = await pr.locator('.imgcard .file-name').textContent();
  assert.match(iname, /^claude-\d{4}-\d{2}-\d{2}-\d{4}-image-1\.png$/);
  assert.equal(await pr.locator('.imgcard .file-size').textContent(), (PAINT.length / 1024).toFixed(1) + ' kB');
  await page.waitForFunction(() => { const i = [...document.querySelectorAll('.reply .imgcard img')].pop(); return i && i.complete && i.naturalWidth === 160; });
  assert.match(await pr.locator('.imgcard img').getAttribute('src'), /^blob:/);
  const [idl] = await Promise.all([page.waitForEvent('download'), pr.locator('.img-dl').click()]);
  assert.equal(idl.suggestedFilename(), iname);
  assert.ok(fs.readFileSync(await idl.path()).equals(PAINT), 'the downloaded image is the bytes the model sent');
  assert.equal(await pr.locator('details.think').getAttribute('open'), null);
  assert.equal(await pr.locator('.think summary').textContent(), 'Reasoning (billed as output)');
  assert.equal((await pr.locator('.think-text').textContent()).trim(), 'Sketching a round-bottom flask.');
  assert.equal(await pr.locator('.think-text strong').textContent(), 'Sketching', 'reasoning Markdown is rendered, not shown as asterisks');
  assert.equal(await pr.locator(':scope > .notebox').textContent(), 'This reply also returned executable code, which the page cannot show. It was billed.');
  assert.match(await pr.locator('.meta').textContent(), /12 in \/ 1400 out tokens/);
  await pr.locator('.think summary').click();
  await pr.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-image-reply.png') });
  ok('an image reply shows the picture with Download (the exact bytes), reasoning folded, and a billed notice for what it cannot show');
  await say('make it blue');
  const asked = seen.filter((b) => b.model === 'painter').at(-1).messages;
  assert.equal(asked.at(-2).role, 'assistant');
  assert.equal(asked.at(-2).content, `Here is your flask.\n\n[An image made in this reply: ${iname}]`);
  ok('the AI is told which images it made earlier (the images are not sent back)');
  await pk(1); await page.fill('#custom1', 'painter0');
  await say('just the picture');
  const p0 = page.locator('.reply').last();
  assert.equal(await p0.locator('.errbox').isHidden(), true);
  assert.equal(await p0.locator('.imgcard').count(), 1);
  assert.match(await p0.locator('.imgcard .file-name').textContent(), /-image-3\.jpg$/);
  ok('a reply that is only an image is not an empty reply');
  // Download chat: the .md names the images and keeps the reasoning; the PDF has them in it
  await page.click('#save');
  const [idl2] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  const imd = fs.readFileSync(await idl2.path(), 'utf8');
  assert.ok(imd.includes(`<details><summary>Reasoning</summary>\n\n**Sketching** a round-bottom flask.\n\n</details>\n\nHere is your flask.\n\n_Images: ${iname} (each has its own Download button)_`));
  assert.ok(imd.includes('_This reply also returned executable code, which the page cannot show. It was billed._'));
  ok('Download chat (.md) names the images, keeps the reasoning and the billed notice');
  await page.evaluate(() => {
    window.acPrint = (w, d) => {
      const imgs = [...d.images].map((i) => { const c = d.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); return { w: i.naturalWidth, data: c.toDataURL('image/png') }; });
      const html = d.documentElement.outerHTML;
      let k = 0;
      window.__printed = { title: document.title, frameTitle: d.title, imgs, html, flat: html.replace(/src="blob:[^"]+"/g, () => `src="${imgs[k++].data}"`) };
    };
  });
  await page.click('#save'); await page.click('#save-pdf');
  const pd = await (await page.waitForFunction(() => window.__printed)).jsonValue();
  assert.match(pd.title, /^aichat-\d{4}-\d{2}-\d{2}-\d{4}$/); assert.equal(pd.frameTitle, pd.title);
  assert.notEqual(await page.title(), pd.title, 'the page title comes back after printing');
  assert.ok(pd.imgs.length >= 3 && pd.imgs.every((i) => i.w > 0), 'every image in the print copy loaded');
  assert.match(pd.html, /<h1>AI chat<\/h1>/);
  assert.match(pd.html, /<b>Instructions<\/b>Be brief\./);
  assert.match(pd.html, /<span class="tile" style="background:#A9572F;color:#FFFFFF">C<\/span>Claude <span class="meta">painter/);
  assert.ok(pd.html.includes(`<figcaption>${iname}</figcaption>`));
  assert.match(pd.html, /<div class="think"><b>Reasoning<\/b><p><strong>Sketching<\/strong> a round-bottom flask\.<\/p>\s*<\/div><div class="text"><p>Here is your flask\.<\/p>/);
  assert.match(pd.html, /class="note">This reply also returned executable code/);
  assert.doesNotMatch(pd.html, /\u2014/);
  await page.waitForFunction(() => !document.querySelector('.printframe'));
  const pdfPage = await browser.newPage();
  await pdfPage.setContent(pd.flat, { waitUntil: 'load' });
  await pdfPage.pdf({ path: path.join(process.env.SHOTS || '/tmp', 'ac-chat-sample.pdf'), format: 'A4', printBackground: true });
  await pdfPage.close();
  await page.evaluate(() => { delete window.__printed; });
  ok('Download chat (PDF) prints a laid-out copy with AI names, colours, reasoning and images, named like the .md');
  await pk(1); await page.selectOption('#model1', 'claude-haiku-5-5');

  // nothing about the chat stored in the browser
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  assert.ok(!/hello one|both of you|discuss X|heard|iVBORw0|secret notes|spec\.pdf|Be brief|step <one>/.test(stored), 'chat text in storage');
  ok('no chat text in localStorage or sessionStorage');

  // new chat clears
  await page.click('#newchat');
  assert.equal(await page.$$eval('.reply', (e) => e.length), 0);
  ok('New chat clears the screen');

  // carry on from an earlier download (v0.16.0): an aichat .md attached to a message is folded into Download chat
  await page.evaluate(() => { document.getElementById('ctx-text').value = ''; document.getElementById('ctx-text').dispatchEvent(new Event('input')); });
  const EARLIER = '# AI chat, 08/12/26 1645 hrs\n\n## Chat\n\n### Gary · 08/12/26 1619 hrs\n\nhow do I marinate pork\n\n### ChatGPT (gpt-6.2-sol) · 08/12/26 1619 hrs\n\nSoy, *sugar* and cornstarch.\n';
  await page.setInputFiles('#pick-file', [
    { name: 'aichat-2026-12-08-1645.md', mimeType: 'text/markdown', buffer: Buffer.from(EARLIER) },
    { name: 'plain.md', mimeType: 'text/markdown', buffer: Buffer.from('# Not a chat\n\n## Chat\n\nnot folded') },
  ]);
  await say('context is attached. add rice?');
  const [cdl] = await Promise.all([page.waitForEvent('download'), page.click('#save').then(() => page.click('#save-md'))]);
  const cont = fs.readFileSync(await cdl.path(), 'utf8');
  assert.match(cont, /^# AI chat, \d{2}\/\d{2}\/\d{2} \d{4} hrs\n\n## Chat\n\n### Gary · 08\/12\/26 1619 hrs\n\nhow do I marinate pork\n\n### ChatGPT \(gpt-6\.2-sol\) · 08\/12\/26 1619 hrs\n\nSoy, \*sugar\* and cornstarch\.\n\n### Gary · \d{2}\/\d{2}\/\d{2} \d{4} hrs\n\n_Attached: aichat-2026-12-08-1645\.md, plain\.md_\n\ncontext is attached\. add rice\?\n/);
  assert.equal(cont.match(/^# AI chat/gm).length, 1, 'one title'); assert.equal(cont.match(/^## Chat/gm).length, 1, 'one Chat heading');
  assert.ok(!cont.includes('not folded'), 'a .md that is not an aichat download is only named');
  assert.ok(!cont.includes('08/12/26 1645 hrs'), 'the earlier title line is replaced');
  // the same file attached again later adds nothing twice
  await page.setInputFiles('#pick-file', { name: 'again.md', mimeType: 'text/markdown', buffer: Buffer.from(EARLIER) });
  await say('again');
  const [cdl2] = await Promise.all([page.waitForEvent('download'), page.click('#save').then(() => page.click('#save-md'))]);
  assert.equal(fs.readFileSync(await cdl2.path(), 'utf8').match(/how do I marinate pork/g).length, 1);
  // the PDF carries the earlier chat too
  const pdfHtml = await page.evaluate(() => chatPdfHtml());
  assert.match(pdfHtml, /Earlier chat, from aichat-2026-12-08-1645\.md[\s\S]*<em>sugar<\/em>[\s\S]*This chat[\s\S]*add rice\?/);
  ok('an attached aichat download is folded into Download chat (.md and PDF): earlier text first, one title, then this chat');
  await page.click('#newchat');

  // switching AI mid chat: the new AI is told which earlier replies another AI wrote (Gary, 03/12/26)
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', 'claude-haiku-5-5');
  await say('first question');
  await pk(1); await page.selectOption('#prov1', 'openai'); await page.selectOption('#model1', 'gpt-6-luna');
  await say('second question');
  let sw = seen.filter((b) => b.messages).at(-1);
  assert.deepEqual(sw.messages.map((m) => m.role), ['user', 'user', 'user']);
  assert.match(sw.messages[1].content, /^\[Claude, claude-haiku-5-5\]: /);
  assert.match(sw.system || '', /switched AIs/);
  await pk(1); await page.selectOption('#model1', 'gpt-6-luna'); await say('third question');
  sw = seen.filter((b) => b.messages).at(-1);
  assert.deepEqual(sw.messages.map((m) => m.role), ['user', 'user', 'user', 'assistant', 'user']);
  ok('after a switch of AI, earlier replies by another AI are labelled, own replies stay its own');
  await pk(1); await page.selectOption('#model1', '__more__'); await page.selectOption('#more1', 'gpt-5.5'); await say('old model');
  assert.match(await page.locator('#more1 option[value="gpt-5.5"]').textContent(), /\(not available\)/);
  ok('a model that answers not found is marked not available in the picker');
  await page.click('#newchat');


  // ---------- Nano Banana 3 image options (v0.22.0): size, shape, transparent background ----------
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', 'gemini-4-hydrogen');
  assert.equal(await page.isVisible('#imgbar'), false, 'no image options for a chat model');
  await pk(1); await page.selectOption('#model1', 'gemini-nano-banana-3');
  await page.waitForSelector('#imgbar:not([hidden])');
  assert.match(await page.textContent('#img-text'), /^Images from Gemini: 1K is about 1,120 tokens an image \(~US\$0\.0336\), plus any thinking and text at the lower text rate\.$/);
  assert.deepEqual(await page.$$eval('#img-size option', (os) => os.map((o) => o.textContent)), ['1K', '2K', '4K', '8K']);
  assert.equal(await page.$eval('#img-aspect option', (o) => o.textContent), 'Auto');
  let ib0 = seen.length;
  await say('a flask');
  assert.equal(seen.slice(ib0).filter((b) => b.messages).at(-1).image, undefined, 'defaults send nothing');
  await page.selectOption('#img-size', '4K'); await page.selectOption('#img-aspect', '16:9'); await page.check('#img-clear');
  assert.match(await page.textContent('#img-text'), /4K is about 3,780 tokens an image \(~US\$0\.1134\)/);
  ib0 = seen.length;
  await say('a flask, wide');
  assert.deepEqual(seen.slice(ib0).filter((b) => b.messages).at(-1).image, { size: '4K', aspect: '16:9', transparent: true });
  await page.locator('#app').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-image-options.png') });
  await pk(1); await page.selectOption('#model1', 'gemini-4-hydrogen');
  assert.equal(await page.isVisible('#imgbar'), false);
  await page.click('#newchat');
  assert.equal(await page.evaluate(() => usd(costU('gemini-nano-banana-3', { in: 110, out: 2244, img: 1680 }))), '0.0548');
  assert.equal(await page.evaluate(() => usd(costU('gemini-nano-banana-3', { in: 110, out: 2244 }))), '0.0675');
  ok('an image reply that names its image tokens prices its thinking and text at the text rate');
  ok('Nano Banana 3 shows Size, Shape and Transparent background with the cost of an image; only changed options are sent');

  // ---------- Gemini Omni videos (v0.23.0) ----------
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', 'gemini-4-hydrogen');
  assert.equal(await page.isVisible('#vgenbar'), false, 'no video options for a chat model');
  await pk(1); await page.selectOption('#model1', 'gemini-omni-1.2-flash');
  await page.waitForSelector('#vgenbar:not([hidden])');
  assert.match(await page.textContent('#vgen-text'), /^Videos from Gemini: 8 s at 720p is about 46,336 tokens \(~US\$0\.5560\) a video, with sound\./);
  await page.selectOption('#vgen-secs', '5'); await page.selectOption('#vgen-res', '360p'); await page.selectOption('#vgen-aspect', '9:16');
  assert.match(await page.textContent('#vgen-text'), /5 s at 360p is about 9,655 tokens \(~US\$0\.1159\)/);
  let vb0 = seen.length;
  await say('a cat on a windowsill');
  await page.waitForSelector('.vidcard video');
  const vcalls = seen.slice(vb0).filter((b) => b.model === 'gemini-omni-1.2-flash');
  assert.deepEqual(vcalls[0].vid, { secs: 5, res: '360p', aspect: '9:16' });
  assert.equal(vcalls[0].system, undefined); assert.equal(vcalls[0].prev, undefined);
  assert.deepEqual(vcalls[1], { provider: 'gemini', model: 'gemini-omni-1.2-flash', job: 'v1_7', vid: { secs: 5, res: '360p', aspect: '9:16' } });
  assert.match(await page.locator('.vidcard .file-name').last().textContent(), /-video-\d+\.mp4$/);
  assert.ok(await page.locator('#log details.think').count() > 0, 'the thinking is shown, folded');
  vb0 = seen.length;
  await say('make it night');
  assert.equal(seen.slice(vb0).find((b) => b.messages).prev, 'v1_7', 'a follow-up edits the last video');
  await page.locator('#app').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-omni-video.png') });
  assert.equal(await page.evaluate(() => usd(costU('gemini-omni-1.2-flash', { in: 12, out: 46636, img: 46336 }))), '0.5588');
  await pk(1); await page.selectOption('#model1', 'gemini-4-hydrogen');
  assert.equal(await page.isVisible('#vgenbar'), false);
  // v0.56.0: the connection breaks while the video is on its way: asked for again, counted once
  await pk(1); await page.selectOption('#model1', 'gemini-omni-1.2-flash');
  vb0 = seen.length; await say('break off');
  assert.deepEqual(seen.slice(vb0).map((b) => [!!b.job, !!b.billed]), [[false, false], [true, false], [true, true]]);
  assert.equal(await page.locator('.reply').last().locator('.vidcard video').count(), 1);
  assert.match(await page.locator('.reply').last().locator('.meta').textContent(), /12 in \/ 46636 out tokens/);
  await pk(1); await page.selectOption('#model1', 'gemini-4-hydrogen');
  ok('a video that breaks off on its way is fetched again, not made again');
  await page.click('#newchat');
  ok('Gemini Omni: video options with the cost, a job handed back is called again, the video shows with Download, a follow-up edits it');

  // ---------- a ChatGPT reply longer than one call (v0.53.0) ----------
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  const chatgpt = async (id) => { await pk(1); await page.selectOption('#prov1', 'openai'); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', id); await page.press('#custom1', 'Tab'); };
  await chatgpt('bglong');
  let bg0 = seen.length;
  await say('a very long answer, please');
  const bgs = () => seen.slice(bg0).filter((b) => /^bg/.test(b.model));
  assert.equal(bgs()[0].carry, true); assert.ok(bgs()[0].messages);
  assert.deepEqual(bgs().slice(1).map((b) => [Object.keys(b).sort().join(), b.carry.after]), [['carry,model,overlap,provider', 5], ['carry,model,overlap,provider', 9]]);
  let br = (await lastReplies(1))[0];
  assert.match(br.body, /One two three four\./); assert.equal(br.status, ''); assert.equal(br.err, '');
  assert.match(await page.locator('.reply').last().locator('.meta').textContent(), /156 in \/ 9000 out tokens/);
  ok('a ChatGPT reply longer than one call joins up on one card, with one cost');
  await chatgpt('bghang'); bg0 = seen.length;
  await page.fill('#input', 'stop me'); await page.press('#input', 'Enter');
  await page.waitForFunction(() => /Still writing/.test([...document.querySelectorAll('.reply')].pop().querySelector('.status').textContent));
  await page.evaluate(() => { for (const x of running) x.ctl.abort(); }); await idle(); await page.waitForTimeout(50);
  br = (await lastReplies(1))[0]; assert.match(br.body, /One two three/); assert.equal(br.status, 'Stopped');
  assert.deepEqual(bgs().at(-1), { provider: 'openai', model: 'bghang', carry: { id: 'resp_9' }, cancel: true });
  await chatgpt('bglost'); await say('gone');
  br = (await lastReplies(1))[0]; assert.match(br.body, /One two/); assert.match(br.err, /ChatGPT no longer had the rest of this reply/);
  await chatgpt('bgever'); bg0 = seen.length;
  await page.evaluate(() => { const real = performance.now.bind(performance); let k = 0; window.__now = performance.now; performance.now = () => real() + (k++ > 1 ? 2_701_000 : 0); });
  await say('for ever');
  await page.evaluate(() => { performance.now = window.__now; }); await page.waitForTimeout(50);
  br = (await lastReplies(1))[0]; assert.match(br.body, /One two/); assert.match(br.err, /still writing after 45 minutes, so aichat stopped it/);
  assert.equal(bgs().filter((b) => b.cancel).length, 1); assert.equal(bgs().length, 2, 'asked once, stopped once');
  ok('Stop, a lost reply and 45 minutes each end a long reply, keep what arrived and stop it at OpenAI');
  // v0.56.0: the next call opens while the first still streams; each piece shows once, and the notice says it is long
  const saw = await page.evaluate(() => { window.__long = []; new MutationObserver(() => { const n = [...document.querySelectorAll('.reply')].pop(); const t = n && n.querySelector('.reply > .notebox, .notebox'); if (t && t.textContent) window.__long.push(t.textContent); }).observe(document.getElementById('log'), { subtree: true, childList: true, characterData: true }); });
  await chatgpt('bglap'); bg0 = seen.length; lapEnds.length = 0;
  await say('overlap');
  br = (await lastReplies(1))[0]; assert.match(br.body, /One two three four\.\s*Five\.\s*$/); assert.equal(br.status, ''); assert.equal(br.err, '');
  assert.equal(await page.evaluate(() => log.at(-1).text), 'One two three four.\n\nFive.');
  assert.equal(await page.evaluate(() => log.at(-1).think), 'Think\n\nMore');
  assert.match(await page.locator('.reply').last().locator('.meta').textContent(), /156 in \/ 9000 out tokens/);
  assert.equal(bgs().length, 2); assert.equal(bgs()[0].overlap, true); assert.equal(bgs()[1].carry.after, 3);
  assert.deepEqual(lapEnds, [], 'the reply is shown before the second call has caught up');
  await page.waitForTimeout(500); assert.deepEqual(lapEnds, ['read to the end'], 'and that call is read to its end, so the usage is recorded');
  const notes = await page.evaluate(() => window.__long);
  assert.ok(notes.some((t) => /^Long reply, still being written\. The longer it gets, the more it costs\. Stop ends it\.$/.test(t)), JSON.stringify(notes));
  assert.equal(await page.locator('.reply').last().locator('.notebox').first().isVisible(), false, 'the notice goes when the reply is done');
  assert.equal(await page.evaluate(() => longText('gpt-6.3-astra', 4000, 40000, 9000, 'Stop ends it.')), `Long reply, still being written. The longer it gets, the more it costs: at least about US$${await page.evaluate(() => usd(costOf('gpt-6.3-astra', 1000, 10000)))} so far. Stop ends it. No new text for 9 s: waiting for OpenAI.`);
  ok('a long reply opens its next call early, shows each piece once and says that it is long, with its cost so far');
  await chatgpt('bgdrop'); bg0 = seen.length;
  await say('drop me');
  assert.equal(await page.evaluate(() => log.at(-1).text), 'One two three four.'); assert.equal((await lastReplies(1))[0].err, '');
  assert.deepEqual(bgs().map((b) => b.carry === true || b.carry.after), [true, 3, 3]); assert.equal(bgs().filter((b) => b.cancel).length, 0);
  ok('a next call that breaks off is opened again from the same place, not paid twice');
  assert.deepEqual(await page.evaluate(() => [carries('openai', 4000), carries('openai', 8000), carries('anthropic', 8000)]), [false, true, false]);

  // ---------- a Gemini reply longer than one call (v0.57.0) ----------
  const gem = async (id) => { await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', id); await page.press('#custom1', 'Tab'); };
  const hops = () => seen.slice(bg0).filter((b) => /^gemini-4-hop/.test(b.model));
  const hcard = () => page.locator('.reply').last();
  const foot = async () => ({ note: await hcard().locator('.notebox').last().textContent(), goon: await hcard().locator('.goon').isVisible(), retry: await hcard().locator('.retry').isVisible(), meta: await hcard().locator('.meta').textContent() });
  await gem('gemini-4-hoplong'); bg0 = seen.length;
  await say('a hard one');
  assert.deepEqual(hops().map((b) => [b.hops, b.max_tokens, b.hop && b.hop.token, b.hop && b.hop.used]), [[true, 32000, undefined, undefined], [true, 32000, 'A', 8000], [true, 32000, 'B', 22000]]);
  assert.deepEqual(hops()[1].messages, hops()[0].messages);
  assert.deepEqual(await page.evaluate(() => { const e = log.at(-1); return [e.text, e.think, e.usage, e.error, e.note, e.cont]; }), ['The answer.', 'Think 1. Think 2. ', { in: 30300, out: 22500, cread: 30000 }, '', '', null]);
  let ft = await foot(); assert.equal(ft.goon, false); assert.equal(ft.retry, false);
  assert.ok((await page.evaluate(() => window.__long)).some((t) => /^Long reply, still being written\./.test(t)));
  ok('a Gemini reply that thinks past one call goes on by itself and shows its answer, on one card');
  assert.deepEqual(await page.evaluate(() => [usd(costU('gemini-4-neon', { in: 1e6, out: 0, cread: 1e6 })), usd(costU('gemini-helium', { in: 1e6, out: 0, cread: 1e6 })), longText('gemini-4-neon', 9, 9, 9000, 'Stop ends it.', { in: 0, out: 8000 })]),
    ['0.1500', '0.0750', 'Long reply, still being written. The longer it gets, the more it costs: at least about US$0.1200 so far. Stop ends it. No new text for 9 s: waiting for Google.']);
  ok("Gemini's cached input costs 5% of the model's input price");
  // the limit goes on thinking alone: said plainly, with Go on and Retry; nothing goes on by itself
  await gem('gemini-4-hopthink'); bg0 = seen.length;
  await say('too hard');
  assert.equal(hops().length, 3);
  ft = await foot();
  assert.match(ft.note, /^No answer came: Gemini used up its whole length limit of 32 000 tokens on thinking\. That is billed as output\. Go on continues it from here, for .* Or set Thinking to Low or Medium \(click the AI's name at the top\) and press Retry\. Retry starts over and is billed again\.$/);
  assert.equal(ft.goon, true); assert.equal(ft.retry, true);
  await page.evaluate(() => { PRICES['gemini-4-hopthink'] = [3, 15]; paint(log.at(-1)); });
  assert.match((await foot()).note, /at most about US\$0\.3363 more/);
  assert.match(await page.evaluate(() => chatMarkdown()), /No answer came/);
  bg0 = seen.length;
  await hcard().locator('.goon').click(); await idle();
  assert.deepEqual(hops().map((b) => [b.max_tokens, b.hop.token]), [[48000, 'C']]);
  assert.deepEqual(await page.evaluate(() => { const e = log.at(-1); return [e.text, e.think, e.usage, e.note]; }), ['The answer.', 'Think 1. Think 2. Think 3.', { in: 52400, out: 32500, cread: 52000 }, '']);
  assert.equal((await foot()).goon, false);
  ok('a limit spent on thinking says so, and Go on takes the reply further without paying for it again');
  // Retry after a lower Thinking level sends that level
  await gem('gemini-4-hopthink'); await say('again');
  await pk(1); await page.selectOption('#think1', 'low'); bg0 = seen.length;
  await hcard().locator('.retry').click(); await idle();
  assert.deepEqual([hops()[0].thinking, hops()[0].max_tokens, 'hop' in hops()[0]], ['low', 16000, false]);
  ok('Retry sends the Thinking level as it is set now');
  // a call that breaks off after the first stretch keeps the place
  await gem('gemini-4-hopbreak'); bg0 = seen.length; await say('breaks');
  br = (await lastReplies(1))[0]; assert.match(br.err, /chat server failed/); assert.equal(hops().length, 2, 'not tried again by itself');
  ft = await foot(); assert.equal(ft.goon, true); assert.match(ft.note, /Go on continues it from the last full stretch/);
  assert.equal(await page.evaluate(() => log.at(-1).usage.out), 8003);
  // Google will not go on, or gives no token: said once, then single calls for the tab
  await gem('gemini-4-hopno'); bg0 = seen.length; await say('refused');
  br = (await lastReplies(1))[0]; assert.match(br.err, /Google would not go on with this reply/); assert.equal((await foot()).goon, false);
  assert.deepEqual(await page.evaluate(() => [log.at(-1).usage, hopsRefused]), [{ in: 100, out: 8000 }, true]);
  bg0 = seen.length; await gem('gemini-4-hopnone'); await say('single');
  assert.deepEqual([hops()[0].hops, hops()[0].max_tokens], [undefined, 16000]);
  await page.evaluate(() => { hopsRefused = false; }); await say('no token');
  assert.equal(await page.evaluate(() => hopsRefused), true);
  ft = await foot(); assert.equal(ft.goon, false); assert.equal(ft.retry, true);
  await page.evaluate(() => { hopsRefused = false; });
  ok('a broken call keeps the place; a refused one says so and the tab goes back to single calls');
  assert.deepEqual(await page.evaluate(() => [hopping('gemini', 'gemini-helium', [], false), hopping('gemini', 'gemini-helium', [], true), hopping('gemini', 'gemini-helium', [{ content: [{ type: 'video' }] }], false), hopping('gemini', 'gemini-nano-banana-3', [], false), hopping('gemini', 'gemini-3.5-flash', [], false), hopping('openai', 'gpt-6-luna', [], false)]), [true, false, false, false, false, false]);
  assert.deepEqual(await page.evaluate(() => [lowerLevels('gemini-4-carbon', ''), lowerLevels('gemini-4-neon', ''), lowerLevels('claude-haiku-5-5', 'low'), lowerLevels('gpt-6-luna', 'low'), lowerLevels('mystery', '')]), ['Low', 'Low or Medium', 'Off', '', '']);
  // Group chat: the same calls, one turn; a limit spent on thinking shows the thinking and counts its cost
  const gh = await page.evaluate(async () => {
    const m = (model) => ({ id: 'x', name: 'Gem', prov: 'gemini', model, persona: '' });
    const good = await gCall(m('gemini-4-hoplong'), [{ role: 'user', content: 'hi' }]);
    let err; try { await gCall(m('gemini-4-hopthink'), [{ role: 'user', content: 'hi' }]); } catch (e) { err = e; }
    const n = gSession.use.length, cost = gErrCost(m('gemini-4-hopthink'), err), added = gSession.use.length - n;
    gSession.use.length = n;
    const pill = gMsgEl({ kind: 'error', id: 1, name: 'Gem', prov: 'gemini', model: 'x', ts: 0, text: explain('length', 'gemini', 'gemini-4-neon'), ...cost });
    return { good: [good.text, good.think, good.usage.out, good.short], err: [err.kind, cost.think, cost.usage.out, added > 0], pill: pill.textContent };
  });
  assert.deepEqual(gh.good, ['The answer.', 'Think 1. Think 2. ', 22500, false]);
  assert.deepEqual(gh.err, ['length', 'Think 1. Think 2. Think 3.', 32000, true]);
  assert.match(gh.pill, /used up its whole length limit on thinking, so no answer came[\s\S]*Reasoning \(billed as output\)[\s\S]*Think 3/);
  ok('Group chat: a Gemini member goes on past one call, and thinking without an answer is shown and counted');
  await page.click('#newchat');
  await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', 'gemini-4-hydrogen');
  await page.click('#newchat');

  // ---------- YouTube videos (v0.11.0): Gemini watches them, the others get the link only ----------
  if (await page.locator('#drop2').isVisible()) await page.click('#drop2');
  await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', 'gemini-4-hydrogen');
  assert.equal(await page.isVisible('#vidbar'), false);
  await page.fill('#input', 'walk me through https://youtu.be/9hE5-98ZeCg?t=10');
  await page.waitForSelector('#vidbar:not([hidden])');
  assert.match(await page.textContent('#vid-text'), /^Gemini will watch this video\. Standard, every frame: about 5,700 tokens a minute of video \(~US\$0\.00\d\d a minute on gemini-4-hydrogen\)\. It watches each video once: later messages send only the chat text, not the video\./);
  // Auto (v0.27.1): offered only when Helium watches, and its default; Standard there watches every frame.
  assert.deepEqual(await page.evaluate(() => [$('vid-detail').value, $('vid-detail').querySelector('option[value="auto"]').hidden]), ['standard', true]);
  await page.selectOption('#model1', 'gemini-helium');
  assert.deepEqual(await page.evaluate(() => [$('vid-detail').value, $('vid-detail').querySelector('option[value="auto"]').hidden]), ['auto', false]);
  assert.match(await page.textContent('#vid-text'), /Auto: Helium skims a long video, looking only at the parts it needs, so it usually costs well under the every-frame rate of about 5,700 tokens a minute/);
  await page.selectOption('#vid-detail', 'standard');
  assert.match(await page.textContent('#vid-text'), /Standard, every frame: about 5,700 tokens a minute of video \(~US\$\d\.\d+ a minute on gemini-helium\)\./);
  await page.selectOption('#vid-detail', 'auto');
  await page.selectOption('#model1', 'gemini-4-hydrogen');
  ok('Video detail offers Auto (skims, the default) only for Helium, and Standard watches every frame');
  await page.selectOption('#vid-detail', 'light');
  assert.match(await page.textContent('#vid-text'), /Light: about 2,340 tokens a minute/);
  ok('a YouTube link in the box shows who will watch it, the detail and tokens a minute');
  await page.press('#input', 'Enter'); await page.waitForTimeout(50); await idle();
  let vb = seen.filter((b) => b.messages).at(-1);
  assert.equal(vb.provider, 'gemini'); assert.equal(vb.video_detail, 'light');
  assert.deepEqual(vb.messages[0].content, [{ type: 'text', text: 'walk me through https://youtu.be/9hE5-98ZeCg?t=10' }, { type: 'video', url: 'https://www.youtube.com/watch?v=9hE5-98ZeCg' }]);
  const vr = page.locator('.reply').last();
  assert.match(await vr.locator('.body').textContent(), /I watched it/);
  assert.match(await vr.locator('.meta').textContent(), /60000 in \(57000 video\) \/ 50 out tokens/);
  assert.ok(await page.isVisible('#vidbar'), 'the line stays while the chat holds a video');
  assert.equal(await page.textContent('#vid-text'), 'Gemini has watched the video in this chat. Later messages send only the chat text, so they do not pay for the video again.');
  assert.equal(await page.isVisible('#vid-detail'), false);
  ok('Gemini gets the link as a video (as a watch link) with the detail; the reply shows the video tokens');
  // Claude called in to review, relay: Gemini does not watch again (v0.11.2), Claude gets the link as text and is told so
  await page.click('#add2'); await pk(2); await page.selectOption('#prov2', 'anthropic'); await page.selectOption('#model2', 'claude-haiku-5-5');
  await page.click('[data-mode="relay"]');
  assert.match(await page.textContent('#vid-text'), /Claude cannot watch videos and gets the link only\./);
  await page.fill('#input', 'and this one https://youtu.be/abcdefghijk');
  await page.locator('#app').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-video.png') });
  await page.fill('#input', '');
  const v0 = seen.length;
  await say('Claude, check that walkthrough');
  const [gv, cv] = seen.slice(v0).filter((b) => b.messages);
  assert.equal(gv.provider, 'gemini'); assert.equal(gv.video_detail, undefined);
  assert.ok(!gv.messages.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'video')), 'watched once: not sent again');
  assert.match(JSON.stringify(gv.messages[0].content), /was watched earlier in this chat and is not sent again/);
  ok('a video goes to Gemini once: a typed follow-up sends only the chat text');
  assert.equal(cv.provider, 'anthropic'); assert.equal(cv.video_detail, undefined);
  assert.equal(typeof cv.messages[0].content, 'string');
  assert.match(cv.messages[0].content, /youtu\.be\/9hE5-98ZeCg[\s\S]*\[This YouTube link reached you as text only: you cannot watch videos here \(only Gemini can\)\. Do not describe what a video shows as if you had seen it\.\]/);
  assert.match(cv.messages.at(-1).content, /^\[Gemini\]: \*\*gemini\/gemini-4-hydrogen\*\* heard: Claude, check/);
  ok('relay: Claude reviews Gemini\'s walkthrough, with the link as text and a note that it cannot watch');
  // v0.11.1: AI 2 called in after AI 1 replied: Another round asks AI 2 only, and no call ends on the AI's own turn
  await page.click('#newchat'); await page.click('#drop2');
  await say('https://youtu.be/9hE5-98ZeCg summarise');
  const tail = await page.evaluate(() => { const m = messagesFor({ slot: 1, prov: 'gemini', model: 'gemini-4-hydrogen' }, log.length, names()); return m[m.length - 1]; });
  assert.equal(tail.role, 'user'); assert.match(tail.content, /asks you to go on/);
  await page.click('#add2'); await pk(2); await page.selectOption('#prov2', 'openai'); await page.selectOption('#model2', 'gpt-6-luna');
  await page.click('[data-mode="relay"]');
  assert.equal(await page.textContent('#ask1'), 'Ask ChatGPT to reply to Gemini');
  assert.equal(await page.isVisible('#again'), false, 'no full round until AI 2 has spoken');
  const a0 = seen.length;
  await page.click('#ask1'); await page.waitForTimeout(50); await idle();
  const ag = seen.slice(a0).filter((b) => b.messages);
  assert.deepEqual(ag.map((b) => b.provider), ['openai']);
  assert.match(ag[0].messages.at(-1).content, /^\[Gemini\]: I watched it/);
  // v0.11.2: after AI 2 has spoken, a choice: AI 1 alone, or a full round
  assert.equal(await page.textContent('#ask1'), 'Ask Gemini to reply to ChatGPT');
  assert.equal(await page.textContent('#again'), 'Another round between the two AIs');
  const a1 = seen.length;
  await page.click('#again'); await page.waitForTimeout(50); await idle();
  const ag2 = seen.slice(a1).filter((b) => b.messages);
  assert.deepEqual(ag2.map((b) => b.provider), ['gemini', 'openai']);
  assert.ok(!ag2.some((b) => b.messages.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'video'))), 'no video on later turns');
  assert.equal(ag2[0].messages.at(-1).role, 'user'); assert.match(ag2[0].messages.at(-1).content, /^\[ChatGPT\]: /);
  ok('AI 2 called in after AI 1 replied: the button asks AI 2 only; a full round after that; no call ends on the AI\'s own turn');
  await page.evaluate(() => renderUsage());
  assert.match(await page.textContent('#usage-note'), /Video watched in this chat: 57,000 tokens, part of the tokens in above \(~US\$0\.\d{4}\)\. Google lists YouTube links as free of charge while the feature is in preview/);
  const a2 = seen.length;
  await page.click('#ask1'); await page.waitForTimeout(50); await idle();
  const ag3 = seen.slice(a2).filter((b) => b.messages);
  assert.deepEqual(ag3.map((b) => b.provider), ['gemini']);
  assert.match(ag3[0].messages.at(-1).content, /^\[ChatGPT\]: /);
  assert.ok(!ag3[0].messages.some((m) => Array.isArray(m.content) && m.content.some((x) => x.type === 'video')), 'not rewatched');
  assert.equal(ag3[0].video_detail, undefined);
  assert.equal(await page.textContent('#ask1'), 'Ask ChatGPT to reply to Gemini');
  assert.equal(await page.isVisible('#again'), false);
  ok('after AI 2 speaks: "Ask Gemini to reply to ChatGPT" runs AI 1 alone, or "Another round" runs both; neither sends the video again');
  await page.locator('.dock').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-relay-buttons.png') });
  ok('Usage names the video tokens in this chat, with a cost estimate');
  await page.click('#newchat'); await page.click('#drop2');
  await say('what is a Soxhlet?');
  assert.equal(await page.isVisible('#vidbar'), false);
  // other AIs: a note under the reply; failures say why
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', 'claude-haiku-5-5');
  await page.fill('#input', 'see https://www.youtube.com/watch?v=abcdefghijk');
  await page.waitForSelector('#vidbar:not([hidden])');
  assert.equal(await page.textContent('#vid-text'), 'Only Gemini can watch YouTube videos. Claude gets the link only.');
  assert.equal(await page.isVisible('#vid-detail'), false);
  await page.press('#input', 'Enter'); await page.waitForTimeout(50); await idle();
  assert.equal(await page.locator('.reply').last().locator(':scope > .notebox').textContent(), 'Claude cannot watch videos, so it had the link only. Only Gemini watches YouTube videos.');
  ok('another AI gets the link only, and the reply says so');
  await page.click('#newchat');
  await pk(1); await page.selectOption('#prov1', 'gemini'); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'privvid');
  await say('https://www.youtube.com/shorts/abcdefghijk');
  assert.match(await page.locator('.reply').last().locator('.err-plain').textContent(), /^Gemini could not watch the video\. Only public YouTube videos work/);
  await page.fill('#custom1', 'ytfree');
  await say('again https://m.youtube.com/watch?feature=share&v=abcdefghijk');
  assert.match(await page.locator('.reply').last().locator('.err-plain').textContent(), /free quota for ytfree is used up for today\. The free tier allows 8 hours of YouTube video a day, so this key is still on the free tier\. Turn on billing/);
  assert.deepEqual(seen.filter((b) => b.model === 'ytfree').at(-1).messages.at(-1).content.filter((x) => x.type === 'video').map((x) => x.url), ['https://www.youtube.com/watch?v=abcdefghijk']);
  ok('a video Gemini cannot watch, and a free-tier limit, each get a plain reason');
  // ---------- Part of a video (v0.31.0): Whole video by default, or From and To ----------
  await page.click('#newchat');
  assert.deepEqual(await page.evaluate(() => ['12:30', '1:02:30', '12', '90:00', '12m30s', '90s', '1h2m', '', '12.30', '12:75', '1:75:00', 'abc', '25:00:00'].map((t) => { const s = parseTime(t); return Number.isNaN(s) ? 'bad' : s; })),
    [750, 3750, 720, 5400, 750, 90, 3720, null, 750, 'bad', 'bad', 'bad', 'bad']);
  assert.deepEqual(await page.evaluate(() => ['https://youtu.be/9hE5-98ZeCg?t=750', 'https://www.youtube.com/watch?t=12m30s&v=9hE5-98ZeCg', 'https://youtu.be/9hE5-98ZeCg?si=abt=5 t=9'].map((t) => ytStarts(t)['9hE5-98ZeCg'] || 0)), [750, 750, 0]);
  await pk(1); await page.selectOption('#model1', 'gemini-helium');
  const vlink = 'sum up https://youtu.be/9hE5-98ZeCg?t=750';
  await page.fill('#input', vlink);
  await page.selectOption('#vid-detail', 'auto');
  assert.equal(await page.inputValue('.vp-what'), 'whole');
  assert.equal(await page.isVisible('.vp-from'), false);
  assert.equal(await page.textContent('.vp-say'), 'This link starts at 12:30. Pick Part of it to watch from there.');
  await page.selectOption('.vp-what', 'part');
  assert.equal(await page.inputValue('.vp-from'), '12:30', 'the link\'s own start fills From');
  assert.match(await page.textContent('#vid-text'), /^Gemini will watch only 12:30 to the end of this video\. Standard, every frame: about 5,700 tokens a minute of video .*Auto cannot skim a part, so every frame of the part is watched\./);
  assert.deepEqual(await page.evaluate(() => [$('vid-detail').value, $('vid-detail').querySelector('option[value="auto"]').hidden]), ['standard', true]);
  // a To before From: said by the boxes, and nothing is sent
  await page.fill('.vp-to', '8:00'); await page.press('.vp-to', 'Tab');
  assert.equal(await page.textContent('.vp-say.fail'), 'To (8:00) must be later than From (12:30).');
  assert.match(await page.textContent('#vid-text'), /^Gemini will watch part of this video once From or To below is right\. Until then the message is not sent\./);
  const vp0 = seen.length;
  await page.click('#send'); await page.waitForTimeout(80);
  assert.equal(seen.slice(vp0).filter((b) => b.messages).length, 0, 'no call while the part is wrong');
  assert.equal(await page.inputValue('#input'), vlink, 'the message stays in the box');
  await page.fill('.vp-from', ''); await page.fill('.vp-to', ''); await page.click('#send');
  assert.equal(await page.textContent('.vp-say.fail'), 'Fill in From, To or both, or pick Whole video.');
  await page.fill('.vp-from', 'half'); await page.click('#send');
  assert.match(await page.textContent('.vp-say.fail'), /^From is not a time\. Write it like 12:30/);
  assert.equal(seen.slice(vp0).filter((b) => b.messages).length, 0);
  ok('part of a video: the times are read, the link\'s t= fills From, and a wrong or empty time holds the message with a plain reason');
  await page.fill('.vp-from', '12:30'); await page.fill('.vp-to', '20:00');
  assert.match(await page.textContent('#vid-text'), /^Gemini will watch only 12:30 to 20:00 of this video\. .*This part: 7:30, about 42,750 tokens \(~US\$0\.0\d+\)\./);
  await page.locator('#app').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-video-part.png') });
  await page.click('#send'); await page.waitForTimeout(50); await idle();
  const pv1 = seen.filter((b) => b.messages).at(-1).messages.at(-1).content;
  assert.deepEqual(pv1.filter((x) => x.type === 'video'), [{ type: 'video', url: 'https://www.youtube.com/watch?v=9hE5-98ZeCg', start: 750, end: 1200 }]);
  assert.match(pv1[0].text, /only the part 12:30 to 20:00 is attached/);
  assert.equal(await page.locator('.turn-user .part-line').last().textContent(), 'Part to watch: 12:30 to 20:00');
  assert.match(await page.locator('.reply').last().locator('.meta').textContent(), /watched 12:30 to 20:00/);
  assert.match(await page.evaluate(() => chatMarkdown()), /_Part to watch: 12:30 to 20:00_/);
  assert.match(await page.evaluate(() => chatPdfHtml()), /Part to watch: 12:30 to 20:00/);
  // the same link again: back to Whole video, with nothing sent for the first message's part
  await page.fill('#input', 'and all of https://youtu.be/9hE5-98ZeCg');
  assert.equal(await page.inputValue('.vp-what'), 'whole');
  assert.equal(await page.inputValue('#vid-detail'), 'auto', 'Auto is back once the whole video is picked');
  await page.press('#input', 'Enter'); await page.waitForTimeout(50); await idle();
  const pb2 = seen.filter((b) => b.messages).at(-1);
  assert.deepEqual(pb2.messages.flatMap((m) => Array.isArray(m.content) ? m.content : []).filter((x) => x.type === 'video'), [{ type: 'video', url: 'https://www.youtube.com/watch?v=9hE5-98ZeCg' }]);
  assert.match(JSON.stringify(pb2.messages[0].content), /The part 12:30 to 20:00 of the video .* was watched earlier/);
  ok('a part goes to Gemini as start and end, shows on the message, the reply and the downloads; the next link starts at Whole video again');
  // a part Gemini refuses, then the link again with another part: only the newest goes
  await page.click('#newchat');
  await pk(1); await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'privvid');
  await page.fill('#input', 'https://youtu.be/abcdefghijk'); await page.selectOption('.vp-what', 'part'); await page.fill('.vp-from', '99:00');
  await page.press('.vp-from', 'Enter'); await page.press('.vp-to', 'Enter'); await page.keyboard.press('Enter'); await page.waitForTimeout(50); await idle();
  assert.match(await page.locator('.reply').last().locator('.err-plain').textContent(), /It may also be the part: From \(1:39:00\) has to be before the end of the video\./);
  await pk(1); await page.selectOption('#model1', 'gemini-helium');
  await page.fill('#input', 'again https://youtu.be/abcdefghijk and https://youtu.be/9hE5-98ZeCg');
  assert.deepEqual(await page.locator('.vp-name').allTextContents(), ['Watch video 1', 'Watch video 2']);
  await page.locator('.vp-what').first().selectOption('part'); await page.locator('.vp-to').first().fill('5:00');
  assert.match(await page.textContent('#vid-text'), /these 2 videos \(only 0:00 to 5:00 of video 1\)\. Auto: Helium skims/);
  await page.click('#send'); await page.waitForTimeout(50); await idle();
  assert.deepEqual(seen.filter((b) => b.messages).at(-1).messages.flatMap((m) => Array.isArray(m.content) ? m.content : []).filter((x) => x.type === 'video').map((x) => [x.url.slice(-11), x.start, x.end]), [['abcdefghijk', 0, 300], ['9hE5-98ZeCg', undefined, undefined]]);
  await say('thanks');
  assert.ok(!JSON.stringify(seen.filter((b) => b.messages).at(-1).messages).includes('"type":"video"'), 'the replaced one is not sent later either');
  ok('a refused part names the From time; the link pasted again replaces it; two links each have their own choice');
  // only Gemini's chat models offer it
  await page.fill('#input', 'https://youtu.be/abcdefghijk');
  assert.ok(await page.isVisible('.vp-what'));
  await pk(1); await page.selectOption('#model1', 'gemini-nano-banana-3'); assert.equal(await page.locator('.vp-what').count(), 0);
  await page.selectOption('#prov1', 'anthropic'); assert.equal(await page.locator('.vp-what').count(), 0);
  await page.fill('#input', ''); await page.selectOption('#prov1', 'gemini');
  ok('the Watch choice shows only when a Gemini chat model will watch');
  await page.click('#newchat');
  await pk(1); await page.selectOption('#prov1', 'anthropic'); await page.selectOption('#model1', 'claude-haiku-5-5');

  // ---------- Group chat (v0.8.0): its own screen behind the toggle, both chats stay alive ----------
  const aiLogHtml = await page.innerHTML('#log');
  await page.click('#tab-group');
  assert.equal(await page.getAttribute('#tab-group', 'aria-selected'), 'true');
  assert.ok(await page.isVisible('#grow2')); assert.equal(await page.isVisible('#row2'), false);
  assert.ok(await page.isVisible('#glog')); assert.equal(await page.isVisible('#log'), false);
  assert.equal(await page.getAttribute('#input', 'placeholder'), 'Jump in…');
  assert.equal(await page.textContent('#ctx-btn .lbl'), 'Group notice');
  assert.match(await page.textContent('#gbar'), /Not started.*Start/s);
  assert.match(await page.textContent('#glog'), /Group chat/);
  assert.deepEqual(await page.$$eval('#gchips .gchip', (bs) => bs.map((b) => b.textContent)), ['CClaudeclaude-haiku-5-5', 'GGeminigemini-helium', 'GChatGPTgpt-6-luna']);
  assert.deepEqual(await page.$$eval('#gchips .gchip .tile', (ts) => ts.map((t) => getComputedStyle(t).backgroundColor)), ['rgb(169, 87, 47)', 'rgb(58, 111, 208)', 'rgb(107, 92, 201)']);
  assert.deepEqual(await page.evaluate(() => [gLetter({ name: 'Claude', prov: 'anthropic' }), gLetter({ name: 'Prof Wu', prov: 'anthropic' }), pv('anthropic')]), ['C', 'P', 'pv-anthropic']);
  ok('group members wear their provider colour; a custom name changes the letter only');
  assert.equal(await page.textContent('#gread'), '10 rounds · about 25 words · 40 calls max');
  assert.match(await page.textContent('.hint'), /Your message goes in before the next speaker\..*The AIs do not know you are watching\./s);
  ok('the toggle opens Group chat: its own row 2, status bar, Group notice and composer');
  // setup panel: live changes
  await page.click('#gsetup-btn');
  assert.ok(await page.isVisible('#gsetup'));
  assert.equal(await page.textContent('#g-members-head'), 'MEMBERS · 3 OF 8');
  assert.equal(await page.textContent('#g-members-note'), '');
  await page.fill('#g-rounds', '2'); await page.press('#g-rounds', 'Tab');
  await page.fill('#g-max', '2500'); await page.press('#g-max', 'Tab');
  assert.equal(await page.inputValue('#g-max'), '2000');
  await page.fill('#g-max', '1800'); await page.press('#g-max', 'Tab');
  assert.equal(await page.inputValue('#g-max'), '1800');
  await page.fill('#g-max', '50'); await page.press('#g-max', 'Tab');
  await page.fill('#g-name', 'Solvent club');
  await page.click('#g-members .gs-mem >> nth=1'); // Gemini
  await page.selectOption('#g-members .f-model', '__other__'); await page.fill('#g-members .f-custom', 'credit'); await page.press('#g-members .f-custom', 'Tab');
  await page.click('#g-members .gs-mem >> nth=1'); // ChatGPT (Gemini now open, so ChatGPT is the second closed row)
  await page.selectOption('#g-members .f-model', '__other__'); await page.fill('#g-members .f-custom', 'passer'); await page.press('#g-members .f-custom', 'Tab');
  assert.equal(await page.textContent('#gread'), '2 rounds · about 6 words · 40 calls max');
  assert.equal(await page.textContent('#gname-show'), 'Solvent club');
  ok('Set up: name, rounds, max characters and member models change live');
  await page.click('#gsetup-close'); assert.equal(await page.isVisible('#gsetup'), false);
  await page.click('#ctx-btn'); await page.fill('#gnote-text', 'Topic: drying THF. Argue.'); await page.click('#ctx-btn');
  assert.equal(await page.textContent('#ctx-btn .lbl'), 'Group notice · on');
  assert.match(await page.textContent('#gnote-strip'), /GROUP NOTICE\s*Topic: drying THF\. Argue\./);
  ok('Group notice: button reads "Group notice · on" and a strip shows it');
  // run: Claude speaks, Gemini runs out of credit once and is skipped, ChatGPT passes
  const g0 = seen.length;
  await page.click('#gbar-btn');
  await page.waitForFunction(() => /Finished/.test(document.getElementById('gbar-round').textContent));
  const gcalls = seen.slice(g0).filter((b) => b.system && /group chat/.test(b.system));
  assert.deepEqual(gcalls.map((b) => b.model), ['claude-haiku-5-5', 'credit', 'passer', 'claude-haiku-5-5', 'passer']);
  assert.ok(gcalls.every((b) => !/fenced code block/.test(b.system)));
  // Thinking (v0.13.0): a member with known levels sends its default, with more reply room;
  // one with none sends nothing and keeps 4,000.
  assert.deepEqual(gcalls.map((b) => [b.thinking, b.max_tokens]), [['medium', 12000], [undefined, 4000], [undefined, 4000], ['medium', 12000], [undefined, 4000]]);
  assert.match(gcalls[0].messages[0].content, /This is a group chat called "Solvent club"\.[\s\S]*Group notice: Topic: drying THF\. Argue\.[\s\S]*about 6 words at most \(much longer messages are cut off\)/);
  assert.doesNotMatch(JSON.stringify(gcalls.map((b) => b.messages)), /characters/);
  assert.deepEqual(gcalls[3].messages.map((m) => m.role), ['user', 'assistant', 'user']);
  const gt = await page.$$eval('#glog > *', (els) => els.filter((e) => !e.hidden).map((e) => e.className + ':' + e.textContent.replace(/\s+/g, ' ').trim()));
  assert.match(gt[1], /^gdiv:ROUND 1 · 240 tokens · US\$0\.0000$/);
  assert.match(gt[2], /^gmsg pv-anthropic:CClaudeclaude-haiku-5-5 · \d{4} hrsCopyclaude-haiku-5-5 says ok$/);
  // v0.28.0: Copy on a group reply puts the whole reply on the clipboard.
  await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
  await page.click('#glog .gmsg .gcopy');
  assert.equal(await page.evaluate(() => window.__copied), 'claude-haiku-5-5 says ok');
  assert.equal(await page.textContent('#glog .gmsg .gcopy'), 'Copied');
  assert.match(gt[3], /^gpill err:Gemini couldn't reply: Gemini says the account is out of credit/);
  assert.equal(gt[4], 'gpill:ChatGPT read it and passed');
  assert.match(gt[5], /^gdiv:ROUND 2 · 240 tokens/);
  assert.equal(gt.filter((x) => /out of credit/.test(x)).length, 1);
  assert.match(await page.textContent('#gbar'), /Finished · 2 rounds.*Gemini skipped: out of credit.*2 more rounds/s);
  assert.match(await page.textContent('#gchips'), /Geminicredit\s*Out of credit/);
  ok('a run takes turns by round; an out-of-credit member is told once, skipped, and marked on its chip');
  await altEnter();
  ok('Alt+Enter does the same in Group chat');
  // Gary jumps in: one more round, the AIs are told a real person joined
  await page.fill('#input', 'Use sieves, not sodium.'); await page.press('#input', 'Enter');
  await page.waitForFunction(() => /Finished/.test(document.getElementById('gbar-round').textContent) && document.querySelectorAll('#glog .gdiv').length === 3);
  const lastClaude = seen.filter((b) => b.system && /group chat/.test(b.system) && b.model === 'claude-haiku-5-5').at(-1);
  assert.match(lastClaude.messages.at(-1).content, /\[System\] There is also a real person in the group, "Host"[\s\S]*Host: Use sieves, not sodium\./);
  assert.match(await page.textContent('#glog .gme'), /^Copy\d{4} hrsHostUse sieves, not sodium\./);
  await page.click('#glog .gme .gcopy'); assert.equal(await page.evaluate(() => window.__copied), 'Use sieves, not sodium.');
  assert.equal(await page.textContent('#glog .gme .gcopy'), 'Copied');
  assert.match(await page.textContent('.hint'), /The AIs now know you are in the group\./);
  ok('Gary jumps in: his message goes in before the next speaker and the AIs are told he joined');
  // both chats stay alive; the toggle shows a background run
  await page.click('#gsetup-btn'); await page.click('#g-members .gs-mem >> nth=0');
  assert.deepEqual(await page.$$eval('#g-members .f-think option', (os) => os.map((o) => o.textContent)), ['Off', 'Low', 'Medium (default)', 'High', 'Extra high', 'Max']);
  await page.locator('#gsetup').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-thinking.png') });
  await page.selectOption('#g-members .f-model', '__other__'); await page.fill('#g-members .f-custom', 'slowg'); await page.press('#g-members .f-custom', 'Tab');
  await page.click('#gsetup-close');
  await page.click('#gbar-btn'); // 2 more rounds
  await page.click('#tab-ai');
  assert.equal(await page.innerHTML('#log'), aiLogHtml);
  await page.waitForFunction(() => document.getElementById('tab-group').classList.contains('run'));
  assert.match(await page.textContent('#tab-group'), /Group chat, running: round 4 of 5/);
  ok('switching keeps both chats; Group chat shows a green dot and its round while it runs');
  await page.click('#tab-group');
  await page.click('#gbar-btn'); // Pause
  await page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  assert.equal(await page.textContent('#gbar-btn'), 'Resume');
  ok('Pause stops after the current speaker; the button turns to Resume');
  // Download chat: the group transcript, in the old server's format
  await page.click('#save');
  const [gdl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.match(gdl.suggestedFilename(), /^solvent-club-\d{2}-\d{2}-\d{2}-\d{4}\.md$/);
  const gmd = fs.readFileSync(await gdl.path(), 'utf8');
  assert.match(gmd, /^---\ntitle: "AI group chat: Solvent club"\ndate: \d{2}-\d{2}-\d{2}\ntype: archive\n/);
  assert.match(gmd, /- \*\*Group notice:\*\* Topic: drying THF\. Argue\.\n- \*\*Members:\*\* Claude \(Claude, slowg\); Gemini \(Gemini, credit\); ChatGPT \(ChatGPT, passer\)\n- \*\*You:\*\* Host \(spoke in the chat\)/);
  assert.match(gmd, /\*\d{2}:\d{2} ChatGPT read it and passed\.\*/);
  assert.match(gmd, /\*\*\d{2}:\d{2} Host:\*\* Use sieves, not sodium\./);
  ok('Download chat on Group chat gives the transcript as Markdown in the old format');
  // nothing of the group chat in storage: only the setup
  const gst = await page.evaluate(() => sessionStorage.getItem('ac-group'));
  assert.match(gst, /Solvent club/); assert.doesNotMatch(gst, /drying THF|sieves|says ok/);
  ok('the browser keeps the group setup only, never the notice or messages');
  // New chat clears only the screen it is on
  await page.click('#newchat');
  assert.equal(await page.$$eval('#glog .gmsg, #glog .gme, #glog .gpill', (e) => e.length), 0);
  assert.match(await page.textContent('#gbar'), /Not started/);
  await page.click('#tab-ai'); assert.equal(await page.innerHTML('#log'), aiLogHtml);
  ok('New chat on Group chat clears only the group chat');
  await page.click('#tab-group');
  await page.click('#gsetup-btn');
  for (let i = 0; i < 3; i++) { await page.click('#g-members .gs-mem >> nth=0'); await page.click('#g-members .gs-remove'); }
  assert.equal(await page.textContent('#g-members-head'), 'MEMBERS · 0 OF 8');
  await page.click('#g-members .gs-add'); await page.click('#g-members .gs-add');
  assert.deepEqual(await page.$$eval('#gchips .gchip .chip-model', (e) => e.map((x) => x.textContent)), ['claude-haiku-5-5', 'gpt-6-luna']);
  ok('members can be removed and added, with the group defaults');
  for (let i = 0; i < 6; i++) await page.click('#g-members .gs-add');
  assert.equal(await page.textContent('#g-members-head'), 'MEMBERS · 8 OF 8');
  assert.equal(await page.$$eval('#g-members .gs-add', (e) => e.length), 0);
  assert.match(await page.textContent('#g-members-note'), /Remove one to add another\. Up to 8 AIs\./);
  assert.equal(await page.$$eval('#gchips .gchip', (e) => e.length), 8);
  assert.equal(await page.textContent('#gcount'), '8 of 8 AIs');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.click('#gsetup-close');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-eight.png') });
  assert.equal(JSON.parse(await page.evaluate(() => sessionStorage.getItem('ac-group'))).members.length, 8);
  await page.click('#gsetup-btn');
  for (let i = 0; i < 6; i++) { await page.click('#g-members .gs-mem >> nth=2'); await page.click('#g-members .gs-remove'); }
  assert.equal(await page.textContent('#g-members-head'), 'MEMBERS · 2 OF 8');
  ok('Group chat takes up to 8 AIs; the eighth hides + Add member');
  await page.click('#g-members .gs-mem >> nth=0');
  await page.selectOption('#g-members .f-model', '__other__'); await page.fill('#g-members .f-custom', 'gpaint'); await page.press('#g-members .f-custom', 'Tab');
  await page.click('#gsetup-close');
  await page.click('#gbar-btn');
  await page.waitForFunction(() => /Finished/.test(document.getElementById('gbar-round').textContent));
  const gp = page.locator('#glog .gmsg').first();
  assert.equal(await gp.locator('.gbub').isHidden(), true);
  assert.equal(await gp.locator('.imgcard').count(), 1);
  assert.match(await gp.locator('.imgcard .file-name').textContent(), /^solvent-club-claude-\d{4}-\d{2}-\d{2}-\d{4}-image-4\.png$/);
  assert.equal((await gp.locator('.think-text').textContent()).trim(), 'A flask, I think.');
  assert.equal(await gp.locator('.notebox').textContent(), 'This reply also returned executable code, which the page cannot show. It was billed.');
  assert.equal(await page.locator('#glog .gpill', { hasText: 'Claude read it and passed' }).count(), 0, 'an image is a message, not a pass');
  const luna = seen.filter((b) => b.model === 'gpt-6-luna').at(-1);
  assert.match(luna.messages.at(-1).content, /Claude: \[posted an image\]/);
  const gpaintNext = seen.filter((b) => b.model === 'gpaint').at(-1).messages;
  assert.equal(gpaintNext.find((m) => m.role === 'assistant').content, '[an image]');
  const [gidl] = await Promise.all([page.waitForEvent('download'), gp.locator('.img-dl').click()]);
  assert.ok(fs.readFileSync(await gidl.path()).equals(PAINT));
  await gp.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-image.png') });
  ok('Group chat: an image-only turn shows the image with Download, reasoning and the billed notice; the others are told it posted an image');
  await page.click('#save');
  const [gidl2] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.match(fs.readFileSync(await gidl2.path(), 'utf8'), /\*\*\d{2}:\d{2} Claude:\*\* _\(images: solvent-club-claude-[\d-]+-image-4\.png; This reply also returned executable code, which the page cannot show\. It was billed\.\)_/);
  await page.click('#save'); await page.click('#save-pdf');
  const gpd = await (await page.waitForFunction(() => window.__printed)).jsonValue();
  assert.match(gpd.title, /^solvent-club-\d{2}-\d{2}-\d{2}-\d{4}$/);
  assert.match(gpd.html, /<h1>Solvent club<\/h1>/);
  assert.match(gpd.html, /<div class="round">Round 1<\/div>/);
  assert.match(gpd.html, /<span class="tile" style="background:#6B5CC9;color:#FFFFFF">G<\/span>ChatGPT <span class="meta">gpt-6-luna/);
  assert.ok(gpd.imgs.length === 2 && gpd.imgs.every((i) => i.w === 160));
  assert.ok(gpd.html.includes('image-4.png') && gpd.html.includes('image-5.png'), 'each image has its own name');
  const gpdfPage = await browser.newPage();
  await gpdfPage.setContent(gpd.flat, { waitUntil: 'load' });
  await gpdfPage.pdf({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-sample.pdf'), format: 'A4', printBackground: true });
  await gpdfPage.close();
  ok('Group chat Download chat gives .md with the images named, and a PDF with rounds, colours and images');
  await page.click('#newchat');

  // v0.17.0: Critic mode, the all-PASS stop and the typing pause
  const gModels = (a, b) => page.evaluate(([x, y]) => { gs.members[0].model = x; gs.members[1].model = y; gSave(); gRender(); }, [a, b]);
  const gWaitDone = () => page.waitForFunction(() => /Finished/.test(document.getElementById('gbar-round').textContent));
  await gModels('aa', 'bb');
  await page.selectOption('#gmode', 'critic');
  await page.click('#gsetup-btn');
  await page.fill('#g-rounds', '1'); await page.press('#g-rounds', 'Tab');
  assert.equal(await page.inputValue('#g-critic-text'), await page.evaluate(() => G_CRITIC));
  assert.equal(await page.isDisabled('#g-critic-reset'), true);
  const bId = await page.evaluate(() => gs.members[1].id);
  await page.selectOption('#g-critic', bId);
  await page.click('#gsetup-close');
  assert.match(await page.textContent('#gchips .gchip >> nth=1'), /CRITIC/);
  assert.doesNotMatch(await page.textContent('#gchips .gchip >> nth=0'), /CRITIC/);
  assert.match(await page.textContent('#gbar'), /Critic mode/);
  const c0 = seen.length;
  await page.click('#gbar-btn'); await gWaitDone();
  const ccalls = seen.slice(c0).filter((x) => x.system && /group chat/.test(x.system));
  assert.deepEqual(ccalls.map((x) => x.model), ['aa', 'bb']);
  assert.doesNotMatch(JSON.stringify(ccalls[0].messages), /Your role in this group/);
  assert.match(ccalls[1].messages.at(-1).content, /Mode: Critic\. ChatGPT is the standing critic[\s\S]*Your role in this group: You are the critic for this turn\.[\s\S]*It is your turn to speak\./);
  const ct = await page.$$eval('#glog .gmsg, #glog .gpill', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  assert.equal(ct[0], 'Mode: Critic. ChatGPT is the standing critic from here on.');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-critic.png') });
  assert.doesNotMatch(ct[1], /CRITIC/); assert.match(ct[2], /^GChatGPTCRITICbb/);
  await page.click('#save');
  const [crdl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  const cmd = fs.readFileSync(await crdl.path(), 'utf8');
  assert.match(cmd, /- \*\*Mode now:\*\* Critic, ChatGPT in the critic seat\n- \*\*Critic instructions:\*\* You are the critic for this turn/);
  assert.match(cmd, /\*\d{2}:\d{2} \[System\] Mode: Critic\. ChatGPT is the standing critic from here on\.\*/);
  assert.match(cmd, /\*\*\d{2}:\d{2} ChatGPT \(critic\):\*\* bb says ok/);
  ok('Critic mode: the chosen seat gets the critic instructions each turn, wears CRITIC, and the switch is in the transcript and download');
  // Rotate: the seat goes to the next AI with each new topic (a changed group notice)
  await page.click('#gsetup-btn'); await page.locator('#gsetup').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-critic-setup.png') }); await page.selectOption('#g-critic', 'rotate'); await page.click('#gsetup-close');
  await page.click('#gbar-btn'); await gWaitDone();
  await page.click('#ctx-btn'); await page.fill('#gnote-text', 'A new topic.'); await page.click('#ctx-btn');
  await page.click('#gbar-btn'); await gWaitDone();
  await page.selectOption('#gmode', 'open');
  await page.click('#gbar-btn'); await gWaitDone();
  const modeLines = await page.$$eval('#glog .gpill.sys', (els) => els.map((e) => e.textContent).filter((t) => /^Mode/.test(t)));
  // topic rotation starts at the last AI (ChatGPT, unchanged so no line), then moves on with the new notice
  assert.deepEqual(modeLines, ['Mode: Critic. ChatGPT is the standing critic from here on.', 'Mode: Critic. Claude is the standing critic from here on.',
    'Mode: Open. Nobody holds the critic seat now.']);
  assert.equal(await page.$$eval('#gchips .crit-tag', (e) => e.length), 0);
  const gst2 = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')));
  assert.equal(gst2.mode, 'open'); assert.equal(gst2.critic, 'rotate');
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  ok('Critic mode: Rotate moves the seat on a new topic; switching back to Open is marked; the mode sits in the tab only');
  // v0.19.0: Rotate each round, the default, starts with the last AI
  await page.click('#newchat');
  await page.evaluate(() => { gs.critic = 'round'; gSave(); });
  await page.selectOption('#gmode', 'critic');
  await page.click('#gsetup-btn');
  assert.equal(await page.inputValue('#g-critic'), 'round');
  assert.deepEqual(await page.$$eval('#g-critic option', (os) => os.map((o) => o.value).slice(0, 2)), ['round', 'rotate']);
  await page.fill('#g-rounds', '3'); await page.press('#g-rounds', 'Tab');
  await page.click('#gsetup-close');
  const r0 = seen.length;
  await page.click('#gbar-btn'); await gWaitDone();
  const rcalls = seen.slice(r0).filter((x) => x.system && /group chat/.test(x.system));
  assert.deepEqual(rcalls.map((x) => [x.model, /Your role in this group/.test(JSON.stringify(x.messages.at(-1)))]), [['aa', false], ['bb', true], ['bb', false], ['aa', true], ['aa', false], ['bb', true]]);
  assert.deepEqual(await page.$$eval('#glog .gpill.sys', (els) => els.map((e) => e.textContent).filter((t) => /critic/i.test(t))),
    ['Mode: Critic. The speaking order turns each round and the last speaker is the critic. Round 1: Claude, then ChatGPT as critic.', 'Round 2: ChatGPT, then Claude as critic.', 'Round 3: Claude, then ChatGPT as critic.']);
  assert.equal(JSON.parse(await page.evaluate(() => sessionStorage.getItem('ac-group'))).critic, 'round');
  ok('Critic mode: Rotate each round turns the speaking order each round; the last speaker is the critic, named in a line each round');
  // the critic is told to pass when nothing new was said since the previous critic turn
  assert.match(await page.evaluate(() => gRoleLines(gs.members[gIdx(gCriticId())]).join('\n')), /Nobody has made a new claim since the previous critic turn, so reply \[pass\]\./);
  assert.equal(await page.evaluate(() => gSanitize({ criticText: G_CRITIC_V17 }).criticText === G_CRITIC), true);
  ok('Critic: passes when there is nothing new since the previous critic; the old default text moves to the new one');
  // call cap per send, Step, session spend
  await page.click('#gsetup-btn'); await page.fill('#g-cap', '5'); await page.press('#g-cap', 'Tab'); await page.click('#gsetup-close');
  assert.match(await page.textContent('#gbar'), /Next: up to 6 calls/);
  const k0 = seen.length, kcalls = () => seen.slice(k0).filter((x) => x.system && /group chat/.test(x.system)).length;
  await page.click('#gbar-btn');
  assert.match(await page.textContent('#gbar-what'), /Not sent: This could make up to 6 calls, over your cap of 5\./);
  await page.locator('.dock').screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-capped.png') });
  assert.equal(kcalls(), 0);
  await page.check('#gstep');
  assert.match(await page.textContent('#gbar'), /Next: up to 1 call\b/);
  await page.click('#gbar-btn');
  await page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  assert.equal(kcalls(), 1);
  assert.match(await page.textContent('#gbar-what'), /after ChatGPT's reply · Resume: up to 1 call/);
  await page.click('#gbar-btn');
  await page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  assert.equal(kcalls(), 2);
  assert.equal(await page.isChecked('#gstep'), true);
  await page.uncheck('#gstep');
  assert.match(await page.textContent('#gbar'), /Resume: up to 4 calls/);
  await page.click('#gbar-btn'); await gWaitDone();
  assert.equal(kcalls(), 6);
  assert.match(await page.textContent('#gbar-what'), /Session \d+ calls · US\$\d+\.\d{4}/);
  await page.click('#gsetup-btn'); await page.fill('#g-cap', '40'); await page.press('#g-cap', 'Tab'); await page.click('#gsetup-close');
  ok('call cap: a send that could pass the cap is stopped before any call; Pause after every reply steps one reply at a time and stays ticked; the bar shows session spend');
  // a reply cut at Max characters says so, on screen and in the download
  await page.selectOption('#gmode', 'open');
  await page.click('#newchat');
  await page.click('#gsetup-btn'); await page.fill('#g-max', '5'); await page.press('#g-max', 'Tab'); await page.fill('#g-rounds', '1'); await page.press('#g-rounds', 'Tab'); await page.click('#gsetup-close');
  await page.click('#gbar-btn'); await gWaitDone();
  assert.equal(await page.textContent('#glog .gmsg .gbub'), 'aa sa…');
  assert.equal(await page.textContent('#glog .gmsg .cut-tag'), 'CUT AT 5 CHARACTERS');
  await page.click('#save');
  const [cutdl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.match(fs.readFileSync(await cutdl.path(), 'utf8'), /\*\*\d{2}:\d{2} Claude:\*\* aa sa… _\(cut at 5 characters\)_/);
  await page.click('#gsetup-btn'); await page.fill('#g-max', '200'); await page.press('#g-max', 'Tab'); await page.click('#gsetup-close');
  ok('a reply cut at Max characters is marked CUT AT n CHARACTERS, and the download says so');
  await page.click('#ctx-btn'); await page.fill('#gnote-text', ''); await page.click('#ctx-btn');
  await page.click('#newchat');
  // all-PASS stop
  await gModels('passer', 'passer');
  if (!(await page.isVisible('#gsetup'))) await page.click('#gsetup-btn');
  await page.fill('#g-rounds', '5');
  await page.press('#g-rounds', 'Tab'); if (await page.isVisible('#gsetup')) await page.click('#gsetup-close');
  const ap0 = seen.length;
  await page.click('#gbar-btn'); await gWaitDone();
  assert.equal(seen.slice(ap0).filter((x) => x.system && /group chat/.test(x.system)).length, 2);
  assert.match(await page.textContent('#gbar'), /Finished · 1 round.*Every AI passed in round 1.*4 more rounds/s);
  assert.match(await page.textContent('#glog'), /Every AI passed in round 1, so the run stopped there\. 4 rounds not spent\./);
  ok('all-PASS stop: a round where every AI passes ends the run and says how many rounds were not spent');
  await page.click('#newchat');
  // typing pause: a draft in the box holds the next turn; clearing it lets the run go on
  await gModels('slowg', 'slowg');
  const t0 = seen.length, tcalls = () => seen.slice(t0).filter((x) => x.system && /group chat/.test(x.system)).length;
  await page.click('#gbar-btn');
  await page.waitForSelector('#glog .gtype');
  await page.fill('#input', 'wait, let me think');
  await page.waitForFunction(() => gc.held && !document.querySelector('#glog .gtype'));
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(tcalls(), 1);
  assert.match(await page.textContent('#gbar'), /Waiting while you type\. Send or clear the box to go on\./);
  await page.fill('#input', '');
  await page.waitForFunction(() => !gc.held && document.querySelector('#glog .gtype'));
  assert.equal(tcalls(), 2);
  await page.click('#gbar-btn'); // Pause
  await page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  ok('typing pause: a draft holds the next turn (the reply in flight still lands); clearing it goes on');
  await page.click('#newchat');
  // v0.53.0: a long ChatGPT reply in Group chat takes several calls too; a failure shows what had arrived
  const was = await page.evaluate(() => { const w = gs.members.map((m) => ({ ...m })), r = gs.rounds; gs.rounds = 1; gs.members[0].prov = gs.members[1].prov = 'openai'; return { w, r }; });
  await gModels('bglong', 'bglost');
  const bgg = seen.length;
  await page.fill('#input', 'Say a lot.'); await page.press('#input', 'Enter'); await gWaitDone();
  assert.equal(await page.evaluate(() => gc.messages.find((m) => m.kind === 'ai').text), 'One two three four.');
  assert.match(await page.evaluate(() => gc.messages.find((m) => m.kind === 'error').text), /no longer had the rest of this reply.* What had arrived: One two$/);
  assert.equal(seen.slice(bgg).filter((b) => b.model === 'bglong').length, 3);
  ok('Group chat: a long ChatGPT reply takes several calls, and a failure shows what had arrived');
  await page.evaluate(({ w, r }) => { gs.members.forEach((m, i) => Object.assign(m, w[i])); gs.rounds = r; gSave(); gRender(); }, was);
  await page.click('#newchat');
  // v0.26.2: a first message (before Start) runs the full set of Rounds, not one round;
  // reasoning returned only encrypted sits in the quiet line, not the orange notice
  await gModels('ghid', 'claude-haiku-5-5');
  await page.click('#gsetup-btn'); await page.fill('#g-rounds', '2'); await page.press('#g-rounds', 'Tab'); await page.click('#gsetup-close');
  await page.fill('#input', 'Over to you.'); await page.press('#input', 'Enter');
  await gWaitDone();
  assert.match(await page.textContent('#gbar'), /Finished · 2 rounds/);
  assert.equal(await page.locator('#glog .gdiv').count(), 2);
  assert.match(await page.textContent('#glog .gmsg .t'), /reasoning hidden by the provider, billed as output/);
  assert.doesNotMatch(await page.textContent('#glog'), /which the page cannot show/);
  await page.click('#save');
  const [hiddl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  assert.match(fs.readFileSync(await hiddl.path(), 'utf8'), /ghid says ok _\(This reply also returned hidden reasoning, which the page cannot show\. It was billed\.\)_/);
  ok('a first message runs the set Rounds; encrypted reasoning goes in the quiet line and the download still names it');
  await page.click('#newchat');
  // v0.27.0: Pause after every round, then Resume or Stop; Rounds reads as "Stop after (rounds)"
  await gModels('claude-haiku-5-5', 'claude-haiku-5-5');
  await page.click('#gsetup-btn');
  assert.match(await page.textContent('#gsetup'), /Stop after \(rounds\)/);
  await page.fill('#g-rounds', '3'); await page.press('#g-rounds', 'Tab'); await page.click('#gsetup-close');
  await page.check('#gstepr');
  const n0 = (await page.evaluate(() => gs.members.length));
  assert.match(await page.textContent('#gbar'), new RegExp(`up to ${n0} calls?\\b`));
  assert.equal(await page.isHidden('#gbar-end'), true);
  await page.click('#gbar-btn');
  const roundPause = () => page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  await roundPause();
  assert.match(await page.textContent('#gbar'), /Paused · 1 of 3 rounds.*round 1 done/s);
  assert.equal(await page.locator('#glog .gdiv').count(), 1);
  assert.equal(await page.locator('#glog .gmsg').count(), n0);
  await page.click('#gbar-btn'); await roundPause();
  assert.match(await page.textContent('#gbar'), /Paused · 2 of 3 rounds/);
  assert.equal(await page.isVisible('#gbar-end'), true);
  await page.click('#gbar-end');
  assert.match(await page.textContent('#gbar'), /Finished · 2 rounds.*Next: up to \d+ calls?.*1 more round\s*$/s);
  assert.equal(await page.isHidden('#gbar-end'), true);
  assert.equal(await page.locator('#glog .gdiv').count(), 2);
  await page.uncheck('#gstepr');
  await page.click('#gbar-btn'); await gWaitDone();
  assert.match(await page.textContent('#gbar'), /Finished · 3 rounds.*3 more rounds\s*$/s);
  assert.equal(await page.locator('#glog .gdiv').count(), 3);
  ok('Pause after every round waits once every AI has spoken; Resume runs the next round, Stop ends the run there');
  await page.click('#newchat');
  // v0.29.0: Final rewrite, one extra call by the chosen member once the run ends
  await gModels('aa', 'rw');
  await page.click('#gsetup-btn');
  await page.fill('#g-rounds', '1'); await page.press('#g-rounds', 'Tab');
  const rwId = await page.evaluate(() => gs.members[1].id), rwName = await page.evaluate(() => gs.members[1].name);
  const nm = await page.evaluate(() => gs.members.length);
  assert.deepEqual((await page.$$eval('#g-final option', (os) => os.map((o) => o.value)))[0], '');
  await page.selectOption('#g-final', rwId);
  assert.match(await page.textContent('#gsetup'), /FINAL REWRITE[\s\S]*keeps your wording/);
  await page.fill('#g-cap', String(nm)); await page.press('#g-cap', 'Tab'); await page.click('#gsetup-close');
  assert.equal(JSON.parse(await page.evaluate(() => sessionStorage.getItem('ac-group'))).rewrite, rwId);
  assert.match(await page.textContent('#gbar'), new RegExp(`up to ${nm + 1} calls · final rewrite by ${rwName}`));
  await page.fill('#input', 'The old passage.\n\nIts second line.'); await page.press('#input', 'Enter');
  assert.match(await page.textContent('#gbar'), new RegExp(`Not sent: .* ${nm + 1} calls, over your cap of ${nm}`));
  await page.evaluate(() => { gs.callCap = 40; gSave(); gc.blocked = ''; gRender(); });
  const f0 = seen.length, fcalls = () => seen.slice(f0).filter((x) => x.system && /group chat/.test(x.system));
  await page.press('#input', 'Enter'); await gWaitDone();
  await page.waitForSelector('#glog .gmsg.gfinal');
  assert.equal(fcalls().length, nm + 1);
  const fp = fcalls().at(-1);
  assert.equal(fp.model, 'rw');
  assert.match(fp.messages.at(-1).content, /\n\nFinal rewrite\. The rounds are over[\s\S]*Where members disagreed and nobody conceded, keep the original wording\.[\s\S]*no longer than the original \(about 6 words\)[\s\S]*Original text, from Host's first message:\n<<<\nThe old passage\.\n\nIts second line\.\n>>>$/);
  assert.doesNotMatch(fp.messages.at(-1).content, /Your turn\. Aim for/);
  assert.equal(await page.textContent('#glog .gmsg.gfinal .gbub'), 'New passage.\n\nSecond para.');
  assert.match(await page.textContent('#glog .gmsg.gfinal .ghead'), /FINAL REWRITE/);
  assert.equal(await page.locator('#glog .gdiv').count(), 1);
  assert.match(await page.textContent('#gbar'), /Finished · 1 round/);
  assert.equal(await page.isVisible('#gbar-final'), true);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-final.png') });
  await page.click('#save');
  const [frdl] = await Promise.all([page.waitForEvent('download'), page.click('#save-md')]);
  const fmd = fs.readFileSync(await frdl.path(), 'utf8');
  assert.match(fmd, new RegExp(`- \\*\\*Final rewrite by:\\*\\* ${rwName}`));
  assert.match(fmd, new RegExp(`\\*\\*\\d{2}:\\d{2} ${rwName} \\(final rewrite\\):\\*\\*\\n\\nNew passage\\.\\n\\nSecond para\\.`));
  ok('Final rewrite: the chosen AI makes one extra call when the run ends, with the original text and the keep-disputed-wording rule; counted in the cap, shown and downloaded whole');
  // cap reached before the rewrite: the bar says so, and Final rewrite makes it later
  await page.evaluate(() => { gc.finalDue = true; gc.burst = 5; gc.burstCap = 5; });
  await page.evaluate(() => gFinal().then(() => gRender()));
  assert.match(await page.textContent('#gbar'), /Final rewrite not made: this send reached its cap of 5 calls\. Press Final rewrite/);
  await page.click('#gbar-final');
  await page.waitForFunction(() => document.querySelectorAll('#glog .gmsg.gfinal').length === 2 && !gc.typing);
  assert.doesNotMatch(await page.textContent('#gbar'), /Final rewrite not made/);
  // Stop before the end: no rewrite, and the bar says how to make one
  await page.click('#newchat');
  await page.evaluate(() => { gs.rounds = 3; gSave(); });
  await page.check('#gstepr');
  await page.click('#gbar-btn');
  await page.waitForFunction(() => /Paused/.test(document.getElementById('gbar-round').textContent) && !document.querySelector('#glog .gtype'));
  await page.click('#gbar-end');
  assert.match(await page.textContent('#gbar'), /Stopped before the final rewrite\. Press Final rewrite to make it\./);
  assert.equal(await page.locator('#glog .gmsg.gfinal').count(), 0);
  await page.uncheck('#gstepr');
  await page.evaluate(() => { gs.rewrite = ''; gSave(); gRender(); });
  assert.equal(await page.isHidden('#gbar-final'), true);
  ok('Final rewrite: a cap that blocks it is named in the bar, the button makes it later, and Stop skips it but says so');
  await page.click('#newchat');
  // v0.31.1: the parts of the mode engine that Open and Critic do not use, through a made-up mode
  // (round 1 hidden until it is over, then only the first AI; whole replies; two closing calls)
  await page.evaluate(() => {
    G_MODES.trial = { ...G_BASE, name: 'Trial', rounds: () => 2, order: (r) => (r === 1 ? gs.members.map((m) => m.id) : [gs.members[0].id]),
      sees: (member, m) => m.kind !== 'ai' || m.round < gc.round, whole: () => true, key: () => 'trial', line: () => 'Mode: Trial.', text: () => 'Trial',
      closers: () => [{ key: 'trialsum', member: gs.members[1] }, { key: 'final', member: gs.members[1] }] };
    G_CLOSERS.trialsum = { ...G_CLOSERS.final, label: 'Summary', tag: 'SUMMARY', mark: 'summary', lines: () => ['Sum it up.'], room: () => G_TOKENS };
    gs.mode = 'trial'; gs.maxChars = 5; gs.members[0].model = 'aa'; gs.members[1].model = 'rw'; gRender();
  });
  const e0 = seen.length, ecalls = () => seen.slice(e0).filter((x) => x.system && /group chat/.test(x.system));
  await page.click('#gbar-btn'); await gWaitDone();
  assert.deepEqual(ecalls().map((x) => x.model), ['aa', 'rw', ...Array(nm - 2).fill(0).map((_, i) => ecalls()[2 + i].model), 'aa', 'rw', 'rw']);
  assert.doesNotMatch(ecalls()[1].messages[0].content, /says ok/); // hidden in round 1
  assert.match(ecalls()[nm].messages.at(-1).content, /New messages since you last spoke:\n[^\n]*: rw says ok/); // and read once the round is over
  assert.match(ecalls().at(-2).messages.at(-1).content, /: aa says ok\n[^\n]*: aa says ok\n\nSum it up\.$/);
  assert.equal(await page.textContent('#glog .gmsg .gbub'), 'aa says ok'); // whole, though Max characters is 5
  assert.deepEqual(await page.$$eval('#glog .final-tag', (els) => els.map((e) => e.textContent)), ['SUMMARY', 'FINAL REWRITE']);
  // each AI's own turns are left out where a mode says so
  await page.evaluate(() => { G_MODES.trial.keeps = false; }); await page.click('#newchat');
  const e1 = seen.length; await page.click('#gbar-btn'); await gWaitDone();
  assert.ok(seen.slice(e1).filter((x) => x.system && /group chat/.test(x.system)).every((x) => x.messages.length === 1));
  await page.evaluate(() => { delete G_MODES.trial; delete G_CLOSERS.trialsum; gs.mode = 'open'; gs.maxChars = 200; gs.members[0].model = 'aa'; gSave(); }); await page.click('#newchat');
  ok('mode engine: a mode sets who speaks, what stays hidden until later, whole replies, its rounds and its closing calls');
  // v0.29.3: a long paste reaches every AI in full on every turn, and does not push out the replies
  const gpaste = 'PASTE-START ' + 'lorem ipsum '.repeat(1700) + 'PASTE-END'; // about 20,400 characters
  await page.evaluate(() => { gs.rounds = 4; gs.mode = 'critic'; gSave(); gRender(); });
  const gp0 = seen.length;
  await page.fill('#input', gpaste); await page.press('#input', 'Enter'); await gWaitDone();
  const pcalls = seen.slice(gp0).filter((x) => x.system && /group chat/.test(x.system));
  assert.equal(pcalls.length, nm * 4);
  for (const c of pcalls) {
    const all = c.messages.map((m) => m.content).join('\n');
    assert.equal(all.split(gpaste).length, 2, 'each call holds the paste whole, once');
    assert.doesNotMatch(all, /earlier messages omitted/);
    for (const m of c.messages) assert.deepEqual(Object.keys(m).sort(), ['content', 'role']);
  }
  assert.match(pcalls[1].messages[0].content, /PASTE-END\n[\s\S]* says ok/);
  assert.ok(pcalls.some((c) => c.messages.at(-1).content.includes('Your role in this group')));
  await page.evaluate(() => { gs.mode = 'open'; gSave(); gRender(); });
  await page.click('#newchat');
  ok('Group chat: a 20,000-character paste reaches every AI whole on every turn of every round, the critic included, with the replies after it');
  const fit = await page.evaluate(() => {
    const H = (text) => ({ kind: 'human', name: 'Host', text }), A = (text, final) => ({ kind: 'ai', name: 'B', text, final });
    const note = '(earlier messages omitted)', shape = (ms) => gCap(ms).map((l) => (l === note ? 'note' : l.slice(0, 8).trim()));
    const big = 'x'.repeat(30000), r = (k) => 'r' + k + 'y'.repeat(2990);
    const out = {
      edge: [11900, 12100].map((n) => gCap([H('x'.repeat(n)), A('one'), A('two')]).length),
      over: shape([A(r(1)), H(big), A(r(2)), A(r(3)), A(r(4)), A(r(5)), A(r(6))]),
      two: shape([H(big), H('and this')]),
      rewrite: shape([A(big, true), H('check it')]),
      old: shape([A(r(1)), A(r(2)), A(r(3)), A(r(4)), A(r(5))]),
    };
    // each AI's own history: a later paste outlives the older turns, and leaves room for the replies
    const h = [], add = (text, human) => { h.push({ role: 'user', content: text, human: !!human, own: human ? text.length : 0 }, { role: 'assistant', content: 'a' }); gTrim(h); };
    add('first', true);
    for (let k = 0; k < 5; k++) add('t' + k + 'z'.repeat(9000));
    add('PASTE' + 'p'.repeat(80000), true);
    out.after = h.filter((m) => m.role === 'user').map((m) => m.content.slice(0, 5));
    for (let k = 5; k < 25; k++) add('t' + k + 'z'.repeat(9000));
    out.later = h.filter((m) => m.role === 'user').map((m) => m.content.slice(0, 5).replace('z', '').replace(/z+$/, ''));
    out.pasteLen = h.find((m) => m.content.startsWith('PASTE')).content.length;
    add('newer', true); for (let k = 25; k < 33; k++) add('t' + k + 'z'.repeat(9000));
    out.replaced = h.some((m) => m.content.startsWith('PASTE'));
    for (let k = 0; k < 300; k++) add('s');
    out.turns = h.length; out.newer = h.some((m) => m.content === 'newer');
    out.alternates = h.every((m, i) => m.role === (i % 2 ? 'assistant' : 'user'));
    return out;
  });
  assert.deepEqual(fit.edge, [3, 3]);
  assert.deepEqual(fit.over, ['note', 'Host: xx', 'note', 'B: r3yyy', 'B: r4yyy', 'B: r5yyy', 'B: r6yyy']);
  assert.deepEqual(fit.two, ['Host: xx', 'Host: an']);
  assert.deepEqual(fit.rewrite, ['B (final', 'Host: ch']);
  assert.deepEqual(fit.old, ['note', 'B: r2yyy', 'B: r3yyy', 'B: r4yyy', 'B: r5yyy']);
  assert.deepEqual(fit.after, ['first', 't0zzz', 't1zzz', 't2zzz', 't3zzz', 't4zzz', 'PASTE']);
  assert.deepEqual(fit.later, ['first', 'PASTE', 't19', 't20', 't21', 't22', 't23', 't24']);
  assert.equal(fit.pasteLen, 80005);
  assert.equal(fit.replaced, false); assert.equal(fit.turns, 240); assert.equal(fit.newer, true); assert.equal(fit.alternates, true);
  ok('Group chat: older lines are trimmed first; what Gary wrote and a final rewrite stay whole, and his latest message stays in each AI\'s history');
  await page.click('#tab-ai');

  // v0.9.0: usage by person, Change password, Eric's read-only prices, tab-only settings
  extraMonth = [{ who: 'Eric', provider: 'qwen', model: 'qwen3.8-flash', calls: 2, tokens_in: 1000000, tokens_out: 0, estimated_calls: 0 }];
  await page.evaluate(() => loadMonth());
  await page.waitForFunction(() => /Eric1,000,000/.test(document.getElementById('people-table').textContent), null, { timeout: 5000 });
  if (await page.isHidden('#usage')) await page.click('#usage-btn');
  const pt = await page.$$eval('#people-table tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
  assert.equal(pt[1][0], 'Gary (you)'); assert.equal(pt[2][0], 'Eric'); assert.equal(pt[2][3], '0.1500');
  assert.equal(pt[3][0], 'Total'); assert.equal(pt[1][3], '6.00'); assert.equal(pt[3][3], '6.15');
  assert.match(await page.textContent('#usage-btn'), new RegExp('US\\$' + pt[3][3].replace('.', '\\.') + '$'));
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-usage-people.png') });
  ok("usage shows Gary's month, Eric's and the total, and the button shows the total");
  extraMonth = []; await page.click('#usage-btn');

  await say('keep me');
  await page.click('#pw-btn');
  assert.ok(await page.isVisible('#pw'));
  assert.match(await page.textContent('#pw-who'), /garyaichat@travelboard\.local/);
  await page.fill('#pw-cur', 'old-pass-1'); await page.fill('#pw-new', 'short'); await page.fill('#pw-new2', 'short'); await page.click('#pw-save');
  assert.match(await page.textContent('#pw-msg'), /at least 8 characters/);
  await page.fill('#pw-new', 'new-pass-22'); await page.fill('#pw-new2', 'new-pass-23'); await page.click('#pw-save');
  assert.match(await page.textContent('#pw-msg'), /not the same/);
  await page.fill('#pw-cur', 'wrong-pass'); await page.fill('#pw-new2', 'new-pass-22'); await page.click('#pw-save');
  await page.waitForFunction(() => /not right/.test(document.getElementById('pw-msg').textContent));
  assert.equal(authCalls.filter((c) => c[0] === 'user').length, 0);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-password-wrong.png') });
  await page.fill('#pw-cur', 'old-pass-1'); await page.click('#pw-save');
  await page.waitForFunction(() => /Password changed/.test(document.getElementById('pw-msg').textContent));
  const tok = authCalls.filter((c) => c[0] === 'token').at(-1)[1];
  assert.equal(tok.email, 'garyaichat@travelboard.local'); assert.equal(tok.password, 'old-pass-1');
  const upd = authCalls.filter((c) => c[0] === 'user' && c[1] === 'PUT').at(-1);
  assert.ok(upd, 'updateUser called'); assert.equal(upd[2].password, 'new-pass-22');
  assert.equal(await page.isVisible('#pw-fields'), false);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-password-done.png') });
  await page.click('#pw-cancel'); assert.equal(await page.isVisible('#pw'), false);
  assert.ok((await page.$$('.reply')).length > 0, 'chat still there');
  ok('Change password checks the current password, then saves the new one; the chat stays');

  // settings last for the tab only: an old localStorage pick is cleared, a new tab starts at the defaults
  await page.evaluate(() => { localStorage.setItem('ac-prov1', 'openai'); localStorage.setItem('ac-theme', 'dark'); });
  meNow = { name: 'Eric', email: 'ericaichat@travelboard.local', can_price: false, people: ['Eric', 'Gary'] };
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(base + '/');
  await p2.waitForSelector('#app:not([hidden])');
  assert.equal(await p2.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ac-')).length), 0);
  assert.equal(await p2.inputValue('#prov1'), 'anthropic'); assert.equal(await p2.inputValue('#model1'), 'claude-opus-5-5');
  assert.equal(await p2.getAttribute('#theme-btn', 'aria-label'), 'Theme: Auto. Click to change');
  ok('a new tab starts at the default AI and theme; nothing is left in localStorage');

  await p2.waitForFunction(() => /Eric/.test(document.getElementById('entry-code').textContent));
  await p2.click('#usage-btn');
  await p2.waitForSelector('#plist .prow[data-model]');
  const ro = await p2.$$eval('#plist .prow[data-model]', (rs) => rs.map((r) => [r.querySelector('input').readOnly, r.querySelector('.pact').hidden]));
  assert.ok(ro.length > 3 && ro.every(([a, b]) => a && b));
  assert.match(await p2.textContent('#prices-help'), /Gary sets the prices/);
  assert.doesNotMatch(await p2.textContent('#usage-note'), /Set a price/);
  await p2.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-eric-prices.png') });
  await p2.click('#usage-btn');
  await p2.fill('#input', 'hi from eric'); await p2.press('#input', 'Enter');
  await p2.waitForTimeout(50);
  await p2.waitForFunction(() => !document.getElementById('send').hidden && document.querySelectorAll('.cursor').length === 0);
  const eb = seen.filter((x) => !x.action).at(-1);
  assert.match(eb.system, /write a file for Eric/); assert.doesNotMatch(eb.system, /Gary/);
  ok('Eric sees the prices read-only, and the AIs are told they are writing for Eric');
  await p2.close();

  // a sign-in that is not an aichat member is signed out with a plain message
  meNow = null;
  const p3 = await ctx.newPage();
  p3.on('pageerror', (e) => errors.push(e.message));
  await p3.goto(base + '/');
  await p3.waitForFunction(() => /not for aichat/.test(document.getElementById('signin-err').textContent));
  assert.ok(await p3.isVisible('#signin')); assert.equal(await p3.isVisible('#app'), false);
  await p3.close();
  meNow = { name: 'Gary', email: 'garyaichat@travelboard.local', can_price: true, people: ['Eric', 'Gary'] };
  ok('a travelboard sign-in is refused and signed out');

  // the header line keeps the date and time live: move a fake clock on 2 minutes and it follows
  const p4 = await ctx.newPage();
  await p4.clock.install({ time: new Date(2026, 11, 3, 13, 54, 20) });
  await p4.goto(base + '/');
  assert.match(await p4.textContent('#entry-code'), /^AC · v\d+\.\d+\.\d+ · 03\/12\/26 · 1354 hrs/);
  await p4.clock.runFor(125000);
  assert.match(await p4.textContent('#entry-code'), /^AC · v\d+\.\d+\.\d+ · 03\/12\/26 · 1356 hrs/);
  await p4.close();
  ok('the header date and time stay live');

  // theme: one button cycles Auto, Light, Dark
  assert.equal(await page.getAttribute('#theme-btn', 'aria-label'), 'Theme: Auto. Click to change');
  await page.click('#theme-btn'); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await page.click('#theme-btn');
  assert.equal(await page.getAttribute('#theme-btn', 'aria-label'), 'Theme: Dark. Click to change');
  ok('the theme button cycles Auto, Light and Dark and says which is on');
  await page.waitForTimeout(400); await page.click('#newchat'); await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-empty-dark.png') });
  // narrow screen, dark theme
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false); ok('no sideways scroll at phone width');
  await page.click('#tab-group');
  assert.ok(await page.isVisible('#gmode'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.mouse.move(380, 780); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-group-phone-mode.png') });
  await page.click('#tab-ai');
  ok('phone: Group chat keeps the Mode picker in its bar with no sideways scroll');
  assert.ok(await page.isVisible('#aibar')); assert.equal(await page.isVisible('#chip1-btn'), false);
  assert.ok(await page.isVisible('#more')); assert.equal(await page.isVisible('#save'), false);
  await page.click('#more'); assert.ok(await page.isVisible('#m-save')); await page.click('#more');
  await page.click('#more'); await page.click('#m-usage');
  assert.ok(await page.isVisible('#plist .prow[data-model]'));
  assert.equal(await page.isVisible('#plist .phead'), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  // the list is drawn again when the prices arrive, so wait for a row that is on the page
  const card = await (await page.waitForFunction(() => { const r = document.querySelector('#plist .prow[data-model]'); return r && getComputedStyle(r).gridTemplateAreas; })).jsonValue();
  assert.match(card, /"ai set" "m m" "in out" "page act"/);
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-prices-phone.png') });
  await page.click('#more'); await page.click('#m-usage');
  ok('phone: Prices rows become stacked cards with no sideways scroll');
  await page.click('#aibar'); assert.ok(await page.isVisible('#chip1-btn'));
  if (await page.isVisible('#add2')) await page.click('#add2');
  await page.click('[data-mode="side"]'); await say('phone pair');
  const tabsShown = await page.locator('.pair').last().locator('.tabs').isVisible();
  const shown = await page.locator('.pair').last().locator('.reply').evaluateAll((els) => els.map((e) => getComputedStyle(e).display !== 'none'));
  assert.ok(tabsShown); assert.deepEqual(shown, [true, false]);
  await page.locator('.pair').last().locator('.tabs button').nth(1).click();
  assert.deepEqual(await page.locator('.pair').last().locator('.reply').evaluateAll((els) => els.map((e) => getComputedStyle(e).display !== 'none')), [false, true]);
  ok('phone: menu, one AI bar, and side-by-side replies under two tabs');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-phone-dark.png') });

  // Group chat (v0.11.0): a Gemini member gets a shared YouTube link as a video, once; the others as text
  const gvid = await page.evaluate(() => {
    const from = gc.messages.length, unread = (n) => gc.messages.slice(n);
    gc.messages.push({ kind: 'human', name: 'Host', text: 'watch https://youtu.be/abcdefghijk', atts: [], videos: ytLinks('https://youtu.be/abcdefghijk') });
    const gem = gAttach({ id: 'x1', prov: 'gemini', model: 'gemini-4-hydrogen' }, unread(from));
    const cla = gAttach({ id: 'x2', prov: 'anthropic', model: 'claude-haiku-5-5' }, unread(from));
    gBadVid.add('abcdefghijk');
    const bad = gAttach({ id: 'x1', prov: 'gemini', model: 'gemini-4-hydrogen' }, unread(from));
    gBadVid.clear(); gc.messages.pop();
    return { gem, cla, bad };
  });
  const gpart = await page.evaluate(() => {
    const from = gc.messages.length, unread = (n) => gc.messages.slice(n);
    const m = { kind: 'human', name: 'Host', text: 'watch https://youtu.be/abcdefghijk', atts: [], videos: [{ ...ytLinks('https://youtu.be/abcdefghijk')[0], start: 60, end: 120 }] };
    gc.messages.push(m);
    const gem = gAttach({ id: 'x1', prov: 'gemini', model: 'gemini-helium' }, unread(from)), line = gLine(m);
    m.videos[0].bad = true;
    const bad = gAttach({ id: 'x1', prov: 'gemini', model: 'gemini-helium' }, unread(from));
    gc.messages.pop();
    return { gem: gem.parts, extra: gem.extra[0], line, bad: bad.parts };
  });
  assert.deepEqual(gpart.gem, [{ type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk', start: 60, end: 120 }]);
  assert.match(gpart.extra, /only the part 1:00 to 2:00 is attached/); assert.match(gpart.line, /\[Part to watch: 1:00 to 2:00\]$/); assert.deepEqual(gpart.bad, []);
  ok('Group chat: a picked part goes to a Gemini member, and every AI is told which part it is');
  assert.deepEqual(gvid.gem.parts, [{ type: 'video', url: 'https://www.youtube.com/watch?v=abcdefghijk' }]);
  assert.deepEqual(gvid.cla.parts, []); assert.match(gvid.cla.extra[0], /Host shared the YouTube link https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk\. You cannot watch videos here/);
  assert.deepEqual(gvid.bad.parts, []); assert.match(gvid.bad.extra[0], /which Gemini could not watch/);
  ok('Group chat: a Gemini member gets a shared YouTube link as a video, the others as text; one it could not watch is not sent again');

  assert.deepEqual(await page.evaluate(() => [roomFor('', G_TOKENS, 'gemini-4-hydrogen'), roomFor('', G_TOKENS, 'mystery-1'), roomFor('low', G_TOKENS, 'gemini-4-hydrogen'), roomFor('', MAX_TOKENS, 'gemini-4-hydrogen')]), [16000, 4000, 8000, 16000]);
  ok('a model that thinks, left at Model default, gets the High reply room; one with no picker keeps the screen\'s room');
  assert.deepEqual(await page.evaluate(() => [PROVIDERS.gemini.models.includes('gemini-helium'), PROVIDERS.gemini.models[0], PROVIDERS.gemini.group, thinkChoices(thinkOpts('gemini-helium')), roomFor('xhigh', G_TOKENS, 'gemini-helium'), usd(costU('gemini-helium', { in: 1e6, out: 1e6 }))]),
    [true, 'gemini-helium', 'gemini-helium', ['', 'minimal', 'low', 'medium', 'high', 'xhigh'], 24000, '9.00']);
  ok('Gemini Helium is the Gemini default and group default, with five thinking levels and Hydrogen\'s price');
  assert.deepEqual(await page.evaluate(() => [skimText(7), skimText(1)]), ['skimmed the video: 7 looks', 'skimmed the video: 1 look']);
  ok('Helium\'s look count reads as a quiet line, not an output notice (v0.26.1)');
  assert.deepEqual(await page.evaluate(() => ['claude-opus-5-6', 'claude-sonnet-5-6'].map((m) => [PROVIDERS.anthropic.models.includes(m), thinkOpts(m).off, thinkOpts(m).dflt, usd(costU(m, { in: 1e6, out: 1e6 }))])),
    [[true, false, 'medium', '24.00'], [true, false, 'medium', '12.00']]);
  ok('Claude 5.6: both in the list, priced, thinking always on at Medium by default');

  // Landscape phone (v0.30.1): Gary's phone on its side is about 708 x 295 px of page
  const device = async (opts) => {
    const c = await browser.newContext(opts);
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.route('**/rest/v1/rpc/ac_me', (r) => json(r, meNow));
    await c.route('**/rest/v1/rpc/ac_prices_get', (r) => json(r, []));
    await c.route('**/rest/v1/rpc/ac_usage_summary', (r) => json(r, [
      { who: 'Gary', provider: 'anthropic', model: 'claude-sonnet-5-6', calls: 25, tokens_in: 41848, tokens_out: 13622, estimated_calls: 0 },
      { who: 'Gary', provider: 'anthropic', model: 'claude-opus-5-5', calls: 3, tokens_in: 93915, tokens_out: 25049, estimated_calls: 0 },
      { who: 'Gary', provider: 'openai', model: 'gpt-6.2-sol', calls: 3, tokens_in: 151101, tokens_out: 20309, estimated_calls: 0 }]));
    await c.addInitScript((fn) => { window.AC_FN_URL = fn; window.AC_TEST_TOKEN = 'test'; }, base + '/fn');
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/'); await p.waitForSelector('#app:not([hidden])');
    return p;
  };
  const shot = (p, f) => p.screenshot({ path: path.join(process.env.SHOTS || '/tmp', f) });
  const box = (p, sel) => p.$eval(sel, (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height }; });
  const fits = async (p, sel, H) => { const b = await box(p, sel); assert.ok(b.top >= 0 && b.bottom <= H + 0.5 && b.h > 0, `${sel} ${JSON.stringify(b)}`); };
  const noSide = async (p) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  const H = 295;
  const lp = await device({ viewport: { width: 708, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const id of ['#ctx-btn', '#newchat', '#more', '#aibar', '#input', '#send']) { assert.ok(await lp.isVisible(id), id); await fits(lp, id, H); }
  for (const id of ['#usage-btn', '#save', '#theme-btn', '#pw-btn', '#signout', '#hint-text']) assert.equal(await lp.isVisible(id), false, id);
  assert.ok((await box(lp, '#log')).h >= 130, 'room for the chat: ' + (await box(lp, '#log')).h);
  await noSide(lp); await shot(lp, 'ac-land-empty.png');
  await lp.tap('#input'); await lp.fill('#input', 'landscape hello'); await fits(lp, '#input', H); await fits(lp, '#send', H); await shot(lp, 'ac-land-typing.png');
  await lp.tap('#send'); await lp.waitForFunction(() => /landscape hello/.test(document.querySelector('.reply .body')?.textContent || '') && !document.querySelector('.cursor'));
  await shot(lp, 'ac-land-chat.png');
  await lp.tap('#more'); for (const id of ['#m-usage', '#m-signout']) await fits(lp, id, H);
  await shot(lp, 'ac-land-menu.png');
  const at = await lp.$eval('#log', (l) => l.scrollTop);
  await lp.tap('#m-usage'); await lp.waitForFunction(() => /41,848/.test(document.getElementById('usage-table').textContent));
  assert.ok((await box(lp, '#usage')).h >= 230, 'usage fills the page'); assert.equal(await lp.isVisible('#send'), false);
  assert.match(await lp.textContent('#usage-table'), /claude-sonnet-5-60041,84813,6220\.2199/);
  await noSide(lp); await shot(lp, 'ac-land-usage.png');
  await lp.$eval('#usage', (u) => { u.scrollTop = 200; }); await fits(lp, '#usage .panel-close', H);
  await lp.tap('#usage .panel-close');
  assert.equal(await lp.isVisible('#usage'), false); assert.ok(await lp.isVisible('#send'));
  assert.equal(await lp.$eval('#log', (l) => l.scrollTop), at, 'the chat keeps its place');
  await lp.tap('#ctx-btn'); await fits(lp, '#ctx-text', H); await fits(lp, '#ctx-load', H); await shot(lp, 'ac-land-instructions.png');
  await lp.tap('#ctx .panel-close'); assert.equal(await lp.isVisible('#ctx'), false);
  await lp.tap('#aibar'); await lp.tap('#add2'); await shot(lp, 'ac-land-ais.png');
  await lp.tap('#chip2-btn'); await fits(lp, '#pick2', H); await fits(lp, '[data-close="2"]', H); await fits(lp, '#think2', H); await shot(lp, 'ac-land-picker.png');
  await lp.tap('[data-close="2"]'); await lp.tap('[data-mode="side"]'); await lp.tap('#aibar');
  await lp.fill('#input', 'pair'); await lp.tap('#send');
  await lp.waitForFunction(() => document.querySelectorAll('.pair .reply').length === 2 && !document.querySelector('.cursor'));
  assert.deepEqual(await lp.$$eval('.pair .reply', (els) => els.map((e) => getComputedStyle(e).display !== 'none')), [true, true]);
  await noSide(lp); await shot(lp, 'ac-land-pair.png');
  await lp.tap('#tab-group'); for (const id of ['#gmode', '#gbar-btn', '#input', '#send']) await fits(lp, id, H);
  await noSide(lp); await shot(lp, 'ac-land-group.png'); assert.ok((await box(lp, '#glog')).h >= 90, 'room for the group chat: ' + (await box(lp, '#glog')).h);
  await lp.tap('#gtiles'); assert.ok(await lp.isVisible('#gsetup-close')); await shot(lp, 'ac-land-setup.png'); await lp.tap('#gsetup-close');
  ok('landscape phone: the three icon buttons, a short header, a full-page Usage with Close, and room for the chat');
  // the same phone upright keeps its layout, and wide screens keep the toolbar
  await lp.setViewportSize({ width: 360, height: 640 }); await lp.tap('#tab-ai');
  assert.ok(await lp.isVisible('#more')); assert.ok(await lp.isVisible('#hint-text')); assert.equal(await lp.isVisible('#usage .panel-close'), false);
  assert.ok((await box(lp, '#tab-ai')).top > (await box(lp, '#entry-code')).top, 'version line above the toggle');
  await lp.context().close();
  for (const [what, o] of [['tablet on its side', { viewport: { width: 1024, height: 680 }, hasTouch: true, isMobile: true }], ['short desktop window', { viewport: { width: 1000, height: 400 } }]]) {
    const w = await device(o);
    for (const id of ['#usage-btn', '#save', '#signout', '#chip1-btn']) assert.ok(await w.isVisible(id), what + ' ' + id);
    for (const id of ['#more', '#aibar', '.panel-close']) assert.equal(await w.isVisible(id), false, what + ' ' + id);
    await w.click('#usage-btn'); assert.equal(await w.isVisible('#usage .panel-close'), false); assert.ok(await w.isVisible('#send'));
    await w.context().close();
  }
  ok('upright phone, tablet and short desktop window keep their layouts');
  assert.deepEqual(errors, []); ok('no page errors');
  await browser.close(); server.close();
  console.log(`\n${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
