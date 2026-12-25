// Group chat's roles and new modes (v0.32.0 on), the page in headless Chromium against fake replies:
// no AI is called. Open and Critic with no roles are held by checks/group-golden.cjs.
// node checks/modes.test.cjs        SHOTS=<dir> also writes screenshots
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const line = (o) => JSON.stringify(o) + '\n';
let calls = [], reply = null, n = 0;
const ok = (m) => { n++; console.log('ok ' + m); };
const lastOf = (b) => { const l = b.messages.at(-1).content; return typeof l === 'string' ? l : l[0].text; };
const allOf = (b) => b.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content[0].text)).join('\n');
function mock(body, res) {
  if (body.action === 'models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"models":[]}'); }
  calls.push(body);
  const r = (reply && reply(body, lastOf(body), calls.length)) || {};
  if (r.error) { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify(r)); }
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  res.end((r.lines || []).map(line).join('') + line({ t: r.t || `${body.model} reply ${calls.length}` }) + line({ done: true, usage: { in: 100, out: 20, ...(r.usage || {}) } }));
}
const server = http.createServer((req, res) => {
  if (req.url === '/fn') {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); return res.end(); }
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => mock(JSON.parse(b), res)); return;
  }
  const f = path.join(ROOT, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const AI = (id, prov = 'openai', more = {}) => ({ id, name: id.toUpperCase(), prov, model: 'm' + id, persona: '', ...more });
const shots = process.env.SHOTS;

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  let page, errors = [];
  // a fresh tab with this Set up
  async function open(setup, view = { width: 1280, height: 860 }) {
    if (page) await page.context().close();
    assert.deepEqual(errors, []);
    calls = []; reply = null;
    const ctx = await browser.newContext({ viewport: view, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await ctx.route('**/rest/v1/rpc/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await ctx.addInitScript(([fn, s]) => {
      window.AC_FN_URL = fn; window.AC_TEST_TOKEN = 'test';
      if (!sessionStorage.getItem('ac-group')) sessionStorage.setItem('ac-group', JSON.stringify(s));
    }, [base + '/fn', { groupName: 'Discussion', maxChars: 200, humanName: 'Host', ...setup }]);
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(base + '/'); await page.waitForSelector('#app:not([hidden])'); await page.click('#tab-group');
  }
  const settle = () => page.waitForFunction(() => !gLooping && !gc.typing && (gc.status !== 'running' || gc.held));
  const go = async () => { await page.click('#gbar-btn'); await settle(); };
  const text = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
  const tags = () => page.$$eval('#glog .gmsg', (els) => els.map((e) => [e.querySelector('.who').textContent, (e.querySelector('.crit-tag,.final-tag') || {}).textContent || '']));
  const lines = () => page.evaluate(() => gc.messages.filter((m) => m.kind === 'system').map((m) => m.text));
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };
  const roleIn = (b) => (lastOf(b).match(/Your role in this group: (Steelman swap|Steelman|Devil's advocate|Fact-checker|Summariser)[.,]/) || [])[1] || '';

  // ---------- roles (v0.32.0) ----------
  await open({ rounds: 2, members: [AI('a', 'anthropic', { role: 'steelman' }), AI('b', 'gemini', { role: 'devil' }), AI('c')] });
  await go();
  assert.deepEqual(calls.map((c) => c.model + ' ' + roleIn(c)), ['ma Steelman', "mb Devil's advocate", 'mc ', 'ma Steelman', "mb Devil's advocate", 'mc ']);
  assert.deepEqual((await tags()).slice(0, 3), [['A', 'STEELMAN'], ['B', "DEVIL'S ADVOCATE"], ['C', '']]);
  assert.deepEqual(await lines(), ["Roles now. A: Steelman; B: Devil's advocate."]);
  assert.match(allOf(calls[2]), /\[System\] Roles now\. A: Steelman; B: Devil's advocate\./);
  assert.ok(calls.every((c) => !('search' in c)));
  await page.evaluate(() => { delete gs.members[0].role; gs.members[2].role = 'swap'; gSave(); gRender(); });
  await go();
  assert.match(lastOf(calls[6]), /\[System\] You are not the Steelman now, so speak as yourself\./);
  assert.equal(roleIn(calls[8]), 'Steelman swap');
  assert.match((await lines()).at(-1), /^Roles now\. B: Devil's advocate; C: Steelman swap\.$/);
  ok('roles: each member is told its own role every turn, the room is told who has which, and a role taken off is named once');

  // rotation: the turning roles move round by round; Fact-checker and Summariser stay
  await open({ rounds: 3, turnRoles: true, members: [AI('a', 'anthropic', { role: 'steelman' }), AI('b', 'gemini', { role: 'devil' }), AI('c'), AI('d', 'qwen', { role: 'fact' })] });
  await go();
  const per = [0, 1, 2].map((r) => Object.fromEntries(calls.slice(r * 4, r * 4 + 4).map((c) => [c.model, roleIn(c)])));
  for (const r of per) { assert.equal(r.md, 'Fact-checker'); assert.deepEqual(['ma', 'mb', 'mc'].map((m) => r[m]).sort(), ['', "Devil's advocate", 'Steelman']); }
  for (const m of ['ma', 'mb', 'mc']) assert.equal(new Set(per.map((r) => r[m])).size, 3, m + ' has each role once in three rounds');
  // with the critic's seat turning as well, no role is lost or given to the critic
  await open({ mode: 'critic', critic: 'round', rounds: 4, turnRoles: true, members: [AI('a', 'anthropic', { role: 'steelman' }), AI('b', 'gemini', { role: 'devil' }), AI('c'), AI('d', 'qwen')] });
  await go();
  for (let r = 0; r < 4; r++) {
    const round = calls.slice(r * 4, r * 4 + 4);
    assert.deepEqual(round.slice(0, 3).map(roleIn).sort(), ['', "Devil's advocate", 'Steelman'], `round ${r + 1}`);
    assert.equal(roleIn(round[3]), '', 'the critic, last, has no role');
    assert.match(lastOf(round[3]), /Your role in this group: /);
  }
  ok('Rotate roles each round moves Steelman, Steelman swap and Devil\'s advocate among the AIs; Fact-checker stays, and the critic of the round has none');

  // a critic in a turning seat: its role rests that round, then comes back
  await open({ mode: 'critic', critic: 'round', rounds: 3, members: [AI('a', 'anthropic', { role: 'devil' }), AI('b', 'gemini'), AI('c')] });
  await go();
  const seats = (await tags()).map((t) => t.join(' ').trim());
  assert.equal(seats.filter((s) => s === 'A CRITIC').length, 1);
  assert.equal(seats.filter((s) => s === "A DEVIL'S ADVOCATE").length, 2);
  // a named critic takes no role at all, and the choice is kept for later
  await open({ mode: 'critic', critic: 'a', rounds: 1, members: [AI('a', 'anthropic', { role: 'devil' }), AI('b', 'gemini', { role: 'steelman' })] });
  await go();
  assert.deepEqual((await tags()).map((t) => t.join(' ')).sort(), ['A CRITIC', 'B STEELMAN']);
  await page.click('#gsetup-btn');
  const member = async (k) => { await page.evaluate((i) => { gOpenId = gs.members[i].id; renderSetup(); }, k); };
  await member(0);
  assert.equal(await page.isDisabled('.f-role'), true);
  assert.equal(await page.inputValue('.f-role'), 'devil');
  assert.match(await text('.gs-rolenote'), /^A is the Critic for the whole run, so it takes no role\. The role you picked comes back/);
  await page.selectOption('#gmode', 'open'); await member(0);
  assert.equal(await page.isDisabled('.f-role'), false);
  ok('Critic: a role rests while its AI holds the turning seat; a named critic takes no role and keeps the choice');

  // ---------- Set up ----------
  await open({ rounds: 1, members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'qwen')] });
  await page.click('#gsetup-btn'); await member(0);
  assert.deepEqual(await page.$$eval('.f-role option', (o) => o.map((x) => x.textContent)), ['None', 'Steelman', 'Steelman swap', "Devil's advocate", 'Fact-checker', 'Summariser']);
  assert.equal(await page.inputValue('.f-role'), '');
  assert.equal(await page.isHidden('.f-searchwrap'), true);
  assert.equal(await page.isDisabled('#g-turnroles'), true);
  await page.selectOption('.f-role', 'fact');
  assert.equal(await page.isVisible('.f-search'), true);
  assert.equal(await page.isChecked('.f-search'), false, 'web search starts off');
  assert.equal(await page.isDisabled('.f-search'), false);
  assert.match(await text('.gs-searchnote'), /Off unless you tick it\. Up to 3 searches a turn at US\$0\.0100? each/);
  await page.check('.f-search');
  await shot('roles-setup');
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')).members[0].search), true);
  await page.selectOption('.f-prov', 'gemini');
  assert.equal(await page.evaluate(() => 'search' in gs.members[0]), false, 'another provider starts without the tick');
  assert.equal(await page.inputValue('.f-role'), 'fact');
  assert.equal(await page.isDisabled('.f-search'), true);
  assert.equal(await page.isChecked('.f-search'), false);
  assert.match(await text('.gs-searchnote'), /^Not for Gemini yet: Google gives no way to limit the searches in one call.*Gemini still checks from what it knows\.$/);
  await shot('roles-setup-gemini');
  await page.selectOption('.f-prov', 'openai');
  await page.check('.f-search'); await page.selectOption('.f-role', 'devil'); await page.selectOption('.f-role', 'fact');
  assert.equal(await page.isChecked('.f-search'), false, 'the tick does not come back with the role');
  await page.selectOption('.f-role', 'sum'); await member(1);
  assert.match((await page.$$eval('.f-role option:disabled', (o) => o.map((x) => x.textContent))).join(), /^Summariser \(.+ has it\)$/);
  await page.selectOption('.f-role', 'steelman');
  assert.equal(await page.isDisabled('#g-turnroles'), false);
  assert.match(await page.textContent('#g-critic option:disabled'), /\(Summariser\)/);
  ok('Set up: no role and no search by default; the tick shows for a Fact-checker only, greyed out for Gemini with the reason; one Summariser');

  // what comes back from a saved setup is checked
  const clean = (ms, more = {}) => page.evaluate(([m, x]) => gSanitize({ ...gs, members: m, ...x }), [ms, more]);
  const c1 = await clean([AI('a', 'gemini', { role: 'fact', search: true }), AI('b', 'openai', { role: 'devil', search: true }), AI('c', 'anthropic', { role: 'factweb' }), AI('d', 'qwen', { role: 'sum' }), AI('e', 'grok', { role: 'sum' }), AI('f', 'openai', { role: 'fact', search: 'yes' }), AI('g', 'openai', { role: 'constructor' })]);
  assert.deepEqual(c1.members.map((m) => [m.role || '', 'search' in m]), [['fact', false], ['devil', false], ['', false], ['sum', false], ['', false], ['fact', false], ['', false]]);
  ok('a saved setup cannot switch web search on for another AI or role, nor name an unknown role or a second Summariser');

  // ---------- Fact-checker, no search ----------
  await open({ rounds: 1, members: [AI('a'), AI('b', 'gemini', { role: 'fact', search: true }), AI('c', 'deepseek', { role: 'fact' })] });
  await go();
  for (const c of calls.slice(1)) {
    assert.equal('search' in c, false);
    assert.match(lastOf(c), /Fact-checker, without web search\.[\s\S]*"looks wrong", "can't confirm", "no problem seen"[\s\S]*Never say that anything is verified/);
  }
  assert.deepEqual((await tags())[1], ['B', 'FACT-CHECK, NO SEARCH']);
  assert.match((await lines())[0], /B: Fact-checker \(no web search\)/);
  ok('Fact-checker with search off: any AI, never asked to search, told its three marks and never to say verified');

  // ---------- Fact-checker with search ----------
  await open({ rounds: 2, maxChars: 120, rewrite: 'f', members: [AI('a'), { ...AI('f', 'anthropic', { role: 'fact', search: true }), model: 'claude-sonnet-5-5' }, AI('c', 'gemini')] });
  let turn = 0;
  reply = (b, last) => (b.search ? (++turn === 1 ? { lines: [{ query: 'THF peroxide limit' }, { src: { url: 'https://example.org/thf', title: 'THF data' } }, { src: { url: 'javascript:alert(1)', title: 'bad' } }],
    t: `A's claim: source found ([Peroxides](https://example.org/a/${'x'.repeat(200)})).`, usage: { in: 9000, out: 100, search: 2, pages: 8000 } } : { t: '[pass]' }) : /Final rewrite/.test(last) ? { t: 'Rewritten.' } : null);
  await page.fill('#input', 'My text about THF.'); await page.click('#send'); await settle();
  assert.deepEqual(calls.map((c) => c.search === true), [false, true, false, false, true, false, false], "only the ticked AI's own turns search, never its closing call");
  assert.match(lastOf(calls[1]), /Fact-checker, with web search\.[\s\S]*at most 3 times[\s\S]*"source found"/);
  const fact = page.locator('#glog .gmsg', { hasText: 'source found' }).first();
  assert.match(await fact.textContent(), /FACT-CHECK, WEB/);
  assert.equal((await fact.locator('.gbub').textContent()).trim(), "A's claim: source found (Peroxides)."); // links do not use up Max characters
  assert.match(await fact.locator('.gsrc').textContent(), /Searched for: THF peroxide limit/);
  assert.deepEqual(await fact.locator('.gsrc a').evaluateAll((as) => as.map((a) => [a.textContent, a.href.slice(0, 26), a.rel])), [['THF data', 'https://example.org/thf', 'noopener noreferrer'], ['Peroxides', 'https://example.org/a/xxxx', 'noopener noreferrer']]);
  assert.match(await fact.textContent(), /2 web searches/);
  assert.match(lastOf(calls[2]), /source found \(Peroxides\)\. \[sources: THF data https:\/\/example\.org\/thf; bad javascript/); // the others get the links
  const bar = await text('#gbar');
  assert.match(bar, /of which web search: 2 web searches US\$0\.0?20*, about 8 000 page tokens US\$0\.0160?/);
  // total: 6 other calls are unpriced made-up models; the fact-checker's tokens, plus the fee
  const spend = await page.evaluate(() => { const w = gSession.web; return { w, fee: costOf('claude-sonnet-5-5:search', 2, 0), all: useParts('claude-sonnet-5-5', { in: 9000, out: 100, search: 2, pages: 8000 }) }; });
  assert.equal(spend.w.n, 2); assert.ok(Math.abs(spend.fee - 0.02) < 1e-9);
  assert.deepEqual(spend.all, [{ model: 'claude-sonnet-5-5', in: 9000, out: 100 }, { model: 'claude-sonnet-5-5:search', in: 2, out: 0 }]);
  assert.ok(await page.$eval('#gbar-what', (e) => e.scrollWidth <= e.clientWidth + 1 && e.clientHeight >= 16), 'the search fee reads whole on a desktop');
  await shot('roles-search');
  await fact.locator('.gcopy').click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /source found \(Peroxides\)\.\n\nSources:\nTHF data: https:\/\/example\.org\/thf/);
  const md = await page.evaluate(() => gMarkdown());
  assert.match(md, /role: Fact-checker with web search/);
  assert.match(md, /2 web searches: THF peroxide limit; sources: \[THF data\]\(https:\/\/example\.org\/thf\)/);
  // searched but linked nothing, and a pass that was billed for a search: both say so
  reply = (b) => (b.search ? { t: 'No problem.', usage: { search: 1, pages: 500 } } : null);
  await page.click('#newchat'); await page.evaluate(() => { gs.rounds = 1; gs.rewrite = ''; gSave(); }); await go();
  assert.match(await page.locator('#glog .gsrc .none').textContent(), /searched but linked no source/);
  reply = (b) => (b.search ? { lines: [{ query: 'boiling point' }], t: '[pass]', usage: { search: 1, pages: 500 } } : null);
  await page.click('#newchat'); await go();
  assert.match(await page.locator('#glog .gpill', { hasText: 'passed' }).textContent(), /read it and passed \(1 web search\)/);
  reply = (b) => (b.search ? { error: 'no_search', status: 400, message: 'anthropic answered 400: web search is not enabled' } : null);
  await page.click('#newchat'); await go();
  assert.match(await text('#glog'), /F couldn't reply: .*would not let claude-sonnet-5-5 search the web\. Untick Search the web/);
  assert.match(await text('#gchips'), /web search not available|F/);
  ok('Fact-checker with search on: only its own turns search; sources, searches, fee and page tokens are shown, copied and downloaded; a refusal is explained');

  // ---------- Summariser ----------
  await open({ mode: 'critic', critic: 'round', rounds: 2, rewrite: 'a', callCap: 8, members: [AI('a'), AI('s', 'gemini', { role: 'sum' }), AI('c', 'qwen')] });
  reply = (b, last) => (/^Summary\. The rounds are over/m.test(last) ? { t: 'Agreed\n- THF works.\n\nStill open\n- Cost.' + ' long'.repeat(80) } : null);
  assert.match(await text('#gbar'), /up to 8 calls · .*summary by S/i);
  await go();
  assert.equal(calls.length, 8); // 3 AIs, 2 rounds, the summary, the final rewrite
  assert.deepEqual(calls.map((c) => c.model).slice(-2), ['ms', 'ma']);
  const st = (await tags()).map((t) => t.join(' ').trim());
  assert.ok(!st.includes('S CRITIC')); assert.equal(st.at(-2), 'S SUMMARY'); assert.equal(st.at(-1), 'A FINAL REWRITE');
  const sm = await page.$$eval('#glog .gmsg .gbub', (e) => e.at(-2).textContent);
  assert.ok(sm.length > 400 && sm.startsWith('Agreed\n- THF works.\n\nStill open'), 'the summary is whole and keeps its lines');
  assert.match(allOf(calls.at(-1)), /S \(summary\): Agreed/);
  await shot('roles-summary');
  await page.evaluate(() => { gs.callCap = 7; gSave(); gRender(); });
  const before = calls.length; await page.click('#newchat'); await page.click('#gbar-btn'); await settle();
  assert.equal(calls.length, before, 'the cap counts the summary');
  assert.match(await text('#gbar'), /over your cap of 7/);
  ok('Summariser: never the critic, one extra call after the last round, before the final rewrite, whole, and counted in the cap');

  // the phone
  await open({ rounds: 1, members: [{ ...AI('f', 'anthropic', { role: 'fact', search: true }), model: 'claude-sonnet-5-5' }, AI('b', 'gemini', { role: 'steelman' })] }, { width: 390, height: 844 });
  reply = (b) => (b.search ? { lines: [{ query: 'THF peroxide limit' }, { src: { url: 'https://example.org/thf', title: 'THF data' } }], t: 'source found.', usage: { in: 9000, search: 2, pages: 8000 } } : null);
  await page.evaluate(() => gStart()); await settle();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.isVisible('#gbar-what'), true);
  assert.ok(await page.$eval('#gbar-what', (e) => e.scrollWidth <= e.clientWidth + 1 && e.clientHeight >= 16), 'the session spend reads whole');
  await shot('roles-phone');
  await page.evaluate(() => { gOpenSetup(false); gOpenId = gs.members[0].id; renderSetup(); });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('.f-search').scrollIntoViewIfNeeded(); await shot('roles-phone-setup');
  ok('roles fit a phone');

  await browser.close(); server.close();
  assert.deepEqual(errors, []);
  console.log(`\n${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
