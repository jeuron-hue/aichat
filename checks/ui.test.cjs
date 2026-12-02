// aichat page checks in headless Chromium, with ac-chat replaced by a local mock.
// node checks/ui.test.cjs   (Playwright preinstalled; no network needed)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const seen = []; // bodies the mock function received
function mockFn(body, res) {
  seen.push(body);
  if (body.action === 'models') {
    if (body.provider === 'qwen') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'no_key', message: 'The AC_QWEN_API_KEY secret is not set in Supabase.' })); }
    res.writeHead(200, { 'content-type': 'application/json' });
    const lists = { anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'], openai: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.5'] };
    return res.end(JSON.stringify({ models: (lists[body.provider] || []).map((id) => ({ id })) }));
  }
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
  await ctx.addInitScript((fn) => { window.AC_FN_URL = fn; window.AC_TEST_TOKEN = 'test'; }, base + '/fn');
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  let n = 0; const ok = (m) => { n++; console.log('ok', m); };
  const lastReplies = (k) => page.$$eval('.reply', (els, k) => els.slice(-k).map((e) => ({ who: e.querySelector('.who').textContent, body: e.querySelector('.body').textContent, html: e.querySelector('.body').innerHTML, status: e.querySelector('.status').textContent, err: e.querySelector('.errbox').textContent })), k);
  const idle = () => page.waitForFunction(() => !document.getElementById('send').hidden && document.querySelectorAll('.cursor').length === 0);
  const say = async (t) => { await page.fill('#input', t); await page.press('#input', 'Enter'); await page.waitForTimeout(50); await idle(); };

  await page.goto(base + '/');
  await page.waitForSelector('#app:not([hidden])');
  ok('signed-in view shows');
  await page.waitForFunction(() => [...document.querySelectorAll('#model1 option')].some((o) => o.value === 'claude-fable-5-2'));
  ok('live model list loads into the picker');
  assert.equal(await page.inputValue('#model1'), 'claude-opus-5-5');

  // single AI
  await say('hello one');
  let r = await lastReplies(1);
  assert.equal(r[0].who, 'Claude'); assert.match(r[0].body, /anthropic\/claude-opus-5-5 heard: hello one/);
  assert.match(r[0].html, /<strong>/);
  let b = seen.filter((s) => !s.action).at(-1);
  assert.deepEqual(b.messages, [{ role: 'user', content: 'hello one' }]); assert.equal(b.system, undefined);
  ok('single AI streams a markdown reply');
  await say('second');
  b = seen.filter((s) => !s.action).at(-1);
  assert.deepEqual(b.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  ok('single AI keeps its own history');

  // side by side
  await page.click('#add2');
  await page.waitForFunction(() => [...document.querySelectorAll('#model2 option')].some((o) => o.value === 'gpt-5.5'));
  const before = seen.length;
  await say('both of you');
  r = await lastReplies(2);
  assert.deepEqual(r.map((x) => x.who), ['Claude', 'ChatGPT']);
  assert.match(r[1].body, /openai\/gpt-6.2-sol heard: both of you/);
  const sent = seen.slice(before).filter((s) => !s.action);
  const gpt = sent.find((s) => s.provider === 'openai');
  assert.deepEqual(gpt.messages.map((m) => m.role), ['user', 'user', 'user']); // never sees Claude's replies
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
  assert.ok(await page.isVisible('#again'));
  const b3 = seen.length;
  await page.click('#again'); await page.waitForTimeout(50); await idle();
  const again = seen.slice(b3).filter((s) => !s.action);
  assert.deepEqual(again.map((s) => s.provider), ['anthropic', 'openai']);
  assert.match(again[0].messages.at(-1).content, /^\[ChatGPT\]: /);
  ok('another round: Claude responds to ChatGPT, then ChatGPT again');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-wide-light.png') });

  // same provider twice gets numbered names
  await page.selectOption('#prov2', 'anthropic');
  await say('twins');
  r = await lastReplies(2);
  assert.deepEqual(r.map((x) => x.who), ['Claude (1)', 'Claude (2)']);
  ok('same provider in both slots is numbered');

  // stop
  await page.selectOption('#model2', '__other__');
  await page.fill('#custom2', 'slow');
  await page.fill('#input', 'stop me'); await page.press('#input', 'Enter');
  await page.waitForSelector('#stop:not([hidden])');
  await page.waitForTimeout(900);
  await page.click('#stop'); await idle();
  r = await lastReplies(1);
  assert.equal(r[0].status, 'Stopped');
  ok('Stop ends a reply and marks it Stopped');

  // provider error shown, chat carries on
  await page.click('#drop2');
  await page.selectOption('#prov1', 'openai');
  await page.selectOption('#model1', '__other__'); await page.fill('#custom1', 'boom');
  await say('fail please');
  r = await lastReplies(1);
  assert.equal(r[0].status, 'Failed'); assert.match(r[0].err, /no such model/);
  ok('a provider error shows as Failed with its message');

  // provider without a key: suggested list still offered
  await page.selectOption('#prov1', 'qwen');
  await page.waitForTimeout(200);
  const qopts = await page.$$eval('#model1 optgroup', (g) => g.map((x) => x.label));
  assert.deepEqual(qopts, ['Suggested (live list not loaded)']);
  assert.equal(await page.inputValue('#model1'), 'qwen-max'); assert.equal(await page.isVisible('#custom1'), false);
  ok('no key for a provider: suggested ids still offered');

  // nothing about the chat stored in the browser
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  assert.ok(!/hello one|both of you|discuss X|heard/.test(stored), 'chat text in storage');
  ok('no chat text in localStorage or sessionStorage');

  // new chat clears
  await page.click('#newchat');
  assert.equal(await page.$$eval('.reply', (e) => e.length), 0);
  ok('New chat clears the screen');

  // narrow screen, dark theme
  await page.click('[data-theme-set="dark"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await page.setViewportSize({ width: 390, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false); ok('no sideways scroll at phone width');
  await page.screenshot({ path: path.join(process.env.SHOTS || '/tmp', 'ac-phone-dark.png') });

  assert.deepEqual(errors, []); ok('no page errors');
  await browser.close(); server.close();
  console.log(`\n${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
