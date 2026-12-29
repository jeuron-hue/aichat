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
  const f = path.join(ROOT, req.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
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
  assert.equal(await page.isDisabled('.f-search'), false, 'Gemini Helium, the default, may search');
  assert.equal(await page.isChecked('.f-search'), false);
  assert.match(await text('.gs-searchnote'), /^Off unless you tick it\. Gemini is asked for at most 3 searches a turn, but Google has no way to hold it to that, so a turn can cost more\. US\$0\.0140? each at full price/);
  await shot('roles-setup-gemini');
  await page.selectOption('.f-prov', 'openai');
  await page.check('.f-search'); await page.selectOption('.f-role', 'devil'); await page.selectOption('.f-role', 'fact');
  assert.equal(await page.isChecked('.f-search'), false, 'the tick does not come back with the role');
  await page.selectOption('.f-role', 'sum'); await member(1);
  assert.match((await page.$$eval('.f-role option:disabled', (o) => o.map((x) => x.textContent))).join(), /^Summariser \(.+ has it\)$/);
  await page.selectOption('.f-role', 'steelman');
  assert.equal(await page.isDisabled('#g-turnroles'), false);
  assert.match(await page.textContent('#g-critic option:disabled'), /\(Summariser\)/);
  ok('Set up: no role and no search by default; the tick shows for a Fact-checker only, off for Gemini Helium too, with a warning that Google has no limit; one Summariser');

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

  // ---------- Debate team (v0.33.0) ----------
  const five = () => [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'qwen'), AI('d', 'deepseek'), AI('j', 'openai')];
  const who = () => calls.map((c) => c.model.slice(1)).join('');
  const job = (b) => (lastOf(b).match(/Your role in this group: debater on the (FOR|AGAINST) team/) || [])[1] || (/^Verdict\. /m.test(lastOf(b)) ? 'JUDGE' : /Your role in this group: Fact-checker/.test(lastOf(b)) ? 'FACT' : '');
  const judge = (first) => (b) => (job(b) === 'JUDGE' ? { t: `${first}\nThe FOR team answered every point.\n\nAGAINST never backed up its cost figure.` } : null);
  // the coin tosses of a debate, in order: which side opens, then the sides if they are drawn (true: heads)
  const toss = (...heads) => page.evaluate((h) => { const real = Math.random; Math.random = () => (h.length ? (h.shift() ? 0.1 : 0.9) : real()); }, heads);
  const sides = () => page.evaluate(() => gc.messages.filter((m) => ['for', 'against'].includes(m.job)).map((m) => m.job[0]).join(''));
  await open({ mode: 'debate', members: five() });
  await toss(true);
  assert.match(await text('#gbar'), /5 AIs · 3 rounds · up to 13 calls · Debate team mode · judge's verdict by J/);
  await page.click('#gbar-btn');
  assert.match(await text('#gbar'), /Write the debate topic in Set up, or send it as your message\./);
  assert.equal(calls.length, 0);
  reply = judge('WINNER: FOR');
  await page.fill('#input', 'Flow chemistry beats batch'); await page.click('#send'); await settle();
  // auto seats: a, c for; b, d against. FOR won the toss to open; strict turns, across rounds too
  assert.equal(who(), 'abcd' + 'abcd' + 'abcd' + 'j');
  assert.deepEqual(calls.map(job), [...'xxxxxx'].flatMap(() => ['FOR', 'AGAINST']).concat('JUDGE'));
  assert.equal((await lines())[0], 'Coin toss for the opening: the FOR team speaks first.');
  assert.equal(await page.evaluate(() => gc.messages.findIndex((m) => m.kind === 'system')), 0, 'the toss is the first thing in the chat');
  assert.match(lastOf(calls[1]), /find the strongest point it has made so far in the whole debate that nobody on your team has answered/);
  assert.match(lastOf(calls[1]), /never announce what you are doing \("new point"/);
  assert.match(lastOf(calls[0]), /one topic: "Flow chemistry beats batch"\. Your team says yes to it.*With you on the team: C\. The AGAINST team: B, D\. J judges at the end\./);
  assert.match(lastOf(calls[1]), /Your team says no to it: argue that it is wrong/);
  for (const c of calls.slice(0, -1)) assert.doesNotMatch(lastOf(c).replace('Do not reply [pass].', ''), /\[pass\]/, 'a debater is never offered a pass');
  assert.match(allOf(calls[0]), /\[System\] Mode: Debate team\. Topic: "Flow chemistry beats batch"\. For: A, C\. Against: B, D\. Judge: J, who speaks once, when the rounds are over\./);
  const v = lastOf(calls.at(-1));
  for (let i = 1; i <= 12; i++) assert.ok(v.includes(`reply ${i}\n`), 'the judge reads turn ' + i);
  assert.match(v, /A \(FOR team\): /); assert.match(v, /B \(AGAINST team\): /);
  assert.match(v, /The FOR team said yes to it: A, C\. The AGAINST team said no to it: B, D\./);
  assert.match(v, /The topic's own instructions come first\. Look for what the group notice, the topic or anything marked "Added to the topic" asks of the judge/);
  assert.match(v, /Where it differs from anything below, it wins/);
  assert.match(v, /Pick one winner\. A draw is not allowed, unless the topic allows one\. Your first line must be exactly "WINNER: FOR" or "WINNER: AGAINST"/);
  assert.match(v, /If the topic says what it must cover, cover that and nothing else\. If not, write about 200 words at most/);
  assert.doesNotMatch(v, /words at most \(much longer|texting in a chat app|no explanations/, "the chat's own length and form rules are not told to the judge");
  assert.ok(calls.every((c) => !('search' in c)), 'nobody searches the web');
  assert.deepEqual((await tags()).slice(0, 2), [['A', 'FOR'], ['B', 'AGAINST']]);
  assert.deepEqual((await tags()).at(-1), ['J', "JUDGE'S VERDICT: FOR WINS"]);
  assert.match(await text('#gbar'), /Finished · 3 rounds · Verdict: the FOR team wins/);
  assert.equal(await page.$$eval('#glog .gmsg .gbub', (e) => e.at(-1).textContent.includes('\n\nAGAINST never')), true, 'the verdict keeps its paragraphs');
  await shot('debate-verdict');
  const doc = await page.evaluate(() => gMarkdown());
  assert.match(doc, /- \*\*Mode now:\*\* Debate team\n- \*\*Debate topic:\*\* Flow chemistry beats batch\n- \*\*For:\*\* A, C\n- \*\*Against:\*\* B, D\n- \*\*Judge:\*\* J\n- \*\*Sides:\*\* as set in Set up\n- \*\*Opened by:\*\* the FOR team, by coin toss\n/);
  assert.match(doc, /Coin toss for the opening: the FOR team speaks first\./);
  assert.match(doc, /J \(judge's verdict\):\*\*\n\nWINNER: FOR/);
  assert.equal(await page.evaluate(() => JSON.stringify({ ...sessionStorage }).includes('Flow chemistry')), false, 'the topic is not stored');
  ok('Debate team: a toss picks the side that opens, the teams alternate strictly across rounds, hold their side, and the judge reads it all and names a winner');

  // more rounds: the sides stay, the judge decides again, and changes its mind
  reply = judge('**Winner: AGAINST**');
  await page.click('#gbar-btn'); await settle();
  assert.equal(calls.length, 26);
  assert.equal(who().slice(13), 'abcd' + 'abcd' + 'abcd' + 'j');
  assert.match(await sides(), /^(fa){12}$/);
  assert.match(await text('#gbar'), /Verdict: the AGAINST team wins/);
  reply = judge('Both were good.');
  await page.click('#gbar-final'); await settle();
  assert.equal(calls.length, 27);
  assert.match((await lines()).at(-1), /J did not name a winner in the form asked for, so none is marked/);
  assert.deepEqual((await tags()).at(-1), ['J', "JUDGE'S VERDICT"]);
  assert.match(await text('#gbar'), /Verdict given, but no winner named/);
  await page.click('#newchat');
  assert.equal(await page.evaluate(() => gc.debate), null);
  ok('Debate team: more rounds bring a new verdict, and a verdict with no winner says so');

  // seats: not enough AIs, the judge's maker, the Fact-checker's neutral seat, the topic field
  await open({ mode: 'debate', members: five().slice(0, 3) });
  assert.match(await text('#gbar'), /Debate team needs 2 AIs on each team and a judge: 5 AIs\. You have 3, so add 2 in Set up\./);
  await page.fill('#input', 'x'); await page.click('#send');
  assert.equal(calls.length, 0); assert.equal(await page.inputValue('#input'), 'x', 'the message stays in the box');
  await open({ mode: 'debate', roundsBy: { debate: 1 }, rounds: 7, members: [AI('a', 'openai'), AI('f', 'gemini', { role: 'fact' }), AI('b', 'anthropic'), AI('c', 'openai'), AI('d', 'amazon'), AI('e', 'amazon')] });
  assert.equal(await page.evaluate(() => gSeated('judge')[0].id), 'b', 'the judge comes from the one maker on neither team');
  await page.click('#gsetup-btn');
  await page.fill('#g-topic', 'Tea beats coffee');
  assert.match(await text('#g-debate-note'), /^B judges, and its maker is on neither team\./);
  assert.equal(await page.inputValue('#g-rounds'), '1');
  await page.fill('#g-rounds', '2'); await page.press('#g-rounds', 'Tab');
  assert.deepEqual(await page.evaluate(() => [gs.rounds, gs.roundsBy.debate]), [7, 2], 'Debate team has its own number of rounds');
  assert.equal(await page.isDisabled('#g-final'), true); assert.equal(await page.isDisabled('#g-critic'), true); assert.equal(await page.isDisabled('#g-critic-text'), true);
  const seat = (id) => `.ds-row[data-id="${id}"] select`;
  assert.equal(await page.$eval(seat('f'), (e) => e.value), 'fact');
  await page.selectOption(seat('c'), 'judge');
  assert.match(await text('#g-debate-note'), /C judges, but A on a team comes from the same maker\./);
  await page.selectOption(seat('b'), 'judge');
  assert.equal(await page.evaluate(() => gs.members.filter((m) => m.side === 'judge').length), 1, 'one judge');
  await page.selectOption(seat('a'), 'against'); await page.selectOption(seat('d'), 'against');
  assert.deepEqual(await page.evaluate(() => Object.fromEntries(gSeats())), { a: 'against', d: 'against', b: 'judge', f: 'fact', c: 'for', e: 'for' });
  await member(0);
  assert.equal(await page.isDisabled('.f-role'), true);
  assert.match(await text('.gs-rolenote'), /^A is on the AGAINST team for the whole run, so it takes no role\./);
  await member(1);
  assert.equal(await page.isDisabled('.f-role'), false);
  assert.deepEqual(await page.$$eval('.f-role option:not(:disabled)', (o) => o.map((x) => x.value)), ['', 'fact'], 'only the Fact-checker is allowed');
  assert.equal(await page.isDisabled('.f-search'), true, 'another Gemini model cannot search here either');
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-debate').offsetTop - 70; });
  await shot('debate-setup');
  reply = judge('WINNER: AGAINST');
  await toss(false); await go();
  assert.equal((await lines())[0], 'Coin toss for the opening: the AGAINST team speaks first.');
  assert.equal(who(), 'acdef' + 'acdef' + 'b');
  assert.equal(job(calls[4]), 'FACT'); assert.equal(job(calls.at(-2)), 'FACT', 'the Fact-checker speaks last before the judge');
  assert.match(lastOf(calls[0]), /one topic: "Tea beats coffee"/);
  assert.equal(await page.isDisabled('#g-topic'), true); assert.equal(await page.isDisabled(seat('a')), true);
  assert.match(await text('#g-topic-note'), /The topic and the seats stay as they are until New chat\./);
  ok('Debate team: seats, a neutral judge where there is one, the Fact-checker last in each round, other roles and settings greyed out');

  // drawing the sides (v0.40.0): whole teams by one coin toss, or the AIs shuffled one by one.
  // Either way the toss for the opening is a separate one.
  const seated = () => page.evaluate(() => { const s = Object.fromEntries(gc.debate.seats); return Object.keys(s).filter((k) => s[k] === 'for').sort().join('') + '|' + Object.keys(s).filter((k) => s[k] === 'against').sort().join(''); });
  const picked = [AI('a', 'anthropic', { side: 'for' }), AI('b', 'gemini', { side: 'for' }), AI('c', 'qwen', { side: 'against' }), AI('d', 'deepseek', { side: 'against' }), AI('j', 'openai'), AI('f', 'gemini', { role: 'fact' })];
  await open({ mode: 'debate', roundsBy: { debate: 2 }, members: picked });
  await page.click('#gsetup-btn');
  assert.deepEqual(await page.$$eval('#g-draw option', (o) => o.map((x) => x.textContent)), ['As picked in Seats', 'Coin toss, teams stay together', 'Shuffle the AIs one by one']);
  assert.equal(await page.inputValue('#g-draw'), '');
  await page.selectOption('#g-draw', 'teams');
  assert.match(await text('#g-draw-note'), /one coin toss gives each whole team its side\. A separate toss picks the side that opens\./);
  assert.equal(await page.$eval('.ds-row[data-id="a"] select', (e) => e.selectedOptions[0].textContent), 'Team 1');
  assert.match(await text('#gchips'), /TEAM 1[\s\S]*TEAM 2/); assert.doesNotMatch(await text('#gchips'), /AGAINST/);
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')).draw), 'teams');
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-debate').offsetTop - 70; });
  await shot('debate-draw');
  reply = judge('WINNER: FOR');
  const got = new Set();
  for (const [opens, swap] of [[true, false], [true, true], [false, false], [false, true]]) {
    calls = [];
    await toss(opens, swap);
    await page.evaluate(() => { $('g-topic').value = 'T'; }); await go();
    const [f, a] = swap ? ['C, D', 'A, B'] : ['A, B', 'C, D'], o = opens ? 'FOR' : 'AGAINST';
    assert.equal(await seated(), swap ? 'cd|ab' : 'ab|cd', 'the teams stay together');
    assert.equal((await lines())[0], `Coin toss for the sides, teams kept together: ${f} argue FOR and ${a} argue AGAINST. Coin toss for the opening: the ${o} team speaks first.`);
    assert.match(await sides(), opens ? /^(fa){4}$/ : /^(af){4}$/);
    assert.equal(who(), (opens !== swap ? 'acbdf' : 'cadbf').repeat(2) + 'j');
    assert.match(await page.evaluate(() => gMarkdown()), new RegExp(`Sides:\\*\\* coin toss, teams kept together\\n- \\*\\*Opened by:\\*\\* the ${o} team, by coin toss`));
    if (!swap && !opens) await shot('debate-toss');
    got.add(await seated() + o);
    await page.click('#newchat');
  }
  assert.equal(got.size, 4, 'the two tosses are apart');
  for (let i = 0; i < 12; i++) { await page.evaluate(() => { $('g-topic').value = 'T'; gMode().begin(''); }); got.add('real ' + await seated()); await page.click('#newchat'); }
  assert.ok(got.has('real ab|cd') && got.has('real cd|ab'), 'both ways come up');
  ok('Debate team: a coin toss for whole teams keeps each team together, a separate toss picks who opens, and both are shown first in the chat');

  const drawn = new Set();
  for (let i = 0; i < 8; i++) {
    if (i) await page.click('#newchat');
    else await open({ mode: 'debate', roundsBy: { debate: 1 }, draw: 'ais', members: picked });
    if (!i) { assert.match(await text('#gchips'), /DRAWN AT START/); reply = judge('WINNER: FOR'); }
    await page.evaluate(() => { $('g-topic').value = 'T'; });
    await go();
    const s = await page.evaluate(() => Object.fromEntries(gc.debate.seats));
    assert.equal(s.j, 'judge'); assert.equal(s.f, 'fact');
    assert.equal(Object.values(s).filter((x) => x === 'for').length, 2); assert.equal(Object.values(s).filter((x) => x === 'against').length, 2);
    drawn.add('abcd'.split('').map((k) => s[k][0]).join(''));
    assert.match((await lines())[0], /^Sides drawn AI by AI: \w, \w argue FOR and \w, \w argue AGAINST\. Coin toss for the opening: the (FOR|AGAINST) team speaks first\.$/);
  }
  assert.ok(drawn.size > 1, 'the draw varies');
  ok('Debate team: the AIs are shuffled one by one when that is picked, afresh for each New chat');

  // uneven teams: strict turns still, so the smaller team goes round again; the count and the cap agree
  const uneven = [AI('a', 'anthropic', { side: 'for' }), AI('b', 'gemini', { side: 'for' }), AI('c', 'qwen', { side: 'against' }), AI('d', 'deepseek', { side: 'against' }), AI('e', 'grok', { side: 'against' }), AI('j', 'openai', { side: 'judge' })];
  await open({ mode: 'debate', callCap: 18, members: uneven });
  await page.click('#gsetup-btn'); await page.evaluate(() => { $('g-topic').value = 'T'; });
  assert.match(await text('#gbar'), /up to 19 calls/);
  assert.match(await text('#g-debate-note'), /The teams are 2 against 3, so the smaller team's AIs speak more often to keep the turns even: 6 calls a round\./);
  await page.click('#gbar-btn'); assert.match(await text('#gbar'), /up to 19 calls, over your cap of 18/); assert.equal(calls.length, 0);
  await page.evaluate(() => { gs.callCap = 19; }); await toss(true); reply = judge('WINNER: DRAW'); await go();
  assert.equal(who(), 'acbdae' + 'bcadbe' + 'acbdae' + 'j'); assert.match(await sides(), /^(fa){9}$/);
  assert.match(await text('#gbar'), /Verdict: a draw/); assert.deepEqual((await tags()).at(-1), ['J', "JUDGE'S VERDICT: DRAW"]);
  // an AI that drops out: its team mate takes its turns, so the teams still alternate
  await open({ mode: 'debate', roundsBy: { debate: 2 }, members: uneven }); await page.evaluate(() => { $('g-topic').value = 'T'; }); await toss(true);
  reply = (b) => (b.model === 'ma' ? { error: 'no_credit' } : judge('WINNER: FOR')(b)); await go();
  assert.equal(who(), 'acbdbe' + 'bcbdbe' + 'j'); assert.match(await sides(), /^(fa){6}$/);
  // stopped halfway through a round, then more rounds: the side that did not speak last goes on
  await open({ mode: 'debate', roundsBy: { debate: 1 }, members: uneven }); await page.evaluate(() => { $('g-topic').value = 'T'; $('gstep').checked = true; }); await toss(true); await go();
  await page.click('#gbar-end'); await page.evaluate(() => { $('gstep').checked = false; }); reply = judge('WINNER: FOR'); await go();
  assert.equal(who(), 'a' + 'cbdaeb' + 'j'); assert.match(await sides(), /^(fa)+f$/);
  ok('Debate team: uneven teams, an AI that drops out and a run stopped halfway all keep the teams alternating, within the call cap');

  // the judge gets his own instructions with the message, and a second verdict still puts them first
  await open({ mode: 'debate', roundsBy: { debate: 1 }, members: five() });
  await page.fill('#input', 'Tea beats coffee.\n\nJUDGE\nPick a winner. Then give the one fact that decided it, in 30 words.');
  reply = judge('WINNER: AGAINST'); await page.click('#send'); await settle();
  assert.match(lastOf(calls.at(-1)), /JUDGE\nPick a winner\. Then give the one fact that decided it, in 30 words\.[\s\S]*Verdict\. [\s\S]*The topic's own instructions come first\./);
  await page.click('#gbar-final'); await settle();
  assert.match(lastOf(calls.at(-1)), /The topic's own instructions come first\./); assert.match(allOf(calls.at(-1)), /in 30 words\./);
  assert.equal(await page.evaluate(() => JSON.stringify({ ...sessionStorage }).includes('30 words')), false);
  ok("Debate team: judge instructions in the topic reach the judge and win over the standard ones");

  // ten seats, in this mode only; the cap; a team that cannot speak; no switching while it runs
  const ten = [...'abcdefgh'].map((k, i) => AI(k, i % 2 ? 'gemini' : 'anthropic')).concat(AI('j', 'openai'), AI('x', 'qwen', { role: 'fact' }));
  await open({ mode: 'debate', members: ten, callCap: 27 });
  assert.equal(await text('#gcount'), '10 of 10 AIs');
  assert.match(await page.$eval('#gmode option[value="open"]', (o) => o.textContent + o.disabled), /^Open \(takes up to 8 AIs\)true$/);
  await page.evaluate(() => { $('g-topic').value = 'T'; });
  await page.click('#gbar-btn');
  assert.match(await text('#gbar'), /Not sent: This could make up to 28 calls, over your cap of 27/);
  assert.equal(calls.length, 0); assert.equal(await page.evaluate(() => gc.debate), null);
  await page.evaluate(() => { gs.callCap = 40; });
  await shot('debate-ten');
  await page.evaluate(() => { $('gstepr').checked = true; }); await go();
  assert.equal(calls.length, 9);
  assert.equal(await page.$eval('#gmode option[value="open"]', (o) => o.disabled), true);
  await page.click('#gbar-end');
  assert.match(await text('#gbar'), /Stopped before the judge's verdict\. Press Judge's verdict to make it\./);
  await page.click('#gbar-final'); await settle(); assert.equal(calls.length, 10); assert.equal(job(calls.at(-1)), 'JUDGE');
  await open({ mode: 'debate', roundsBy: { debate: 2 }, members: five() });
  await page.evaluate(() => { $('g-topic').value = 'T'; });
  reply = (b) => (['mb', 'md'].includes(b.model) ? { error: 'no_credit' } : null);
  await toss(true); await go();
  assert.equal(who(), 'abcd');
  assert.match(await text('#gbar'), /Paused · round 2 of 2 · A whole team is out of credit, failing or gone\. Fix it, then Resume\./);
  await page.click('#gbar-end'); await page.click('#gbar-final'); await settle();
  assert.equal(calls.length, 4, 'no verdict is bought on a debate with one side');
  assert.match(await text('#gbar'), /Judge's verdict not made: the AGAINST team has said nothing yet\./);
  ok('Debate team: up to 10 AIs, the judge counted in the cap, and no calls spent once a team cannot speak');

  // from another mode in the same chat, and a long topic is pointed at, not repeated
  await open({ mode: 'open', rounds: 1, members: five() });
  await go(); assert.equal(calls.length, 5);
  await page.selectOption('#gmode', 'debate');
  const long = 'Topic. ' + 'word '.repeat(150);
  await toss(true); await page.fill('#input', long); await page.click('#send'); await settle();
  assert.equal(calls.length, 5 + 13, 'a debate started by a message gets its full rounds');
  assert.equal(who().slice(5, 9), 'abcd');
  assert.match(lastOf(calls[5]), /one topic: the one in the message marked "Topic"\. Your team/);
  assert.match(allOf(calls[5]), /Topic: Topic\. word word/);
  assert.equal(await page.isDisabled('#gmode'), false);
  await page.selectOption('#gmode', 'open'); await page.fill('#input', 'thanks'); await page.click('#send'); await settle();
  assert.equal(calls.length, 18 + 5);
  assert.equal(job(calls.at(-1)), '');
  ok('Debate team can start in a chat that is already going, and hand back to Open');

  // nobody is in the room (v0.40.0): no name, no host, no person in anything a debater or the judge gets
  const sent = (list = calls) => list.map((c) => c.system + '\n' + JSON.stringify(c.messages)).join('\n');
  const alone = (list, why) => assert.doesNotMatch(sent(list), /Zanzibar|\bHost\b|real person|human|just spoke/i, why);
  const people = [...five(), AI('f', 'gemini', { role: 'fact' })];
  await open({ mode: 'debate', humanName: 'Zanzibar', roundsBy: { debate: 2 }, members: people });
  assert.equal(await page.getAttribute('#input', 'placeholder'), 'Add to the topic…');
  assert.equal(await text('#gheard'), 'The AIs are not told that you are here.');
  reply = judge('WINNER: FOR');
  await page.setInputFiles('#pick-file', { name: 'facts.txt', mimeType: 'text/plain', buffer: Buffer.from('Tea has caffeine') });
  await page.waitForFunction(() => pending.length === 1);
  await toss(true); // the FOR team opens, so the first call goes to an AI that cannot watch the video
  await page.fill('#input', 'Tea beats coffee https://www.youtube.com/watch?v=abcdefghijk'); await page.evaluate(() => { $('gstepr').checked = true; });
  await page.click('#send'); await settle();
  await page.evaluate(() => { $('gstepr').checked = false; });
  await page.fill('#input', 'Only count cost'); await page.click('#send'); await page.click('#gbar-btn'); await settle();
  assert.equal(calls.length, 11);
  alone(calls, 'Gary is not in the room');
  assert.match(allOf(calls[0]), /\nTopic: Tea beats coffee/); assert.match(allOf(calls[0]), /The topic shared the YouTube link/); assert.match(allOf(calls[0]), /\[File facts\.txt from the topic\]\nTea has caffeine/);
  assert.match(lastOf(calls[5]), /\nAdded to the topic: Only count cost/);
  assert.match(lastOf(calls.at(-1)), /Topic: Tea beats coffee[\s\S]*Added to the topic: Only count cost[\s\S]*Verdict\./);
  for (const c of calls) if (job(c) !== 'FACT') assert.doesNotMatch(c.system, /\[pass\]/);
  assert.deepEqual(await page.$$eval('#glog .gtopic .who', (e) => e.map((x) => x.textContent)), ['Topic', 'Added to the topic']);
  assert.match((await lines())[0], /^Coin toss/);
  const rec = await page.evaluate(() => gMarkdown());
  assert.match(rec, /\d\d:\d\d Topic:\*\* Tea beats coffee/); assert.match(rec, /\d\d:\d\d Added to the topic:\*\* Only count cost/); assert.match(rec, /\*\*You:\*\* not in the room/); assert.doesNotMatch(rec, /Zanzibar/);
  await page.evaluate(() => { $('glog').scrollTop = 0; }); await shot('debate-topic');
  // back in Open he is introduced as ever, and what he adds is his own
  await page.selectOption('#gmode', 'open'); await page.fill('#input', 'thanks all'); await page.click('#send'); await settle();
  assert.match(lastOf(calls.at(-6)), /There is also a real person in the group, \\?"Zanzibar\\?", who just spoke for the first time\./); assert.match(lastOf(calls.at(-6)), /Zanzibar: thanks all/);
  // from Open into a debate: the AIs start again without what they were told of him
  await open({ mode: 'open', humanName: 'Zanzibar', rounds: 1, members: five() });
  await page.fill('#input', 'Which drink is best'); await page.click('#send'); await settle();
  assert.match(sent(), /a real person in the group/);
  const k = calls.length;
  await page.selectOption('#gmode', 'debate'); reply = judge('WINNER: FOR'); await page.fill('#input', 'Tea beats coffee'); await page.click('#send'); await settle();
  assert.equal(calls.length, k + 13); alone(calls.slice(k), 'nor after another mode');
  assert.match(allOf(calls[k]), /Earlier in this chat: Which drink is best/);
  assert.match(allOf(calls.slice(k).find((c) => c.model === 'ma')), /A: ma reply 1/, 'its own earlier reply is still there');
  await page.selectOption('#gmode', 'open'); await page.fill('#input', 'and now'); await page.click('#send'); await settle();
  assert.match(lastOf(calls.at(-5)), /Zanzibar: and now/); assert.match(allOf(calls.at(-5)), /a real person/);
  ok('Debate team: nobody is told a person is in the room; the message is a Topic card, later ones are added to it, and Open is as before');

  // ---------- test switches (v0.46.0): Cross-examination, Debaters know the scoring, Opens ----------
  const SC = (f, a) => `FOR: answers ${f}/10, evidence ${f}/10, honesty ${f}/10\nAGAINST: answers ${a}/10, evidence ${a}/10, honesty ${a}/10`;
  const duo = () => [AI('a', 'anthropic', { side: 'against' }), AI('b', 'gemini', { side: 'against' }), AI('j', 'openai', { side: 'judge' }), AI('c', 'qwen', { side: 'for' }), AI('d', 'deepseek', { side: 'for' })];
  const roleText = (b) => lastOf(b).slice(lastOf(b).indexOf('Your role in this group: ')).split('\n\n')[0];
  const debate = async (switches, members = duo(), more = {}) => {
    await open({ mode: 'debate', members, ...(switches ? { switches: { debate: switches } } : {}), ...more });
    reply = judge('WINNER: AGAINST\n' + SC(6, 8)); await page.evaluate(() => { $('g-topic').value = 'Tea beats coffee'; });
  };
  const HEAD = /^(Your role[\s\S]*?never switch or call it a draw\. )([\s\S]*?)(Go straight to the point:[\s\S]*)$/;
  // all off, against the switches set to what the mode does anyway: nothing changes
  await debate(null); await toss(false); await go();
  const plain = calls.map((c) => JSON.stringify(c.messages)), plainTexts = calls.map(roleText);
  assert.equal(who(), 'acbd'.repeat(3) + 'j');
  assert.ok(plain.every((x) => !/ross-examination|judge scores each team|Test switch|last round|weighing up|third speech|judge's question|counts? each point once|point counts once/i.test(x)), 'nothing of the switches reaches an AI while they are off');
  assert.match(lastOf(calls.at(-1)), /against the team that made it\. Count a dodged question against the team that dodged it, more than an honest admission\./);
  assert.match(lastOf(calls.at(-1)), /the page reads the result from it\. Your second and third lines must be the scores, in exactly this form with your own numbers: "FOR: answers N\/10, evidence N\/10, honesty N\/10" and "AGAINST: [^"]*"\. [\s\S]*The winning team must have the higher total\. These three lines always come first, even if the topic lists what the verdict must cover\.\nThen the verdict itself/);
  assert.match(await text('#gbar'), /Verdict: the AGAINST team wins, 24 to 18 ·/);
  assert.match(await page.evaluate(() => gMarkdown()), /- \*\*Test switch, Cross-examination:\*\* Off\n- \*\*Test switch, Cross-examination question:\*\* Weakest claim\n- \*\*Test switch, Reply shape:\*\* Prose\n- \*\*Test switch, Debaters know the scoring:\*\* Off\n- \*\*Test switch, Opens:\*\* Coin toss\n- \*\*Test switch, Last round:\*\* In turn\n- \*\*Test switch, Format:\*\* Rounds\n- \*\*Test switch, Ending:\*\* Speeches\n- \*\*Test switch, Repeats:\*\* Free\n/);
  // Set up: folded, this mode's switches only, fixed from the start until New chat
  await debate(null); await page.click('#gsetup-btn');
  assert.equal(await page.isVisible('#g-tests summary'), true); assert.equal(await page.$eval('#g-tests', (e) => e.open), false);
  await page.click('#g-tests summary');
  assert.deepEqual(await page.$$eval('#g-tests-rows select', (l) => l.map((x) => [x.parentNode.firstChild.textContent, [...x.options].map((o) => o.textContent).join('/'), x.value])),
    [['Cross-examination', 'Off/On', 'Off'], ['Cross-examination question', 'Weakest claim/Commit', 'Weakest claim'], ['Reply shape', 'Prose/Point first', 'Prose'], ['Debaters know the scoring', 'Off/On', 'Off'], ['Opens', 'Coin toss/FOR/AGAINST', 'Coin toss'], ['Last round', 'In turn/Closed', 'In turn'], ['Format', 'Rounds/Varsity', 'Rounds'], ['Ending', "Speeches/Judge's questions/None", 'Speeches'], ['Repeats', 'Free/Count once', 'Free']]);
  const sw = (k, v) => page.selectOption(`#g-tests-rows select[data-key="${k}"]`, v);
  await sw('cross', 'On'); await sw('opens', 'AGAINST');
  assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')).switches), { debate: { cross: 'On', opens: 'AGAINST' } });
  assert.match(await text('#g-debate-note'), /Round 2 is a cross-examination: each team asks the other one question and the other team answers it, 4 calls\./);
  assert.match(await text('#g-draw-note'), /The AGAINST team opens, as set in Test switches\./);
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-tests').offsetTop - 70; }); await shot('debate-switches');
  await page.fill('#g-rounds', '2'); await page.press('#g-rounds', 'Tab');
  assert.match(await text('#g-debate-note'), /Cross-examination needs 3 rounds or more, so this debate has none\./);
  await page.fill('#g-rounds', '3'); await page.press('#g-rounds', 'Tab');
  await page.selectOption('#gmode', 'open'); assert.equal(await page.isHidden('#g-tests'), true);
  assert.doesNotMatch(await page.evaluate(() => gMarkdown()), /Test switch/);
  await page.selectOption('#gmode', 'debate'); assert.equal(await page.isVisible('#g-tests'), true);
  await page.evaluate(() => { $('g-topic').value = 'Tea beats coffee'; }); reply = judge('WINNER: AGAINST\n' + SC(6, 8)); await go();
  assert.deepEqual(await page.$$eval('#g-tests-rows select', (l) => l.map((x) => x.disabled)), Array(9).fill(true));
  assert.equal(who(), 'acbd' + 'cabd' + 'acbd' + 'j');
  await page.evaluate(() => { delete gs.switches; gSave(); });
  assert.match(await page.evaluate(() => gMarkdown()), /Cross-examination:\*\* On/, 'fixed until New chat, whatever Set up says');
  await page.click('#newchat'); assert.deepEqual(await page.$$eval('#g-tests-rows select', (l) => l.map((x) => [x.disabled, x.value])), [[false, 'Off'], [false, 'Weakest claim'], [false, 'Prose'], [false, 'Off'], [false, 'Coin toss'], [false, 'In turn'], [false, 'Rounds'], [false, 'Speeches'], [false, 'Free']]);
  // a setting that is not on the list is dropped
  await open({ mode: 'debate', members: duo(), switches: { debate: { cross: 'Maybe', opens: 'FOR', nope: 'On' }, open: { cross: 'On' } } });
  assert.deepEqual(await page.evaluate(() => gs.switches), { debate: { opens: 'FOR' } });
  ok('Test switches: folded in Set up, for the mode picked, fixed until New chat, listed in Download chat, and with all of them off no AI is told anything');

  // Cross-examination, either side opening
  for (const [opens, order, asker] of [['AGAINST', 'acbd' + 'cabd' + 'acbd', 'FOR'], ['FOR', 'cadb' + 'acdb' + 'cadb', 'AGAINST']]) {
    await debate({ cross: 'On', opens }); assert.match(await text('#gbar'), /3 rounds · up to 13 calls/); await go();
    assert.equal(who(), order + 'j');
    assert.equal((await lines())[0], `The ${opens} team speaks first.`);
    assert.ok((await lines()).includes(`Cross-examination. Each team asks the other one question, and the other team must answer it first. The ${asker} team asks first.`));
    const T = (s) => (s === 'FOR' ? 'AGAINST' : 'FOR'), name = { a: 'A', b: 'B', c: 'C', d: 'D' }, x = calls.slice(4, 8).map((c) => roleText(c).match(HEAD));
    const same = calls.slice(0, 4).map((c) => [c.model, roleText(c).match(HEAD)]);
    x.forEach((m, i) => { const [, r1] = same.find(([k]) => k === calls[4 + i].model); assert.equal(m[1], r1[1]); assert.equal(m[3], r1[3], 'only the middle changes'); });
    for (const [i, s] of [[0, asker], [2, T(asker)]]) {
      assert.equal(x[i][2], `This is the cross-examination. Ask the ${T(s)} team one question. Find the claim its case depends on that has the least behind it, name that claim, and ask the question that team would least like to answer. It must be a question the topic gives enough to answer. Ask one question only, in one or two sentences. Do not argue, do not add a second question, and do not answer it yourself. `);
      const by = name[order[4 + i]];
      assert.equal(x[i + 1][2], `This is the cross-examination. ${by} of the ${s} team has just asked your team a question: it is the last thing ${by} said. Answer that question directly in your first sentence. If the honest answer is no, or unknown, or hurts your side, say so. Then say in two or three sentences why your side still holds. Do not answer a different question, do not ask one back, and do not start a new argument. `);
      assert.match(lastOf(calls[5 + i]), new RegExp(`${by} \\(${s} team, asks\\): m\\w reply ${5 + i}`), 'the answer has just read the question');
    }
    // the word guide gives way to the length in the job text, in these four turns only (v0.46.1)
    calls.slice(4, 8).forEach((c) => assert.ok(lastOf(c).endsWith('Do not reply [pass].\n\nYour turn. Keep to the length asked for above.'), lastOf(c).slice(-200)));
    calls.slice(8, 12).forEach((c) => assert.match(lastOf(c), /\n\nYour turn\. Aim for about 25 words\.$/));
    calls.slice(0, 4).forEach((c) => assert.match(lastOf(c), /\n\nIt is your turn to speak\.$/));
    assert.match(lastOf(calls[4]), /\[System\] Cross-examination\. Each team asks/);
    calls.slice(8, 12).forEach((c) => assert.match(roleText(c), /answer it better\. If the other team dodged your team's question in the cross-examination, or gave something away in its answer, use that\. Then, if there is room,/));
    calls.slice(0, 8).forEach((c) => assert.doesNotMatch(roleText(c), /dodged your team's question/));
    assert.match(lastOf(calls.at(-1)), /\(AGAINST team, answers\): /);
    assert.deepEqual((await tags()).slice(4, 6), [[name[order[4]], `${asker} TEAM, ASKS`], [name[order[5]], `${T(asker)} TEAM, ANSWERS`]]);
    const d = await page.evaluate(() => gMarkdown());
    assert.match(d, new RegExp(`${name[order[4]]} \\(${asker} team, asks\\):`)); assert.match(d, new RegExp(`Opened by:\\*\\* the ${opens} team, as set in Test switches`));
    if (opens === 'AGAINST') await shot('debate-cross');
  }
  // round 1 is the same with and without it; 1 or 2 rounds have none; a further run has no second one
  const first4 = async (x) => { await debate(x); await go(); return calls.slice(0, 4).map((c) => JSON.stringify(c.messages)); };
  assert.deepEqual(await first4({ opens: 'AGAINST' }), await first4({ opens: 'AGAINST', cross: 'On' }));
  assert.deepEqual((await first4({ opens: 'AGAINST' })).map((x) => x.replace('The AGAINST team speaks first.', 'Coin toss for the opening: the AGAINST team speaks first.')), plain.slice(0, 4));
  for (const n of [1, 2]) { await debate({ cross: 'On', opens: 'AGAINST' }, duo(), { roundsBy: { debate: n } }); await go(); assert.equal(who(), 'acbd'.repeat(n) + 'j'); assert.equal(calls.some((c) => /ross-examination/.test(allOf(c))), false); }
  await debate({ cross: 'On', opens: 'AGAINST' }); await go(); await go();
  assert.equal(who().slice(13), 'acbd'.repeat(3) + 'j'); assert.equal((await lines()).filter((l) => /^Cross-exam/.test(l)).length, 1);
  ok('Cross-examination: round 2 is ask, answer, ask, answer, with the right speakers, texts and labels for either opening side, and the side that opened starts round 3');

  // teams of 3 and 2 with a Fact-checker: the others sit round 2 out, and the count goes by it, paused or not
  const six = [AI('a', 'anthropic', { side: 'against' }), AI('b', 'gemini', { side: 'against' }), AI('e', 'grok', { side: 'against' }), AI('c', 'qwen', { side: 'for' }), AI('d', 'deepseek', { side: 'for' }), AI('j', 'openai', { side: 'judge' }), AI('f', 'gemini', { role: 'fact' })];
  await debate({ cross: 'On', opens: 'AGAINST' }, six);
  assert.match(await text('#gbar'), /up to 20 calls/); // 7 + 5 + 7 + the verdict
  await page.evaluate(() => { $('gstepr').checked = true; }); await go(); assert.equal(who(), 'acbdecf');
  await page.evaluate(() => { $('gstepr').checked = false; gRender(); }); assert.match(await text('#gbar'), /Resume: up to 13 calls/);
  await page.evaluate(() => { $('gstepr').checked = true; }); await go(); assert.equal(who().slice(7), 'cabdf', 'E sits it out, the Fact-checker comes last');
  await page.evaluate(() => { $('gstepr').checked = false; gRender(); }); assert.match(await text('#gbar'), /Resume: up to 8 calls/);
  await go(); assert.equal(calls.length, 20); assert.equal(who().slice(12), 'adbcedfj', 'round 3 goes on as if round 2 had been no normal round');
  // an AI that drops out: when it should answer, and when it should ask, a team mate takes the turn at once
  const out = (id, at) => (b, t, i) => (b.model === 'm' + id && i >= at ? { error: 'no_credit' } : judge('WINNER: FOR\n' + SC(9, 5))(b));
  await debate({ cross: 'On', opens: 'AGAINST' }); reply = out('a', 6); await go();
  assert.equal(who(), 'acbd' + 'ca' + 'bbd' + 'bcbd' + 'j');
  assert.match(roleText(calls[6]), /C of the FOR team has just asked your team a question/); assert.match(roleText(calls[7]), /Ask the FOR team one question/);
  await debate({ cross: 'On', opens: 'AGAINST' }); reply = out('c', 5); await go();
  assert.equal(who(), 'acbd' + 'cd' + 'abd' + 'adbd' + 'j'); assert.match(roleText(calls[6]), /D of the FOR team has just asked/);
  // a question that failed for the moment is not tried again, and its answer is skipped
  await debate({ cross: 'On', opens: 'AGAINST' }); reply = (b, t, i) => (i === 5 || i === 6 ? { error: 'provider_down', message: 'x' } : judge('WINNER: FOR\n' + SC(9, 5))(b)); await go();
  assert.equal(who(), 'acbd' + 'cb' + 'acbd' + 'j', 'neither question was asked, so nobody answers, and the side that opened still starts round 3');
  // an AI whose first call is a question
  await debate({ cross: 'On', opens: 'AGAINST' }); reply = (b, t, i) => (i === 2 ? { error: 'provider_down', message: 'x' } : judge('WINNER: FOR\n' + SC(9, 5))(b)); await go();
  const firsts = calls.filter((c) => /length asked for above/.test(lastOf(c))); assert.equal(firsts.length, 4);
  const begun = firsts.filter((c) => /^This is a group chat called/.test(lastOf(c)));
  assert.equal(begun.length, 1); assert.equal(begun[0].model, 'mc');
  assert.ok(lastOf(begun[0]).endsWith('\n\nIt is your turn to speak. Keep to the length asked for above.'));
  ok('Cross-examination: uneven teams, the Fact-checker, the call count, an AI that drops out and a question that failed');

  // Debaters know the scoring: every debater turn, in the same place, and not the judge
  const KNOW = "The judge scores each team out of 30: up to 10 for answering the other team's strongest points and questions directly, up to 10 for backing its claims with what the topic gives, and up to 10 for honesty. A dodged question, or an invented or overstated fact, costs more points than admitting that something is unknown or against you. The team with the higher total wins. Play to win. Go straight to the point:";
  await debate({ scoring: 'On' }); await toss(false); await go();
  assert.deepEqual(calls.map((c) => roleText(c).replace(KNOW, 'Go straight to the point:')), plainTexts); assert.ok(calls.slice(0, 12).every((c) => roleText(c).includes(KNOW)));
  assert.equal(allOf(calls.at(-1)).includes('Play to win'), false);
  await debate({ scoring: 'On', cross: 'On', opens: 'FOR' }); await go(); assert.ok(calls.slice(0, 12).every((c) => roleText(c).includes(KNOW)));
  ok('Debaters know the scoring: one passage in every debater turn, nothing else');

  // Reply shape, Point first, and Cross-examination question, Commit (v0.47.0; the new argument's place, v0.47.1)
  const SHAPE = (w) => `Write for someone who skims. First line: ${w}, in one plain sentence of at most 20 words that makes sense on its own. Then two or three sub-points that back it up, each on a line of its own starting with "- ", each one short sentence. ${w === 'your one point' ? 'The last one may instead be a new argument your team has not made yet. ' : ''}Nothing else. Use everyday words, with one idea in each sentence. Never write "fact 5" or the like: say what the fact is. Keep the figures that matter, such as prices, counts and times. No clever phrases. `;
  const WORDS = 'Use everyday words. Never write "fact 5" or the like: say what the fact is. Keep the figures that matter, such as prices, counts and times. ', GO = 'Go straight to the point:', KEEP = 'Keep to the length asked for above.';
  const texts = async (x) => { await debate({ opens: 'AGAINST', ...x }); await go(); return calls.map(lastOf); };
  const base13 = await texts({ cross: 'On' }), quiz = (i) => i >= 4 && i < 8, asking = (i) => i === 4 || i === 6;
  const point = await texts({ cross: 'On', shape: 'Point first' });
  base13.forEach((t, i) => {
    if (i === 12) return assert.equal(point[i], t, 'the judge is told nothing of it');
    let want = t.replace(GO, (asking(i) ? WORDS : SHAPE(quiz(i) ? 'your answer' : 'your one point')) + GO).replace('Then say in two or three sentences why your side', 'Then say why your side');
    if (!quiz(i)) want = want.replace('Then, if there is room, add an argument your team has not made. ', '').replace(/Your turn\. Aim for about 25 words\.$/, 'Your turn. ' + KEEP).replace(/It is your turn to speak\.$/, 'It is your turn to speak. ' + KEEP);
    assert.equal(point[i], want, `call ${i + 1}`);
  });
  const both = await texts({ cross: 'On', shape: 'Point first', scoring: 'On' });
  assert.ok(both[0].includes(SHAPE('your one point') + 'The judge scores each team out of 30') && both[4].includes(WORDS + 'The judge scores') && both[5].includes(SHAPE('your answer') + 'The judge scores'), 'just before the scoring text');
  const commit = await texts({ cross: 'On', question: 'Commit' });
  base13.forEach((t, i) => assert.equal(commit[i], !asking(i) ? t : t.replace(/one question\. Find the claim[\s\S]*?enough to answer\. /, 'one question that makes it commit: what it would do, choose or give up if something in the topic turned out one way or the other. Pick a question where any honest answer helps your side. Do not ask which fact shows something, and do not ask for proof that both teams know is missing. '), `call ${i + 1}`));
  assert.deepEqual(await texts({ question: 'Commit' }), await texts({}), 'without a cross-examination it changes nothing');
  // a reply in that shape keeps its lines, on the page, in the download and for the others; prose is one line as before
  const shaped = 'Tea costs less.\n\n- It needs no machine.\n   - Leaves keep for a year.';
  await debate({ shape: 'Point first', opens: 'AGAINST' }); reply = (b) => judge('WINNER: FOR\n' + SC(9, 5))(b) || { t: shaped }; await go();
  assert.equal(await page.$eval('#glog .gmsg .gbub', (e) => e.textContent), 'Tea costs less.\n- It needs no machine.\n- Leaves keep for a year.');
  assert.match(lastOf(calls[1]), /A \(AGAINST team\): Tea costs less\.\n- It needs no machine\.\n- Leaves/);
  await debate({ opens: 'AGAINST' }); reply = (b) => judge('WINNER: FOR\n' + SC(9, 5))(b) || { t: shaped }; await go();
  assert.equal(await page.$eval('#glog .gmsg .gbub', (e) => e.textContent), 'Tea costs less. - It needs no machine. - Leaves keep for a year.');
  // figures do not end the first line early in the Short view, and stay on their lines (v0.49.1)
  const counted = 'Tea costs $3.20 a pot and lasts 1.5 hours.\n- A pot serves 4 people.\n- Coffee costs $5.75 a cup.';
  await debate({ shape: 'Point first', opens: 'AGAINST' }, duo(), { short: true }); reply = (b) => judge('WINNER: FOR\n' + SC(9, 5))(b) || { t: counted }; await go();
  assert.match(await page.$eval('#glog .gmsg .gbub', (e) => e.innerText.trim()), /^Tea costs \$3\.20 a pot and lasts 1\.5 hours\.\s+More/);
  assert.ok((await page.evaluate(() => gMarkdown())).includes('- Coffee costs $5.75 a cup.')); assert.ok(lastOf(calls[1]).includes(counted));
  ok('Reply shape and Cross-examination question: only the asked-for words change, only in the turns meant, and a point-first reply keeps its lines');

  // Last round, Closed (v0.48.0): in the round that ends a run a debater gets nothing the other team says in it
  const SHUT = 'This is the last round, and it is closed: you do not see what the other team says in it, and they do not see what your team says. So do not guess at it. Make the message that should decide the debate for your team. ';
  const TOLD = ' In the last round neither team could see what the other said there. Do not count it against a team that it left something from that round unanswered.';
  const had = (i) => calls.map((_, k) => k + 1).filter((k) => new RegExp(`: m\\w reply ${k}(?!\\d)`).test(lastOf(calls[i]))); // which replies are in call i's new message
  const unshut = (t) => t.replace('draw. ' + SHUT, 'draw. ').replace('more than an honest admission.' + TOLD, 'more than an honest admission.');
  for (const x of [{ cross: 'On', question: 'Commit', shape: 'Point first', scoring: 'On' }, { opens: 'FOR' }]) {
    const turn = await texts(x), order = who(), shut = await texts({ ...x, last: 'Closed' });
    assert.equal(who(), order, 'the order and the number of calls stay');
    shut.forEach((t, i) => {
      if (i < 8) return assert.equal(t, turn[i], `call ${i + 1}`);
      if (i === 12) { assert.ok(t.includes('more than an honest admission.' + TOLD + '\nPick one winner.')); return assert.equal(unshut(t), turn[i]); }
      assert.ok(t.includes('never switch or call it a draw. ' + SHUT)); assert.equal(roleText(calls[i]).replace(SHUT, ''), turn[i].slice(turn[i].indexOf('Your role in this group: ')).split('\n\n')[0]);
    });
    assert.deepEqual([8, 9, 10, 11].map((i) => had(i).filter((k) => k > 8)), [[], [], [9], [10]], 'the team mate only');
    const side = (i) => 'ab'.includes(calls[i].model[1]);
    for (const i of [8, 9, 10, 11]) for (const j of [8, 9, 10, 11]) if (side(i) !== side(j)) assert.equal(allOf(calls[i]).includes(`reply ${j + 1}`), false, `reply ${j + 1} is nowhere in call ${i + 1}`);
    assert.ok([9, 10, 11, 12].every((k) => had(12).includes(k)), 'the judge reads it all');
  }
  // more rounds: everybody gets what was held back, once, and the last of the new rounds is the closed one
  await go(); assert.equal(who().slice(13).length, 13);
  assert.equal(who().slice(8, 17), 'cadb' + 'j' + 'cadb'); assert.deepEqual([13, 14, 15, 16].map((i) => had(i).filter((k) => k > 8 && k < 13)), [[10, 11, 12], [9, 11, 12], [10, 12], [9, 11]]);
  assert.deepEqual(calls.map((c, i) => [i, lastOf(c).includes(SHUT)]).filter(([, y]) => y).map(([i]) => i), [8, 9, 10, 11, 21, 22, 23, 24]);
  // on the page: held back together with a line that says so, in a download too; Stop shows them
  await debate({ last: 'Closed', opens: 'AGAINST' }); await page.evaluate(() => { $('gstep').checked = true; }); for (let i = 0; i < 10; i++) await go();
  assert.equal(await page.locator('#glog .gmsg').count(), 8); assert.match(await text('#gwaiting'), /^The last round is closed\. In so far: 2 of 4 messages\./);
  assert.match(await page.evaluate(() => gMarkdown()), /Not in this file:\*\* 2 replies already in/); await shot('debate-closed');
  assert.equal(await page.evaluate(() => { gc.typing = 'b'; gRender(); const t = $('gbar').textContent; gc.typing = null; gRender(); return /B is (typing|finishing)/.test(t); }), true);
  await go(); await go(); assert.equal(await page.locator('#glog .gmsg').count(), 12); assert.equal(await page.locator('#gwaiting').count(), 0);
  await debate({ last: 'Closed', opens: 'AGAINST' }); await page.evaluate(() => { $('gstep').checked = true; }); for (let i = 0; i < 9; i++) await go();
  await page.click('#gbar-end'); assert.equal(await page.locator('#glog .gmsg').count(), 9, 'Stop shows what is in'); await page.click('#gbar-final'); await settle(); assert.ok(lastOf(calls.at(-1)).includes(TOLD));
  // stopped before the last round: no round was closed, so the judge is told of none
  await debate({ last: 'Closed', opens: 'AGAINST' }); await page.evaluate(() => { $('gstepr').checked = true; }); await go(); await go(); await page.click('#gbar-end'); await page.click('#gbar-final'); await settle();
  assert.equal(calls.length, 9); assert.ok(calls.every((c) => !/last round/i.test(allOf(c))));
  // a run that ends on the cross-examination does not close it
  await debate({ last: 'Closed', cross: 'On', opens: 'AGAINST' }); await page.evaluate(() => { $('gstepr').checked = true; }); await go(); await page.click('#gbar-end'); await page.evaluate(() => { $('gstepr').checked = false; });
  await page.fill('#input', 'Think of price'); await page.click('#send'); await settle(); assert.equal(who(), 'acbd' + 'cabd' + 'j'); assert.ok(had(5).includes(5)); assert.ok(calls.every((c) => !/last round/i.test(allOf(c))));
  // the Fact-checker reads the whole closed round, and is held back with it
  await debate({ last: 'Closed', opens: 'AGAINST' }, six, { roundsBy: { debate: 1 } }); await go(); assert.equal(who(), 'acbdecfj');
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(had), [[], [], [1], [2], [1, 3], [4], [1, 2, 3, 4, 5, 6]]); assert.doesNotMatch(lastOf(calls[6]), /it is closed/);
  await debate({ last: 'Closed' }); await page.click('#gsetup-btn'); assert.match(await text('#g-debate-note'), /The last round is closed: [\s\S]*The teams take strict turns\. The judge/);
  ok('Last round, Closed: each team is blind to the other in the round that ends a run, the page shows it together, the judge and later rounds get it all, and nothing else changes');

  // ---------- Format, Varsity (v0.49.0) ----------
  const JOBS = {
    x: "You give the first speech of the debate. Say what your team stands for, then give the two or three strongest arguments for it. ",
    y: "You give your team's first speech. Say what your team stands for, answer the strongest argument of the speech just before yours, and give your team's strongest argument. ",
    b: "You give your team's second speech. First answer the strongest argument of the other team that your team has not answered yet. Then add one new argument for your side. It is your team's last chance to bring a new one. ",
    w: "You give your team's third speech. Bring no new arguments. Answering what the other team said is not a new argument, and nor is checking its sums with the figures in the topic. Pick the one or two points on which the two teams really disagree and which decide the debate. For each, say fairly what the other team claims, and why your team's side of it holds up better, going by what has been said. ",
    c: 'You close the debate for your team. Bring no new arguments and no facts that nobody has mentioned. Say what the debate came down to, why your team has the better of it, and what your team admits. Someone who reads only this message should understand your case. ' };
  const USE = "If the other team dodged your team's question in the cross-examination, or gave something away in its answer, use that. ", MATES = 'Do not repeat your team mates. ';
  const RULE = ' The third speeches and the closings may not bring new arguments. Ignore any that do, and count it against the team that brought them. Answering a point, using a fact again, or checking the other team\'s sums is not a new argument.';
  const FORM = { x: ['what your team stands for', 'Each sub-point is one of your arguments. '], y: ['what your team stands for', 'The first sub-point answers the other team, the others are your own arguments. '],
    b: ["your answer to the other team's strongest unanswered argument", 'The last one is your new argument. '], w: ['the point that decides the debate, and why your team is right about it', 'One of them says fairly what the other team claims. '],
    c: ['why your team has the better of the debate', 'One of them says what your team admits. '] };
  const VSHAPE = (k) => `Write for someone who skims. First line: ${FORM[k][0]}, in one plain sentence of at most 20 words that makes sense on its own. Then two or three sub-points, each on a line of its own starting with "- ", each one short sentence. ${FORM[k][1]}Nothing else. Use everyday words, with one idea in each sentence. Never write "fact 5" or the like: say what the fact is. Keep the figures that matter, such as prices, counts and times. No clever phrases. `;
  const WEIGH = 'Weighing up. From here on, no new arguments. Each team says what the debate turns on and why its side of it holds.', END = (y, x) => `Closing. Each team sums up once. The ${y} team goes first and the ${x} team ends the debate.`;
  const partsOf = () => page.evaluate(() => gc.messages.filter((m) => m.kind === 'ai' && !m.final).map((m) => m.part || '-').join(' '));
  for (const [x, order, X, Y] of [[{ cross: 'On', opens: 'FOR', question: 'Commit', shape: 'Point first', scoring: 'On' }, 'cadb' + 'acdb' + 'cabd', 'FOR', 'AGAINST'], [{ opens: 'AGAINST' }, 'acbd' + 'acdb', 'AGAINST', 'FOR']]) {
    const rounds = await texts(x), quizzes = x.cross ? calls.slice(4, 8).map(roleText) : [], heads = calls.slice(0, 4).map((c) => [c.model, roleText(c).match(HEAD)]);
    await debate({ ...x, format: 'Varsity' }); assert.match(await text('#gbar'), x.cross ? /3 rounds · up to 13 calls/ : /2 rounds · up to 9 calls/); await go();
    assert.equal(who(), order + 'j'); assert.equal(await partsOf(), 'opens opens builds builds ' + (x.cross ? 'asks answers asks answers ' : '') + 'weighs up weighs up closes closes');
    const n = calls.length, kinds = [...'xybb', ...(x.cross ? '....' : ''), ...'wwcc'];
    kinds.forEach((k, i) => {
      if (k === '.') return assert.equal(roleText(calls[i]), quizzes[i - 4], 'the cross-examination is as it was');
      const got = roleText(calls[i]).match(/^(Your role[\s\S]*?never switch or call it a draw\. )([\s\S]*?)((?:The judge scores each team[\s\S]*?Play to win\. )?Go straight to the point:[\s\S]*)$/), was = heads.find(([m]) => m === calls[i].model)[1], tail = was[2].match(/The judge scores[\s\S]*$/);
      assert.equal(got[1], was[1]); assert.equal(got[2], JOBS[k] + (k === 'w' && x.cross ? USE : '') + (x.shape ? VSHAPE(k) : ''), `call ${i + 1}`);
      assert.equal(got[3], ((tail && tail[0]) || '') + ('wc'.includes(k) ? was[3].replace(MATES, '') : was[3]), `the rest of call ${i + 1}`);
      assert.match(lastOf(calls[i]), x.shape ? /Keep to the length asked for above\.$/ : i < 4 ? /\n\nIt is your turn to speak\.$/ : /\n\nYour turn\. Aim for about 25 words\.$/);
    });
    assert.equal(lastOf(calls[n - 1]).split('Verdict. The debate')[1], rounds.at(-1).split('Verdict. The debate')[1].replace('more than an honest admission.', (t) => t + RULE), 'the judge gets one passage more');
    // the two lines come just before turns 9 and 11, once each, and the AIs get them
    const seq = await page.evaluate(() => gc.messages.filter((m) => m.kind === 'ai' || /^(Weighing up|Closing)\./.test(m.text)).map((m) => (m.kind === 'ai' ? '.' : m.text)));
    assert.deepEqual(seq, [...Array(n - 5).fill('.'), WEIGH, '.', '.', END(Y, X), '.', '.', '.']);
    assert.ok(lastOf(calls[n - 5]).includes('[System] ' + WEIGH) && lastOf(calls[n - 3]).includes('[System] ' + END(Y, X)));
    assert.deepEqual((await tags()).slice(n - 5, n - 1).map((t) => t[1]), [`${X} TEAM, WEIGHS UP`, `${Y} TEAM, WEIGHS UP`, `${Y} TEAM, CLOSES`, `${X} TEAM, CLOSES`]);
    assert.match(await page.evaluate(() => gMarkdown()), new RegExp(`\\(${X} team, closes\\):[\\s\\S]*$`)); assert.match(lastOf(calls[1]), new RegExp(`\\(${X} team, opens\\): `));
    assert.equal(await page.$eval('#glog .crit-tag', (e) => e.title), 'Varsity: opens');
    if (x.cross) await shot('debate-varsity');
  }
  // rounds added afterwards are normal ones, as many as Set up says, whatever Last round says; nothing of Varsity stays in them
  await debate({ format: 'Varsity', last: 'Closed', opens: 'AGAINST' }, duo(), { roundsBy: { debate: 1 } }); await go(); assert.equal(who(), 'acbd' + 'acdb' + 'j'); assert.match(await text('#gbar-btn'), /^1 more round$/);
  assert.ok(calls.every((c) => !/it is closed/.test(allOf(c)))); await go(); assert.equal(who().slice(9), 'cadb' + 'j'); assert.equal((await partsOf()).slice(-7), '- - - -');
  calls.slice(9, 13).forEach((c) => { assert.match(roleText(c), /If the other team has not spoken yet[\s\S]*Then, if there is room[\s\S]*Do not repeat your team mates/); assert.doesNotMatch(roleText(c), /it is closed|speech/); });
  // stopped after the first round: the rest of Varsity is what is left to run
  await debate({ format: 'Varsity', cross: 'On', opens: 'AGAINST' }); await page.evaluate(() => { $('gstepr').checked = true; }); await go(); await page.click('#gbar-end'); assert.match(await text('#gbar-btn'), /^2 more rounds$/);
  await page.evaluate(() => { $('gstepr').checked = false; }); await go(); assert.equal(who(), 'acbd' + 'cabd' + 'acdb' + 'j');
  // teams of 3 and 2 with a Fact-checker: four speeches each, in the order of the seats
  await debate({ format: 'Varsity', cross: 'On', opens: 'AGAINST' }, six); assert.match(await text('#gbar'), /up to 16 calls/); await go(); assert.equal(who(), 'acbdf' + 'cabdf' + 'ecdaf' + 'j');
  // an AI that drops out leaves its speech to a team mate at once; a speech that failed for the moment is not tried again
  await debate({ format: 'Varsity', opens: 'AGAINST' }); reply = out('d', 7); await go(); assert.equal(who(), 'acbd' + 'acdcb' + 'j'); assert.ok(roleText(calls[7]).includes(JOBS.c)); assert.equal((await lines()).filter((l) => /^Closing\./.test(l)).length, 1);
  await debate({ format: 'Varsity', opens: 'AGAINST' }); reply = (b, t, i) => (i === 1 || i === 7 ? { error: 'provider_down', message: 'x' } : judge('WINNER: FOR\n' + SC(9, 5))(b)); await go();
  assert.equal(who(), 'acbd' + 'acdb' + 'j'); assert.ok(roleText(calls[1]).includes(JOBS.x), 'with no speech before it there is none to answer'); assert.equal((await lines()).filter((l) => /^Closing\./.test(l)).length, 1);
  // Set up says how it runs, and the number of rounds waits until Varsity is over
  await debate({ format: 'Varsity', last: 'Closed' }, duo(), { roundsBy: { debate: 5 } }); await page.click('#gsetup-btn');
  const vn = await text('#g-debate-note'); assert.match(vn, /Format is Varsity: [\s\S]*Last round \(Closed\) does nothing\./); assert.doesNotMatch(vn, /last word|strict turns|The last round is closed/);
  assert.deepEqual([await page.isDisabled('#g-rounds'), await page.inputValue('#g-rounds')], [true, '2']); await go(); assert.deepEqual([await page.isDisabled('#g-rounds'), await page.inputValue('#g-rounds')], [false, '5']);
  ok('Format, Varsity: opens, builds, weighs up and closes in a fixed order with their own texts, the team that opens ends the debate, and added rounds are normal');

  // ---------- Ending (v0.51.0): what comes after the first four speeches and the cross-examination of Varsity ----------
  const ASKED = 'FOR: How much does a pot cost you?\nAGAINST: Who cleans the machine?', ASKS = "Judge's questions", JUDGED = 'WINNER: AGAINST\n' + SC(6, 8);
  const isAsk = (b) => /You are the judge of this debate\. This is not the verdict yet/.test(lastOf(b)), asker = (say = { t: ASKED }) => (b, t, i) => (isAsk(b) ? say : judge(JUDGED)(b, t, i));
  const askText = (sides) => `You are the judge of this debate. This is not the verdict yet: do not name a winner, give no scores, and do not say which team is ahead. The usual chat rules do not apply to this turn: no word limit from the group, and do not reply [pass]. Topic: "Tea beats coffee". The FOR team said yes to it: ${sides[0]}. The AGAINST team said no to it: ${sides[1]}.\nRead the whole debate. For each team, find the strongest point against it that it has not answered, or has only brushed aside. Then ask each team one question about that point. Pick points that the facts in the topic can help to answer. Do not pick a point that hangs only on something both teams have already called unknown, and do not ask a team what it has already answered. So before you settle on a point, look for the team's answer in the whole debate, its first speech included. If it has given one, ask about what is still missing or wrong in that answer, or pick another point. Be as hard on one team as on the other. Take a different point for each team.\nWrite exactly two lines and nothing else. The first line starts with "FOR: " and holds your question to the FOR team. The second line starts with "AGAINST: " and holds your question to the AGAINST team. Each question is one sentence of at most 35 words that makes sense on its own. Use everyday words. Never write "fact 5" or the like: say what the fact is. Add no argument of your own.`;
  const ANSWER = (s) => `The judge has just asked each team one question. Answer the one to your team: it is the line that starts with "${s}: ". Answer it directly in your first sentence. If the honest answer is no, or unknown, or hurts your side, say so. Then give the best reason why your side still holds. Every reason must help to answer that question. A fact your team has not used yet is welcome if it does. Do not change the subject. If your team has already answered it, give that answer again and make it stronger. Apart from that, do not go back over what your team has already said. Do not answer the other team's question, and do not ask one back. `;
  const ONEORTWO = `Write for someone who skims. First line: your answer to the judge's question, in one plain sentence of at most 20 words that makes sense on its own. Then one or two sub-points, each on a line of its own starting with "- ", each one short sentence. Each one helps to answer the question and says something your team has not said yet. Nothing else. Use everyday words, with one idea in each sentence. ${WORDS.replace('Use everyday words. ', '')}No clever phrases. `;
  const WEIGHT = " Before this verdict you asked each team one question. Hold each reply against its question, and be equally strict with both teams. A reply that only says something close to the question has not answered it. A plain \"no\" or \"we don't know\" does answer it, if that is the honest answer. Granting the point and then talking about something else does not. If a question asked for something the team had already answered earlier, do not count that against the team. The two replies are a small part of the debate: judge the whole of it. A reply may use facts from the topic that nobody used before.";
  const ASKLINE = (y, x) => `The judge's questions. The judge asks each team one question, about a point that is still open. The ${y} team replies first and the ${x} team ends the debate.`;
  // what Judge's questions changes before the ending (v0.52.0): the judge's part in the first line, and the second speeches
  const LAST = "It is your team's last chance to bring a new one. ", BEST = 'After this your team only answers questions, so make it your best one. ', ONCE = 'J, who speaks once, when the rounds are over.', TWICE = 'J, who asks each team one question near the end and then gives the verdict.';
  const asAsked = (t) => t.replaceAll(LAST, BEST).replaceAll(ONCE, TWICE);
  const verdictOf = (c) => lastOf(c).slice(lastOf(c).indexOf('Verdict. The debate'));
  for (const [x, before, end, X, Y] of [[{ cross: 'On', opens: 'AGAINST', question: 'Commit', shape: 'Point first', scoring: 'On' }, 'acbd' + 'cabd', 'jca', 'AGAINST', 'FOR'], [{ opens: 'FOR' }, 'cadb', 'jac', 'FOR', 'AGAINST']]) {
    const k = before.length, all = async (e) => { await debate({ ...x, format: 'Varsity', ...(e ? { ending: e } : {}) }); reply = asker(); await go(); return calls.map((c) => JSON.stringify(c.messages)); };
    const speeches = await all(), bare = verdictOf(calls.at(-1)).replace(RULE, ''); assert.equal(calls.length, k + 5);
    // None: straight to the verdict
    const none = await all('None'); assert.equal(who(), before + 'j'); assert.deepEqual(none.slice(0, k), speeches.slice(0, k)); assert.equal(verdictOf(calls.at(-1)), bare);
    assert.equal((await lines()).some((l) => /^(Weighing up|Closing|The judge's questions)\./.test(l)), false); assert.match(await text('#gbar'), /Verdict: the AGAINST team wins, 24 to 18/);
    // Judge's questions
    await debate({ ...x, format: 'Varsity', ending: ASKS }, duo(), { guess: true }); assert.match(await text('#gbar'), x.cross ? /3 rounds · up to 12 calls/ : /2 rounds · up to 8 calls/); reply = asker(); await go();
    assert.equal(who(), before + end + 'j'); assert.deepEqual(calls.slice(0, k).map((c) => JSON.stringify(c.messages)), speeches.slice(0, k).map(asAsked), 'only those two texts change before the ending');
    assert.deepEqual(calls.slice(0, k).map((c) => [roleText(c).includes(BEST), lastOf(c).includes(TWICE)]), calls.slice(0, k).map((_, i) => [i === 2 || i === 3, i < 4])); assert.ok(speeches.every((t) => !t.includes(BEST) && !t.includes(TWICE)) && none.every((t) => !t.includes(BEST) && !t.includes(TWICE)));
    assert.equal((await partsOf()).split(' ').slice(-3).join(' '), 'questions replies replies');
    const [ask, r1, r2, verdict] = calls.slice(k);
    assert.ok(lastOf(ask).endsWith('\n\n' + askText(['C, D', 'A, B'])), lastOf(ask).slice(-600)); assert.match(lastOf(ask), /- Output only the message itself: /); assert.doesNotMatch(lastOf(ask), /Post one message per turn|only the verdict|\[pass\] \(seen/);
    assert.ok(lastOf(ask).includes('[System] ' + ASKLINE(Y, X)));
    for (const [c, s] of [[r1, Y], [r2, X]]) {
      assert.ok(roleText(c).includes('call it a draw. ' + ANSWER(s) + (x.shape ? ONEORTWO : '') + (x.scoring ? 'The judge scores each team' : GO))); assert.ok(roleText(c).includes(MATES));
      assert.ok(lastOf(c).endsWith(x.shape ? '\n\nYour turn. ' + KEEP : '\n\nYour turn. Aim for about 25 words.')); assert.ok(lastOf(c).includes('J (judge, questions):\n' + ASKED), 'both lines, each at the start of a line');
    }
    assert.ok(lastOf(r2).includes(`(${Y} team, replies): m`), 'the second reply reads the first');
    assert.equal(verdictOf(verdict), bare.replace('more than an honest admission.', (t) => t + WEIGHT)); assert.ok(allOf(verdict).includes(ASKED)); assert.equal((lastOf(verdict).match(/ team, replies\): /g) || []).length, 2);
    // on the page: the questions are no verdict, and are not covered
    assert.deepEqual((await tags()).slice(k), [['J', 'JUDGE, QUESTIONS'], [end[1].toUpperCase(), `${Y} TEAM, REPLIES`], [end[2].toUpperCase(), `${X} TEAM, REPLIES`]]); assert.equal(await page.locator('.gguess').count(), 1);
    assert.deepEqual(await page.evaluate(() => { const m = gc.messages.find((z) => z.part === 'questions'); return [m.text, 'win' in m, 'score' in m, 'guess' in m, m.round]; }), [ASKED, false, false, false, k / 4 + 1]);
    assert.match(await text('#gbar'), /The verdict is in\. Say who/); assert.match(await page.evaluate(() => gMarkdown()), /J \(judge, questions\):\*\*\n\nFOR: How much[\s\S]*team, replies\):[\s\S]*Test switch|J \(judge, questions\):\*\*\n\nFOR: How much[\s\S]*team, replies\):/);
    if (x.cross) await shot('debate-questions');
    await page.click('.gguess .link'); assert.match(await text('#gbar'), /Verdict: the AGAINST team wins, 24 to 18/);
    // added rounds are normal ones
    const n = calls.length; await page.evaluate(() => { gs.callCap = 60; }); await go(); assert.equal(calls.length, n + 13); assert.equal(calls.slice(n).some(isAsk), false); assert.equal((await partsOf()).split(' ').slice(-12).join(''), '-'.repeat(12)); assert.equal(calls[n].model[1], Y === 'FOR' ? 'd' : 'b');
  }
  // a long question is not cut at Max characters
  await debate({ format: 'Varsity', ending: ASKS, opens: 'FOR' }); reply = asker({ t: 'FOR: ' + 'why '.repeat(80) + '?\nAGAINST: And you?' }); await go(); assert.equal(await page.evaluate(() => { const m = gc.messages.find((z) => z.part === 'questions'); return m.cut || /AGAINST: And you\?$/.test(m.text); }), true);
  // the questions fail, come back empty, or the judge is out: no replies, a line that says so, and a verdict that is not told of any
  for (const [say, why, tail] of [[{ error: 'provider_down', message: 'x' }, "The judge's call for the questions failed", 'jj'], [{ t: ' ' }, "The judge's questions came back empty", 'jj'], [{ error: 'no_credit' }, "The judge's call for the questions failed", 'j']]) {
    await debate({ format: 'Varsity', cross: 'On', ending: ASKS, opens: 'FOR' }); reply = asker(say); await go();
    assert.equal(who(), 'cadb' + 'acdb' + tail); assert.deepEqual((await lines()).slice(-2), [ASKLINE('AGAINST', 'FOR'), why + ', so neither team replies and the debate goes straight to the verdict.']);
    if (tail === 'jj') { assert.doesNotMatch(lastOf(calls.at(-1)), /you asked each team one question/); assert.match(await text('#gbar'), /Verdict: the AGAINST team wins/); } else assert.match(await text('#gbar'), /Judge's verdict not made: J sat out/);
  }
  // with a Fact-checker, that line comes before its turn; when the judge does ask, it speaks last
  await debate({ format: 'Varsity', ending: ASKS, opens: 'AGAINST' }, six); reply = asker({ error: 'provider_down', message: 'x' }); await go(); assert.equal(who(), 'acbdf' + 'jf' + 'j'); assert.match(lastOf(calls.at(-2)), /goes straight to the verdict/); assert.equal((await lines()).filter((l) => /straight to the verdict/.test(l)).length, 1);
  await debate({ format: 'Varsity', ending: ASKS, opens: 'AGAINST' }, six); assert.match(await text('#gbar'), /up to 10 calls/); reply = asker(); await go(); assert.equal(who(), 'acbdf' + 'jcef' + 'j');
  // an AI that drops out leaves its reply to a team mate
  await debate({ format: 'Varsity', ending: ASKS, opens: 'AGAINST' }); reply = (b, t, i) => (b.model === 'mc' && i >= 6 ? { error: 'no_credit' } : asker()(b, t, i)); await go(); assert.equal(who(), 'acbd' + 'jcda' + 'j'); assert.ok(roleText(calls[6]).includes(ANSWER('FOR')));
  // the call cap counts both calls of the judge; stopped before the questions, the verdict is not told of any, and the rest can still run
  await debate({ format: 'Varsity', ending: ASKS, opens: 'AGAINST' }, duo(), { callCap: 7 }); await go(); assert.equal(calls.length, 0); assert.match(await text('#gbar'), /up to 8 calls, over your cap of 7/);
  await debate({ format: 'Varsity', ending: ASKS, opens: 'AGAINST' }); reply = asker(); await page.evaluate(() => { $('gstepr').checked = true; }); await go(); await page.click('#gbar-end'); assert.match(await text('#gbar-btn'), /^1 more round$/);
  await page.click('#gbar-final'); await settle(); assert.doesNotMatch(lastOf(calls.at(-1)), /you asked each team one question|third speeches/); await go(); assert.equal(who(), 'acbd' + 'j' + 'jca' + 'j'); assert.ok(lastOf(calls.at(-1)).includes(WEIGHT));
  // None without a cross-examination: 5 calls. With Rounds, Ending does nothing, and Set up says so
  await debate({ format: 'Varsity', ending: 'None', opens: 'AGAINST' }); assert.match(await text('#gbar'), /1 round · up to 5 calls/); await go(); assert.equal(who(), 'acbdj'); assert.match(await text('#gbar'), /Verdict: the AGAINST team wins/);
  const asRounds = await texts({ cross: 'On' }); for (const e of [ASKS, 'None']) assert.deepEqual(await texts({ cross: 'On', ending: e }), asRounds);
  const noteOf = async (x) => { await debate(x); await page.click('#gsetup-btn'); return text('#g-debate-note'); }, IDLE = /Ending changes nothing in this debate, because Format is Rounds\./;
  assert.match(await noteOf({ ending: 'None' }), IDLE); assert.doesNotMatch(await noteOf(null), IDLE);
  const qn = await noteOf({ format: 'Varsity', ending: ASKS, shape: 'Point first' }); assert.match(qn, /Ending is Judge's questions: [\s\S]*speaks twice: /); assert.match(qn, /Each debater gives its point in one line, then a few short lines\./); assert.doesNotMatch(qn, IDLE); assert.doesNotMatch(qn, /weighs up|back it up/);
  assert.match(await noteOf({ format: 'Varsity', ending: 'None', cross: 'On' }), /Ending is None: nothing comes between them and the verdict but the cross-examination\. [\s\S]*speaks once, at the end/);
  ok("Ending: Judge's questions is a round of its own with its own texts, no verdict and no replies when it fails; None goes straight to the verdict; with Speeches, or with Rounds, nothing changes");

  // ---------- Repeats (v0.52.0): Count once ----------
  const NEWEST = 'What counts most is a new point that the topic backs and the other team cannot answer. ';
  const COUNT = 'A point counts once. The judge gives your team nothing for a point, a fact or a figure it has already used, unless you use it to answer something new. ' + NEWEST + 'A fact that has nothing to do with the point at hand counts for nothing. Before you write, go through what your team has already said, and leave it out. ';
  const TALLY = ' Count each point once, the first time a team makes it. A team gains nothing by giving the same point, fact or figure again, unless it uses it to answer something new. Give the most to points that the topic backs and that the other team could not answer. A fact that has nothing to do with the point at hand counts for nothing.';
  const GOTHROUGH = 'Before you write, go through what your team has already said, and leave it out. ';
  // which: per turn, n the whole passage, a without the sentence on new points, r also without the one on what was said (v0.55.1), . nothing; the last call is the verdict
  for (const [x, which] of [[{ cross: 'On' }, 'nnnn' + '.a.a' + 'nnnn'], [{ last: 'Closed', scoring: 'On', shape: 'Point first' }, 'n'.repeat(12)],
    [{ format: 'Varsity', cross: 'On', shape: 'Point first' }, 'nnnn' + '.a.a' + '....'], [{ format: 'Varsity', cross: 'On', ending: ASKS, scoring: 'On' }, 'nnnn' + '.a.a' + '.rr'], [{ format: 'Varsity', ending: 'None' }, 'nnnn']]) {
    const run = async (y) => { await debate({ opens: 'AGAINST', ...x, ...y }); reply = asker(); await go(); return calls.map((c) => [c.model, lastOf(c)]); };
    const free = await run({}), once = await run({ repeats: 'Count once' }); assert.equal(once.length, which.length + 1);
    once.forEach(([m, t], i) => {
      const add = { n: COUNT, a: COUNT.replace(NEWEST, ''), r: COUNT.replace(NEWEST, '').replace(GOTHROUGH, ''), '.': '' }[which[i]];
      const want = i === which.length ? free[i][1].replace('more than an honest admission.', (z) => z + TALLY) : free[i][1].replace(GO, add + GO);
      assert.equal(m, free[i][0]); assert.equal(t, want, `${JSON.stringify(x)}, call ${i + 1}`);
    });
    assert.deepEqual(await run({ repeats: 'Free' }), free);
  }
  // rounds added after a Varsity debate are normal ones, so every turn has it
  await debate({ format: 'Varsity', opens: 'AGAINST', repeats: 'Count once' }, duo(), { callCap: 60 }); await go(); await go(); assert.equal(calls.length, 9 + 13); assert.ok(calls.slice(9, 21).every((c) => roleText(c).includes(COUNT)));
  assert.match(await page.evaluate(() => gMarkdown()), /Test switch, Repeats:\*\* Count once/);
  assert.match(await noteOf({ repeats: 'Count once' }), /Repeats is Count once: the judge counts each point the first time only/); assert.doesNotMatch(await noteOf(null), /Repeats/);
  ok('Repeats, Count once: one passage for the debaters where it belongs and one for the judge, in Rounds and in Varsity; Free changes nothing');

  // ---------- Guess the winner (v0.47.0) ----------
  const LOW = 'WINNER: FOR\n' + SC(5, 9), leak = () => page.evaluate(() => /WINNER|WINS|team wins|lower total|answered every point|Hm, tea/i.test($('glog').textContent + $('gbar').textContent + $('gbar-what').title));
  const ending = async (more = {}) => { await debate({ opens: 'AGAINST' }, duo(), more); reply = (b) => { const v = judge(LOW)(b); return v && { ...v, lines: [{ think: 'Hm, tea.' }] }; }; await go(); };
  await debate(null); await page.click('#gsetup-btn'); assert.equal(await page.isChecked('#g-guess'), false, 'off by default');
  await page.check('#g-guess'); assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')).guess), true);
  await ending(); const told = calls.map((c) => JSON.stringify(c.messages)); assert.equal(await leak(), true);
  assert.doesNotMatch(await page.evaluate(() => gMarkdown()), /You said/);
  await ending({ guess: true }); assert.deepEqual(calls.map((c) => JSON.stringify(c.messages)), told, 'the AIs are not told');
  assert.equal(await leak(), false, 'nothing on the page gives the verdict away');
  assert.deepEqual(await page.$$eval('.gguess button', (b) => b.map((x) => x.textContent)), ['FOR', 'AGAINST', 'Show me']);
  assert.match(await text('.gguess'), /^Who do you think won\?/); assert.match(await text('#gbar'), /The verdict is in\. Say who you think won to see it/);
  let md0 = await page.evaluate(() => gMarkdown()); assert.match(md0, /WINNER: FOR/); assert.match(md0, /the lower total/); assert.doesNotMatch(md0, /You said/);
  await shot('debate-guess');
  await page.focus('.gguess [data-guess="against"]'); await page.keyboard.press('Enter');
  assert.equal(await text('.gsaid-line'), 'You said AGAINST. The judge said FOR.'); assert.equal(await page.evaluate(() => document.activeElement.className), 'gsaid-line');
  assert.deepEqual((await tags()).at(-1), ['J', "JUDGE'S VERDICT: FOR WINS"]); assert.match(await text('#gbar'), /Verdict: the FOR team wins, 15 to 27/); assert.match((await text('#glog')), /gave it the lower total/);
  md0 = await page.evaluate(() => { printPdf = (n, h) => { window._pdf = h; }; gPdf(); return gMarkdown() + window._pdf; }); assert.equal(md0.split('You said AGAINST. The judge said FOR.').length, 3, 'in both downloads');
  await shot('debate-guessed');
  await ending({ guess: true }); await page.click('.gguess .link'); assert.equal(await page.locator('.gsaid-line').count(), 0); assert.equal(await leak(), true); assert.doesNotMatch(await page.evaluate(() => gMarkdown()), /You said/);
  await ending({ guess: true }); await page.click('#gsetup-btn'); await page.uncheck('#g-guess'); assert.equal(await leak(), true, 'unticking shows it');
  await page.check('#g-guess'); assert.equal(await leak(), true, 'ticking later covers nothing that was shown');
  await debate({ opens: 'AGAINST' }, duo(), { guess: true }); reply = judge('No idea.'); await go(); await page.click('[data-guess="for"]'); assert.equal(await text('.gsaid-line'), 'You said FOR. The judge named no winner.');
  ok('Guess the winner: off by default; the verdict, its scores, its notes and the result line wait for a guess or Show me; no AI is told, and the downloads hold it all');

  // ---------- Short view (v0.47.0) ----------
  const firsts2 = await page.evaluate((l) => l.map((t) => gFirst(t)), [
    'It costs US$3.49 a month, e.g. the basic plan, i.e. less than coffee. Then more.', 'See e.g. Qwen and Dr. Tan vs. Mr. Lim at approx. 5 mg. Next.', 'First line\nSecond. Third', 'No. The plan fails. More', 'It is No. 3 on the list! More', '1. Move the plant. 2. Wait.',
    'He asked "why?" and left. Bye', '**Go now.** Then rest.', 'Is it so?" Yes.', 'We start at 9 a.m. Tomorrow we rest.', 'In the U.S. Senate it failed. So', 'Wait... then go. Stop', 'Pick option B. It is cheap.', 'v0.46.1 is out. Good', 'WINNER: FOR\nFOR: 1', 'no end at all', '茶便宜。咖啡贵。', 'Use tea, coffee, etc. Then stop.']);
  assert.deepEqual(firsts2, ['It costs US$3.49 a month, e.g. the basic plan, i.e. less than coffee.', 'See e.g. Qwen and Dr. Tan vs. Mr. Lim at approx. 5 mg.', 'First line', 'No.', 'It is No. 3 on the list!', '1. Move the plant.',
    'He asked "why?" and left.', '**Go now.**', 'Is it so?"', 'We start at 9 a.m.', 'In the U.S. Senate it failed.', 'Wait... then go.', 'Pick option B.', 'v0.46.1 is out.', 'WINNER: FOR', 'no end at all', '茶便宜。', 'Use tea, coffee, etc.']);
  const seenText = (i) => page.$$eval('#glog .gmsg', (e, k) => e[k].querySelector('.gbub').innerText.replace(/\s+/g, ' ').trim(), i);
  const full = 'It costs US$3.49, e.g. the basic plan. The rest follows. And more.';
  for (const mode of ['open', 'critic', 'debate', 'premortem', 'jury', 'relay', 'interview', 'verify']) {
    await open({ mode, rounds: 1, roundsBy: { debate: 1 }, members: duo() }); assert.equal(await text('#gview'), 'View: Full');
    reply = (b) => judge('WINNER: FOR\n' + SC(9, 5))(b) || { t: full, lines: [{ think: 'Hm.' }] };
    await page.fill('#input', 'Tea beats coffee. Full stop.'); await page.click('#send'); await settle();
    const before = await page.evaluate(() => [$('glog').innerHTML, gMarkdown()]), sent = calls.length;
    await page.click('#gview'); assert.equal(await text('#gview'), 'View: Short');
    const n0 = await page.locator('#glog .gmsg').count(); assert.ok(n0 > 1, mode);
    for (let i = 0; i < n0; i++) assert.match(await seenText(i), /^(It costs US\$3\.49, e\.g\. the basic plan\.|WINNER: FOR|NO CLEAR.*) More of \w+'s message$/, mode);
    assert.equal(await page.locator('#glog .think:visible').count(), 0); assert.match(await text('#glog .gme .gbub'), /^Tea beats coffee\. Full stop\.$/, 'his own message stays whole');
    assert.equal(await page.evaluate(() => gMarkdown()), before[1], 'Download chat holds the full text');
    await page.click('#gview'); assert.equal(await page.evaluate(() => $('glog').innerHTML), before[0], 'Full is as it was'); assert.equal(calls.length, sent);
  }
  // open and close: a tap, the keyboard, and what a screen reader is told; also while a run goes on
  await open({ rounds: 2, short: true, members: [AI('a', 'anthropic'), AI('b', 'gemini')] }); reply = () => ({ t: full, lines: [{ think: 'Hm.' }] });
  await page.check('#gstep'); await go(); assert.equal(await text('#gview'), 'View: Short', 'it stays for the tab');
  const bub = page.locator('#glog .gmsg .gbub').first(), btn = page.getByRole('button', { name: "More of A's message" });
  assert.equal(await btn.getAttribute('aria-expanded'), 'false'); await bub.click({ position: { x: 20, y: 14 } });
  assert.match(await seenText(0), /^It costs US\$3\.49, e\.g\. the basic plan\. The rest follows\. And more\. Less of A's message$/);
  assert.equal(await page.locator('#glog .think:visible').count(), 1); await page.click('#glog .think summary'); assert.equal(await page.locator('#glog .gfold.open').count(), 1, 'the reasoning opens without closing the message');
  assert.equal(await page.getByRole('button', { name: "Less of A's message" }).getAttribute('aria-expanded'), 'true');
  await go(); assert.equal(await page.locator('#glog .gfold.open').count(), 1, 'a new reply comes in short and leaves the open one open'); assert.match(await seenText(1), /plan\. More/);
  await bub.click({ position: { x: 20, y: 14 } }); assert.match(await seenText(0), /plan\. More/);
  await page.focus('#glog .gmore'); await page.keyboard.press('Enter'); assert.equal(await page.locator('#glog .gfold.open').count(), 1); await page.keyboard.press('Space'); assert.equal(await page.locator('#glog .gfold.open').count(), 0);
  await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('#glog .gbub'))); await page.evaluate(() => document.querySelector('#glog .gbub').click()); assert.equal(await page.locator('#glog .gfold.open').count(), 0, 'selecting text opens nothing');
  await page.click('#glog .gcopy'); await page.waitForTimeout(50); assert.equal(await page.evaluate(() => navigator.clipboard.readText()), full); assert.equal(await page.locator('#glog .gfold.open').count(), 0);
  // one sentence and nothing else: nothing to open
  await open({ rounds: 1, short: true, members: [AI('a', 'anthropic')] }); reply = () => ({ t: 'Just this.' }); await go(); assert.equal(await page.locator('.gmore').count(), 0);
  // on a phone the button sits in the bar
  for (const view of [{ width: 412, height: 860 }, { width: 360, height: 700 }]) {
    await open({ mode: 'debate', roundsBy: { debate: 1 }, guess: true, members: duo() }, view); reply = (b) => judge(LOW)(b) || { t: full }; await page.fill('#input', 'Tea'); await page.click('#send'); await settle();
    assert.equal(await page.evaluate(() => $('gview').parentNode.id), 'gbar'); await page.click('#gview'); assert.match(await seenText(0), /plan\. More/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await shot('short-phone-' + view.width);
    await page.click('[data-guess="for"]'); assert.match(await seenText(-1 + await page.locator('#glog .gmsg').count()), /^WINNER: FOR More/);
  }
  await page.setViewportSize({ width: 1280, height: 860 }); await page.waitForFunction(() => $('gview').parentNode.id === 'grow2');
  ok('Short view: first sentence or line of every AI reply in every mode, opened by a tap or the keyboard; Full, the prompts, Copy and the downloads are untouched');

  await debate(null); await toss(false); await go();
  // the scores: totals from the lines in the form asked for, never guessed or corrected
  const scored = async (t) => { reply = judge(t); await page.click('#gbar-final'); await settle(); return [await page.evaluate(() => gMode().result()), (await lines()).at(-1)]; };
  let sc = await scored('WINNER: FOR\nFOR: answers 7/10, evidence 8/10, honesty 9/10');
  assert.equal(sc[0], 'Verdict: the FOR team wins, without totals: the AGAINST score line is missing or cannot be read'); assert.match(sc[1], /^The AGAINST score line is missing or cannot be read, so no totals are shown\.$/);
  sc = await scored('WINNER: AGAINST\n' + SC(8, 7));
  assert.equal(sc[0], 'Verdict: the AGAINST team wins, 21 to 24, although it has the lower total'); assert.match(sc[1], /^J named the AGAINST team the winner but gave it the lower total, 21 to 24\. Both are shown as given\.$/);
  await shot('debate-lower-total');
  assert.equal((await scored('**WINNER: FOR**\n**FOR:** answers 8/10, evidence 7.5/10, honesty 9/10\n- AGAINST: answers 5/10, evidence 6/10, honesty 7/10.'))[0], 'Verdict: the FOR team wins, 24.5 to 18');
  assert.equal((await scored('WINNER: FOR\n' + SC(7, 7)))[0], 'Verdict: the FOR team wins, 21 to 21, although the totals are equal');
  assert.equal((await scored('WINNER: DRAW\n' + SC(7, 7)))[0], 'Verdict: a draw, 21 to 21');
  for (const bad of ['FOR: answers 11/10, evidence 8/10, honesty 9/10', 'FOR: 24/30', 'FOR: answers 8/10, evidence 8/10, honesty 8/10\nFOR: answers 9/10, evidence 8/10, honesty 8/10', 'FOR: answers eight, evidence 8/10, honesty 8/10'])
    assert.match((await scored(`WINNER: FOR\n${bad}\nAGAINST: answers 5/10, evidence 5/10, honesty 5/10`))[0], /wins, without totals: the FOR score line/);
  assert.match((await scored('WINNER: FOR'))[0], /without totals: both score lines are missing/);
  ok('The verdict: both totals in the result line; a score line that is missing or unreadable, or a winner with the lower total, is said, not guessed');

  // the phone
  await open({ mode: 'debate', roundsBy: { debate: 1 }, members: five() }, { width: 390, height: 844 });
  await page.evaluate(() => { $('g-topic').value = 'Tea beats coffee'; });
  reply = judge('WINNER: FOR'); await go();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await shot('debate-phone');
  await page.click('#newchat'); await page.evaluate(() => { gOpenSetup(false); $('g-debate').scrollIntoView(); });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && $('gsetup').scrollWidth <= $('gsetup').clientWidth), true);
  await shot('debate-phone-setup');
  ok('Debate team fits a phone');

  // ---------- Pre-mortem (v0.34.0) ----------
  const says = (b) => ({ t: `cause from ${b.model}` });
  const seen = (b) => ['ma', 'mb', 'mc'].filter((m) => lastOf(b).includes('cause from ' + m)).join();
  await open({ mode: 'premortem', rounds: 10, members: [AI('a', 'anthropic', { role: 'devil' }), AI('b', 'gemini'), AI('c', 'qwen')] });
  assert.match(await text('#gbar'), /3 AIs · 1 round · up to 3 calls · Pre-mortem mode/);
  await page.click('#gbar-btn');
  assert.match(await text('#gbar'), /Put the plan in the group notice, or send it as your message\./); assert.equal(calls.length, 0);
  reply = says;
  await page.fill('#input', 'Move the plant to flow by June'); await page.click('#send'); await settle();
  assert.equal(who(), 'abc');
  for (const c of calls) {
    assert.equal(seen(c), '', 'nobody sees another reason in the round');
    assert.match(lastOf(c), /\nTopic: Move the plant to flow by June/);
    assert.match(lastOf(c), /Your role in this group: pre-mortem\. It is six months from now and the plan has failed badly\./);
    assert.doesNotMatch(lastOf(c).replace('Do not reply [pass].', ''), /\[pass\]/);
    assert.doesNotMatch(lastOf(c), /Devil's advocate/);
  }
  assert.deepEqual(await tags(), [['A', 'PRE-MORTEM'], ['B', 'PRE-MORTEM'], ['C', 'PRE-MORTEM']]);
  assert.match(await text('#gbar'), /Finished · 1 round · To talk the reasons over, set Mode to Open/);
  await shot('premortem');
  // a further round: each has now read all the first reasons, and still answers blind
  await page.click('#gbar-btn'); await settle();
  assert.equal(who(), 'abcabc');
  assert.deepEqual(calls.slice(3).map(seen), ['mb,mc', 'ma,mc', 'ma,mb'], 'the first reasons, each once');
  for (const c of calls.slice(3)) { assert.match(lastOf(c), /pre-mortem, a further round/); assert.equal((lastOf(c).match(/cause from/g) || []).length, 2); }
  // then Open: the held reasons arrive, and the role comes back
  await page.selectOption('#gmode', 'open'); await page.fill('#input', 'discuss'); await page.click('#send'); await settle();
  assert.deepEqual(calls.slice(6).map(seen), ['mb,mc', 'ma,mc', 'ma,mb']);
  assert.equal(roleIn(calls[6]), "Devil's advocate");
  ok("Pre-mortem: every AI answers blind, the reasons are shared after the round, and Open can take them up");

  await open({ mode: 'premortem', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'qwen')] });
  await page.fill('#gnote-text', 'Plan: open a second lab').catch(() => page.evaluate(() => { $('gnote-text').value = 'Plan: open a second lab'; }));
  await page.evaluate(() => { $('gstep').checked = true; }); await go();
  assert.equal(calls.length, 1); assert.equal(await page.$eval('#gmode option[value="open"]', (o) => o.disabled), true, 'no switching halfway, which would break the blind');
  await page.evaluate(() => { $('gstep').checked = false; });
  await page.fill('#input', 'the lab is in Tuas'); await page.click('#send'); await go();
  assert.equal(calls.length, 3); assert.match(lastOf(calls[1]), /Added to the topic: the lab is in Tuas/); assert.equal(seen(calls[2]), '');
  await page.click('#newchat'); await page.click('#gsetup-btn'); await member(0);
  assert.equal(await page.isDisabled('.f-role'), true); assert.match(await text('.gs-rolenote'), /^Every AI already has a job in Pre-mortem mode, so there are no roles\./);
  assert.equal(await page.isHidden('#g-options-wrap'), true); assert.equal(await text('#g-modebox-head'), 'PRE-MORTEM');
  assert.match(await text('#g-modebox-note'), /^Each AI is told the plan failed.*Max characters is 200, about 25 words\. Raise it below for fuller reasons\./);
  assert.equal(await page.isDisabled('#g-final'), true); assert.equal(await page.isDisabled('#g-critic'), true);
  assert.equal(await page.isHidden('#g-debate'), true);
  assert.equal(await page.inputValue('#g-rounds'), '1');
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-modebox').offsetTop - 70; }); await shot('premortem-setup');
  ok('Pre-mortem: takes the plan from the notice or a message, no roles, its own single round');

  // ---------- Jury (v0.35.0) ----------
  const votes = (map) => (b) => (/Your role in this group: juror\. /.test(lastOf(b)) ? { t: map[b.model.slice(1)] } : { t: `reason from ${b.model}` });
  await open({ mode: 'jury', members: ['a', 'b', 'c', 'd'].map((k, i) => AI(k, ['anthropic', 'gemini', 'qwen', 'deepseek'][i], k === 'a' ? { role: 'devil' } : {})) });
  assert.match(await text('#gbar'), /4 AIs · 2 rounds · up to 8 calls · Jury mode/);
  await page.click('#gbar-btn'); assert.match(await text('#gbar'), /Put the question in the group notice/); assert.equal(calls.length, 0);
  reply = votes({ a: 'VERDICT: Yes\nCONFIDENCE: 80%\nREASON: It pays back in a year.', b: '**Verdict:** No.\n**Confidence:** 55%\n**Reason:** The verdict: yes camp ignores\nthe confidence: 10% repair record.**', c: 'VERDICT: YES CONFIDENCE: 0.9 REASON: We need <b>two</b>', d: 'Verdict: yes\nConfidence: 70' });
  await page.fill('#input', 'Should we buy the reactor?'); await page.click('#send'); await settle();
  assert.equal(who(), 'abcd' + 'b', 'four votes, then only the dissenter');
  for (const c of calls.slice(0, 4)) {
    assert.doesNotMatch(allOf(c), /\): VERDICT|\*\*Verdict/i, 'votes are blind');
    assert.match(lastOf(c), /VERDICT: one of these, word for word: Yes \/ No\nCONFIDENCE: .*\nREASON: your main reason, in one sentence\nSay no more than that/); assert.match(lastOf(c), /exactly these three lines/);
    assert.doesNotMatch(lastOf(c), /Devil's advocate/);
  }
  const last = lastOf(calls[4]);
  assert.match(last, /\[System\] Tally\. Yes: 3 \(A 80%, C 90%, D 70%\)\. No: 1 \(B 55%\)\. The jury says Yes, 3 to 1\. Now only the minority explains in full: B\./);
  assert.match(last, /You voted "No", and the jury's answer is "Yes"; the tally is above\./);
  assert.deepEqual(await tags(), [['A', 'YES · 80% SURE'], ['B', 'NO · 55% SURE'], ['C', 'YES · 90% SURE'], ['D', 'YES · 70% SURE'], ['B', 'EXPLAINS']]);
  assert.match(await text('.gtally'), /^TALLYYes3A 80%: It pays back in a year\.C 90%: We need <b>two<\/b>D 70%, gave no reasonNo1B 55%: The verdict: yes camp ignores the confidence: 10% repair record\.$/);
  assert.match(last, /A \(juror\): VERDICT: Yes CONFIDENCE: 80% REASON: It pays back in a year\./, 'the one who explains has read the reasons');
  assert.match((await lines())[0], /with a reason in one sentence\. Then the tally is shown with the reasons, and only the minority explains in full\./);
  assert.match(await text('#gbar'), /Finished · 2 rounds ?The jury says Yes, 3 to 1 · Next: up to 8 calls/);
  await shot('jury');
  assert.match(await page.evaluate(() => gMarkdown()), /- \*\*Verdicts to choose from:\*\* Yes, No\n[\s\S]*\[System\] Tally\. Yes: 3/);
  ok('Jury: blind votes with a confidence, the tally is shown, and only the dissenter explains');

  // a second vote, now all agreed: the least sure one argues the other side, and the next vote starts afresh
  reply = votes({ a: 'VERDICT: No\nCONFIDENCE: 60%', b: 'VERDICT: No\nCONFIDENCE: 90%', c: 'VERDICT: No', d: 'VERDICT: No\nCONFIDENCE: 200%' });
  await page.click('#gbar-btn'); await settle();
  assert.equal(who().slice(5), 'abcda');
  assert.match(lastOf(calls[5]), /This is a new vote\./); assert.match(lastOf(calls[5]), /B \(juror, explaining its verdict\): reason from mb/);
  assert.match((await lines()).join('\n'), /No: 4 \(A 60%, B 90%, C no confidence given, D no confidence given\)\. The jury says No, all 4 votes\./);
  assert.match(lastOf(calls[9]), /Argue for "Yes"\./);
  assert.match(await text('#gbar'), /The jury says No, all 4 votes\. A argued the other side ·/); assert.match(await text('#gbar-btn'), /^2 more rounds$/);
  // a split: everyone who voted explains; a reply with no verdict and a failed call are not counted, and said so
  reply = (b, l) => (b.model === 'md' ? { error: 'offline' } : votes({ a: 'VERDICT: Yes\nCONFIDENCE: 51%', b: 'VERDICT: No\nCONFIDENCE: 52%', c: 'It depends on the price.' })(b, l));
  await page.fill('#input', 'And at half the price?'); await page.click('#send'); await settle();
  assert.equal(who().slice(10), 'abcd' + 'ab');
  assert.match((await lines()).join('\n'), /The jury is split, 1 to 1\. Not counted, because no clear verdict came: C, D\. Now everyone who voted explains in full: A, B\./);
  assert.ok((await tags()).some((t) => t.join() === 'C,NO CLEAR VERDICT'));
  assert.match(lastOf(calls[14]), /the jury has no single answer/); assert.match(lastOf(calls[11]), /A \(for the other side; it voted No\): reason from ma/);
  ok('Jury: all agreed brings one voice for the other side, a split makes everyone explain, and a vote that cannot be read is named, not guessed');

  // the votes stay off the screen until all are in, with the tally; a failed one shows at once
  await open({ mode: 'jury', members: ['a', 'b', 'c', 'd'].map((k, i) => AI(k, ['anthropic', 'gemini', 'qwen', 'deepseek'][i])) });
  reply = (b, l) => (b.model === 'mb' ? { error: 'offline' } : votes({ a: 'VERDICT: Yes\nCONFIDENCE: 80%\nREASON: ra', c: 'VERDICT: Yes\nCONFIDENCE: 90%\nREASON: rc', d: 'VERDICT: Yes\nCONFIDENCE: 70%\nREASON: rd' })(b, l));
  await page.evaluate(() => { $('gstep').checked = true; }); await page.fill('#input', 'Q?'); await page.click('#send'); await settle();
  assert.equal((await tags()).length, 0); assert.match(await text('#gwaiting'), /^In so far: 1 of 4 votes\. You see them together, with the tally, when the last one is in, or if you stop the run\.$/); await shot('jury-waiting');
  await go(); await go(); assert.equal((await tags()).length, 0); assert.match(await text('#gwaiting'), /2 of 4/); assert.match(await text('#glog'), /B couldn't reply/);
  const early = await page.evaluate(() => gMarkdown()); assert.match(early, /\*\*Not in this file:\*\* 2 replies already in, held back until the round is over\./); assert.doesNotMatch(early, /REASON: ra/);
  await page.evaluate(() => { $('gstep').checked = false; }); await go();
  assert.equal(who(), 'abcdd', 'all agree, so only the least sure one speaks'); assert.equal(await page.$('#gwaiting'), null);
  assert.deepEqual(await page.$$eval('#glog .gmsg .who, #glog .gpill.err, #glog .gtally', (e) => e.map((x) => (x.className === 'gtally' ? 'tally' : x.textContent[0]))), ['A', 'B', 'C', 'D', 'tally', 'D'], 'each at its own place');
  assert.match(await text('.gtally'), /A 80%: raC 90%: rcD 70%: rdNot counted/);
  assert.doesNotMatch(await page.evaluate(() => gMarkdown()), /Not in this file/);
  ok('Jury: votes and reasons show together once all have voted, also when all agree; a failed vote shows at once');

  // all votes agree (v0.45.0, Gary 26/12/26): one more call, for the other side, by the least sure juror
  const jurors = ['a', 'b', 'c', 'd', 'e'], makers = ['gemini', 'qwen', 'openai', 'grok', 'deepseek'];
  const jury = async (options, map, more = {}) => {
    await open({ mode: 'jury', callCap: 10, members: jurors.map((k, i) => AI(k, makers[i])), ...more });
    if (options) await page.evaluate((o) => { $('g-options').value = o; }, options);
    reply = (b, l) => { const v = map[b.model.slice(1)]; return /Your role in this group: juror\. /.test(l) ? (v === null ? { error: 'offline' } : { t: Array.isArray(v) ? `VERDICT: ${v[0]}\nCONFIDENCE: ${v[1]}\nREASON: r${b.model}, with confidence: 10% in it` : v }) : map.last || { t: `case by ${b.model}.\nThis would be right if: x.` }; };
    assert.match(await text('#gbar'), /up to 10 calls/); await page.fill('#input', 'Move or wait?'); await page.click('#send'); await settle();
  };
  const W = (...c) => Object.fromEntries(jurors.map((k, i) => [k, ['WAIT', c[i]]]));
  await jury('MOVE, WAIT', W('80%', '72%', '92%', '86%', '65%'));
  assert.equal(who(), 'abcdee'); const other = lastOf(calls[5]);
  assert.ok(other.includes('Your role in this group: juror, speaking for the other side. All the votes went to "WAIT", yours too; the tally is above. Your vote was one of the least sure, so you now make the best honest case against it. Argue for "MOVE". Give the strongest reason for it. Then take the reason the jurors gave most often and answer it; if you can\'t, say so. Then name the one thing the jury may have missed. Do not make the facts sound stronger than they are. Then end with one line that starts "This would be right if:" and says what would have to be true. If making this case has changed your mind, say so. Rules that the topic sets come first. Do not invent facts. Do not reply [pass].\n\nYour turn. Aim for about 25 words.'), other);
  for (const k of 'abcd') assert.match(other, new RegExp(`${k.toUpperCase()} \\(juror\\): VERDICT: WAIT CONFIDENCE: \\d+% REASON: rm${k}`), 'it reads every vote with its reason');
  assert.match(other, /\[System\] Tally\. WAIT: 5 \(A 80%, B 72%, C 92%, D 86%, E 65%\)\. The jury says WAIT, all 5 votes\.\n/); assert.match(allOf(calls[5]), /VERDICT: WAIT\nCONFIDENCE: 65%/, 'and its own vote');
  assert.deepEqual((await tags()).at(-1), ['E', 'FOR THE OTHER SIDE; IT VOTED WAIT']);
  assert.match(await text('#gbar'), /Finished · 2 rounds ?The jury says WAIT, all 5 votes\. E argued the other side · Next: up to 10 calls/); assert.match(await text('#gbar-btn'), /^2 more rounds$/);
  assert.equal(await page.$eval('#glog .gmsg .gbub', (e) => e.textContent), 'VERDICT: WAIT\nCONFIDENCE: 80%\nREASON: rma, with confidence: 10% in it', 'three lines');
  assert.equal(await page.$$eval('#glog .gmsg .gbub', (e) => e.at(-1).textContent), 'case by me.\nThis would be right if: x.');
  assert.match(await page.evaluate(() => gMarkdown()), /A \(juror\):\*\* VERDICT: WAIT {2}\nCONFIDENCE: 80% {2}\nREASON: rma[\s\S]*E \(for the other side; it voted WAIT\):\*\* case by me\./);
  assert.equal((await lines()).length, 2, 'the mode and the tally, no "nobody has to explain"');
  // a tie goes to the first in Set up; a confidence that cannot be read is not picked, unless none can
  await jury('MOVE, WAIT', W('80%', '65%', 'fairly sure', '86%', '65%')); assert.equal(who(), 'abcdeb');
  await jury('MOVE, WAIT', { ...W('high', 'high', 'high', 'high', 'high'), a: 'It depends.' }); assert.equal(who(), 'abcdeb'); assert.match(await text('#gbar'), /The jury says WAIT, 4 of 5 votes\. B argued the other side/);
  // one dissenter: the old step and the old text
  await jury('MOVE, WAIT', { ...W('80%', '72%', '92%', '', '65%'), d: ['MOVE', '60%'] }); assert.equal(who(), 'abcded');
  assert.match(lastOf(calls[5]), /juror, explaining your verdict\. You voted "MOVE", and the jury's answer is "WAIT"/); assert.doesNotMatch(lastOf(calls[5]), /other side/); assert.doesNotMatch(await text('#gbar'), /other side/);
  // three verdicts: it takes the strongest of the ones nobody voted for
  await jury('MOVE, WAIT, SPLIT', W('60%', '72%', '92%', '86%', '65%')); assert.equal(who(), 'abcdea'); assert.match(lastOf(calls[5]), /Argue for the strongest of these: MOVE, SPLIT\. Give/);
  // a single readable vote is no agreement; a failed call for the other side is shown and not replaced
  await jury('MOVE, WAIT', { a: ['WAIT', '60%'], b: 'x', c: 'x', d: 'x', e: null }); assert.equal(who(), 'abcde'); assert.match((await lines()).at(-1), /Nobody dissented/);
  await jury('MOVE, WAIT', { ...W('80%', '72%', '92%', '86%', '65%'), last: { error: 'offline' } }); assert.equal(who(), 'abcdee');
  assert.match(await text('#glog'), /E couldn't reply/); assert.doesNotMatch(await text('#gbar'), /argued the other side/);
  // Stop after the vote leaves the other side for "1 more round"
  await open({ mode: 'jury', members: jurors.map((k, i) => AI(k, makers[i])) }); reply = votes(Object.fromEntries(jurors.map((k) => [k, 'VERDICT: Yes\nCONFIDENCE: 50%'])));
  await page.evaluate(() => { $('gstepr').checked = true; }); await page.fill('#input', 'Q?'); await page.click('#send'); await settle(); await page.click('#gbar-end');
  assert.match(await text('#gbar'), /The jury says Yes, all 5 votes · Next/); assert.match(await text('#gbar-btn'), /^1 more round$/); await go(); assert.equal(who(), 'abcdea');
  ok('Jury: when all votes agree, the least sure juror argues the other side, in one more call and under its own label');

  // own verdicts, one starting with another; Stop between the vote and the reasons
  await open({ mode: 'jury', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'qwen')] });
  await page.click('#gsetup-btn');
  assert.equal(await page.isDisabled('#g-rounds'), true); assert.equal(await page.isDisabled('#g-final'), true); assert.equal(await page.isHidden('#g-debate'), true);
  await page.fill('#g-options', 'Guilty, Not guilty, guilty , Not proven');
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-modebox').offsetTop - 70; }); await shot('jury-setup');
  reply = votes({ a: 'VERDICT: Not guilty\nCONFIDENCE: 60%', b: 'VERDICT: "Not proven"\nCONFIDENCE: 60%', c: 'VERDICT: Not guilty, on balance\nCONFIDENCE: 60%' });
  await page.fill('#gnote-text', 'Did he do it?').catch(() => page.evaluate(() => { $('gnote-text').value = 'Did he do it?'; }));
  await page.evaluate(() => { $('gstepr').checked = true; }); await go();
  assert.match(lastOf(calls[0]), /word for word: Guilty \/ Not guilty \/ Not proven/);
  assert.match((await lines()).at(-1), /Not guilty: 2 \(A 60%, C 60%\)\. Not proven: 1 \(B 60%\)/);
  assert.equal(await page.isDisabled('#g-options'), true);
  await page.click('#gbar-end'); assert.equal(calls.length, 3);
  assert.match(await text('#gbar-btn'), /^1 more round$/);
  await go(); assert.equal(who(), 'abcb', 'the dissenter can still be asked');
  assert.equal(await page.evaluate(() => JSON.stringify({ ...sessionStorage }).includes('Not proven')), false);
  await open({ mode: 'jury', members: [AI('a', 'anthropic'), AI('b', 'gemini')] });
  assert.match(await text('#gbar'), /A jury needs at least 3 AIs\. You have 2, so add 1 in Set up\./);
  await open({ mode: 'jury', callCap: 5, members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'qwen')] });
  await page.fill('#input', 'x'); await page.click('#send'); assert.equal(calls.length, 0);
  assert.match(await text('#gbar'), /Your message would start a run of up to 6 calls, over your cap of 5/);
  ok('Jury: verdicts of your own, Stop before the reasons, at least 3 AIs, and the call cap holds');

  await open({ mode: 'jury', members: ['a', 'b', 'c'].map((k, i) => AI(k, ['anthropic', 'gemini', 'qwen'][i])) }, { width: 390, height: 844 });
  reply = votes({ a: 'VERDICT: Yes\nCONFIDENCE: 80%', b: 'VERDICT: No\nCONFIDENCE: 55%', c: 'VERDICT: Yes\nCONFIDENCE: 90%' });
  await page.fill('#input', 'Q?'); await page.click('#send'); await settle();
  assert.ok(await page.$eval('#gbar-what', (e) => e.clientWidth > 320), 'the result has the whole width');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await shot('jury-phone');
  ok('Jury fits a phone');

  // ---------- Relay (v0.36.0) ----------
  const step = (b) => (lastOf(b).match(/Your role in this group: (drafter|improver|finaliser|Fact-checker)/) || [])[1] || '';
  const ver = (b, l, k) => ({ t: step(b) === 'Fact-checker' ? `notes ${k}: price "can't confirm"` : `version ${k} from ${b.model}\n\n${'long line. '.repeat(60)}end ${k}` });
  const has = (b) => [...allOf(b).matchAll(/version (\d+) from/g)].map((x) => x[1]).join();
  await open({ mode: 'relay', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('f', 'qwen', { role: 'fact' }), AI('c', 'deepseek')] });
  assert.match(await text('#gbar'), /4 AIs · 1 round · up to 4 calls · Relay mode/);
  assert.match(await text('#gchips'), /DRAFTS.*IMPROVES.*FACT-CHECK.*FINALISES/);
  assert.match(await text('#gread'), /1 round · full text · 40 calls max/);
  await page.click('#gbar-btn'); assert.match(await text('#gbar'), /Say what to write in the group notice/); assert.equal(calls.length, 0);
  reply = ver;
  await page.fill('#input', 'Write a notice about the lab closing'); await page.click('#send'); await settle();
  assert.equal(who(), 'abfc');
  assert.deepEqual(calls.map(step), ['drafter', 'improver', 'Fact-checker', 'finaliser']);
  assert.deepEqual(calls.map(has), ['', '1', '2', '2'], 'each sees only the latest version');
  assert.match(allOf(calls[3]), /F \(fact-checker, no web search\): notes 3/); assert.match(lastOf(calls[3]), /The Fact-checker's notes on it are above too/);
  for (const c of calls) {
    assert.equal(c.messages.length, 1, 'nobody carries its own earlier turns'); assert.match(lastOf(c), /\nTask: Write a notice about the lab closing/);
    assert.match(lastOf(c), /- Post the whole text you are asked for/); assert.doesNotMatch(lastOf(c), /words at most/);
  }
  assert.deepEqual(await tags(), [['A', 'DRAFT'], ['B', 'IMPROVED'], ['F', 'FACT-CHECK, NO SEARCH'], ['C', 'FINAL VERSION']]);
  assert.match(await page.$$eval('#glog .gmsg .gbub', (e) => e.at(-1).textContent), /^version 4 from mc\n\nlong line[\s\S]*end 4$/, 'never cut at Max characters');
  assert.match(await text('#gbar'), /Finished · 1 round · Final version by C/);
  await shot('relay');
  assert.match(await page.evaluate(() => gMarkdown()), /- \*\*Steps:\*\* A drafts, B improves, F checks the facts, C finalises\n[\s\S]*C \(final version\):\*\*\n\nversion 4 from mc\n\nlong/);
  ok('Relay: draft, improve, check, finalise; each sees only the latest version, whole, and the notes reach the last step');

  // another pass works from the final version, with every message of Gary's; then Open has it all
  await page.fill('#input', 'Shorter, please'); await page.click('#send'); await settle();
  assert.equal(who().slice(4), 'abfc');
  assert.deepEqual(calls.slice(4).map(has), ['4', '5', '6', '6']);
  assert.match(lastOf(calls[4]), /There is a version already, C's, above\. Work from it: do what has been added to the task since/);
  for (const c of calls.slice(4)) { assert.match(lastOf(c), /lab closing/); assert.match(lastOf(c), /Shorter, please/); }
  await page.selectOption('#gmode', 'open'); await page.evaluate(() => { gs.members[2].role = undefined; delete gs.members[2].role; });
  await page.fill('#input', 'Any last thoughts?'); await page.click('#send'); await settle();
  assert.equal(has(calls[8]), '1,2,4,5,6,8', 'back in Open an AI reads every version, its own too');
  ok('Relay: a further pass starts from the final version, and Open can pick the chat up');

  // a failed drafter: the next AI writes it; a failed finaliser is said so; a long version is not dropped
  await open({ mode: 'relay', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'deepseek')] });
  reply = (b) => (b.model === 'ma' ? { error: 'offline' } : b.model === 'mc' ? { error: 'offline' } : { t: 'version 2 from mb ' + 'x'.repeat(30000) });
  await page.fill('#input', 'Write it'); await page.click('#send'); await settle();
  assert.match(lastOf(calls[1]), /No version has reached you, because the steps before you failed, so write it yourself from the task\./);
  assert.ok(lastOf(calls[2]).includes('x'.repeat(30000)));
  assert.ok(calls[2].max_tokens === undefined || calls[2].max_tokens >= 17000);
  assert.match(await text('#gbar'), /Not finalised: the latest version is B's/);
  ok('Relay: a failed step is made up for or named, and a long version goes on whole');

  // Set up: who drafts, checks and finalises; a video goes to Gemini once
  await open({ mode: 'relay', members: [AI('a', 'anthropic'), AI('b', 'gemini', { role: 'devil' }), AI('c', 'deepseek'), AI('d', 'openai')] });
  await page.click('#gsetup-btn');
  await page.selectOption('#g-step-draft', 'd'); await page.selectOption('#g-step-final', 'a'); await page.selectOption('#g-step-fact', 'c');
  assert.deepEqual(await page.evaluate(() => gSteps().map(([m, k]) => m.id + k)), ['ddraft', 'bimprove', 'cfact', 'afinalise']);
  await member(1); assert.match(await text('.gs-rolenote'), /^B is an improver for the whole run, so it takes no role\. The role you picked comes back when that changes\. The steps, the Fact-checker's too, are picked under RELAY\./);
  await page.evaluate(() => { $('gsetup').scrollTop = $('g-modebox').offsetTop - 70; }); await shot('relay-setup');
  reply = ver;
  await page.fill('#input', 'Summarise https://www.youtube.com/watch?v=dQw4w9WgXcQ'); await page.click('#send'); await settle();
  await page.fill('#input', 'Again'); await page.click('#send'); await settle();
  const video = (b) => JSON.stringify(b.messages).includes('"type":"video"');
  assert.deepEqual(calls.map(video), [false, true, false, false, false, false, false, false], 'the video is sent once');
  assert.match(lastOf(calls[5]), /You watched https:\/\/www\.youtube\.com\S+ in an earlier turn\. It is not sent again/);
  await page.selectOption('#g-step-draft', 'c'); assert.deepEqual(await page.evaluate(() => gSteps().map(([m, k]) => m.id + k)), ['cdraft', 'bimprove', 'dimprove', 'afinalise']);
  assert.equal(await page.evaluate(() => gs.members[1].role), 'devil');
  await open({ mode: 'relay', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('f', 'qwen', { role: 'fact' })] });
  assert.match(await text('#gbar'), /Relay needs 3 AIs: one to draft, one to improve, one to finalise, on top of the Fact-checker\. Add 1 in Set up\./);
  ok('Relay: the steps are picked in Set up, and a YouTube video is sent to an AI only once');

  await open({ mode: 'relay', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'deepseek')] }, { width: 390, height: 844 });
  reply = ver; await page.fill('#input', 'Write it'); await page.click('#send'); await settle();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await shot('relay-phone');
  ok('Relay fits a phone');

  // ---------- Interview (v0.37.0) ----------
  const asks = (b) => (/Your role in this group: interviewer/.test(lastOf(b)) ? 'q' : /Your role in this group: adviser/.test(lastOf(b)) ? 'a' : '?');
  const kinds = () => calls.map(asks).join('');
  const chat = (b, l, k) => (asks(b) === 'q' ? `question ${k}?` : `answer ${k}\n\n${'why. '.repeat(90)}end ${k}`);
  await open({ mode: 'interview', maxChars: 200, members: [AI('a', 'anthropic'), AI('b', 'gemini', { role: 'devil' }), AI('c', 'deepseek')] });
  assert.deepEqual(await page.evaluate(() => ['Go', 'go!', 'GO.', 'ok go ahead', 'Budget is 500. Go!', 'SGD 500, two weeks\ngo', 'let’s go', 'you can go now', 'please go'].map(gSaysGo)), Array(9).fill(true));
  assert.deepEqual(await page.evaluate(() => ['', 'go on', "don't go", 'No, don’t go yet', 'where should I go?', 'I will go to Japan', 'stay or go?', 'Go to Osaka first', 'cargo'].map(gSaysGo)), Array(9).fill(false));
  assert.match(await text('#gbar'), /3 AIs · 1 round · up to 3 calls · Interview mode/);
  await page.fill('#input', 'go'); await page.click('#send'); assert.match(await text('#gbar'), /Say what the interview is about/); assert.equal(calls.length, 0);
  reply = (b, l, k) => ({ t: chat(b, l, k) });
  await page.fill('#input', 'Help me pick a laptop'); await page.click('#send'); await settle();
  assert.equal(kinds(), 'qqq'); assert.match(allOf(calls[2]), /A \(question\): question 1\?[\s\S]*B \(question\): question 2\?/, 'each sees what the others asked');
  assert.deepEqual(await tags(), [['A', 'QUESTION'], ['B', 'QUESTION'], ['C', 'QUESTION']]);
  assert.match(await text('#gbar'), /Your turn · 1 round · Answer in one message, or press Go · Next: up to 3 calls/);
  assert.equal(await page.isVisible('#gbar-go'), true); await shot('interview');
  await page.fill('#input', 'SGD 2000, mostly photos'); await page.click('#send'); await settle();
  assert.equal(kinds(), 'qqqqqq', 'they keep asking until he says go'); assert.match(lastOf(calls[3]), /SGD 2000, mostly photos/);
  // Go takes the draft along, and every AI answers, whole
  await page.fill('#input', 'Light, too.'); await page.click('#gbar-go'); await settle();
  assert.equal(kinds(), 'qqqqqqaaa'); assert.match(lastOf(calls[6]), /Host: Light, too\.\n+Go\./); assert.match(lastOf(calls[6]), /The word limit does not apply to this message/); assert.doesNotMatch(lastOf(calls[6]), /Aim for about/);
  assert.match(await page.$$eval('#glog .gmsg .gbub', (e) => e.at(-1).textContent), /^answer 9\n\nwhy[\s\S]*end 9$/);
  assert.match(await text('#gbar'), /Answered by 3 of 3 AIs/); assert.equal(await page.isVisible('#gbar-go'), false);
  assert.ok((await lines()).some((x) => /Host said go\. The questions are over/.test(x)));
  await page.fill('#input', 'What about a Mac?'); await page.click('#send'); await settle();
  assert.equal(kinds().slice(9), 'aaa'); assert.match(lastOf(calls[9]), /Answer what Host has sent since/);
  assert.match(await page.evaluate(() => gMarkdown()), /A \(question\):\*\* question 1\?[\s\S]*C \(answer\):\*\*\n\nanswer 9\n\nwhy/);
  // picked again, it is a new interview
  await page.selectOption('#gmode', 'open'); await page.selectOption('#gmode', 'interview');
  await page.fill('#input', 'Now a phone'); await page.click('#send'); await settle(); assert.equal(kinds().slice(12), 'qqq');
  await page.click('#gbar-go'); await settle(); assert.equal(kinds().slice(15), 'aaa'); assert.match(lastOf(calls[15]), /Now give your full answer/);
  ok('Interview: one question each a round until Go, then whole answers');

  // go while they are asking: the questions left are dropped, everyone answers once
  await open({ mode: 'interview', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'deepseek')] });
  reply = (b, l, k) => ({ t: chat(b, l, k) });
  await page.check('#gstep'); await page.fill('#input', 'Help me pick a laptop'); await page.click('#send'); await settle();
  assert.equal(kinds(), 'q'); await page.fill('#input', 'Any will do. Go'); await page.click('#send'); await page.uncheck('#gstep');
  assert.match(await text('#gbar'), /Resume: up to 3 calls/);
  await page.click('#gbar-btn'); await settle(); assert.equal(kinds(), 'qaaa'); assert.match(await text('#gbar'), /Finished · 2 rounds · Answered by 3 of 3 AIs/);
  // nobody has more to ask; the first message already says go
  await open({ mode: 'interview', members: [AI('a', 'anthropic'), AI('b', 'gemini')] });
  reply = () => ({ t: '[pass]' }); await page.fill('#input', 'Pick a colour'); await page.click('#send'); await settle();
  assert.match(await text('#gbar'), /They have no more questions\. Press Go for their answers/);
  await open({ mode: 'interview', members: [AI('a', 'anthropic'), AI('b', 'gemini')] });
  reply = (b, l, k) => (b.model === 'mb' ? { error: 'offline' } : { t: chat(b, l, k) }); await page.fill('#input', 'Pick a colour. Go.'); await page.click('#send'); await settle();
  assert.equal(kinds(), 'aa'); assert.match(await text('#gbar'), /Answered by 1 of 2 AIs/);
  ok('Interview: Go in the middle of a round, no more questions, and Go at once');

  await open({ mode: 'interview', members: [AI('a', 'anthropic', { role: 'devil' }), AI('b', 'gemini')] }, { width: 390, height: 844 });
  reply = (b, l, k) => ({ t: chat(b, l, k) }); await page.fill('#input', 'Pick a laptop'); await page.click('#send'); await settle();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.equal(await page.isVisible('#gbar-go'), true); await shot('interview-phone');
  ok('Interview fits a phone');

  // ---------- Verify (v0.38.0) ----------
  const vjob = (b) => (/Your role in this group: the one who answers/.test(lastOf(b)) ? 'A' : /Your role in this group: checker, without web search/.test(lastOf(b)) ? 'c' : /Your role in this group: checker, with web search/.test(lastOf(b)) ? 'w' : '?');
  const table = () => page.$$eval('.gchecks', (e) => [...e.at(-1).querySelectorAll('tr')].map((tr) => [...tr.children].map((x) => [...x.querySelectorAll('.mk')].map((y) => y.lastChild.textContent.trim()).join(' / ') || x.textContent).join('|')));
  const vkinds = () => calls.map(vjob).join('');
  const checks = { mb: '1. Facts: "looks wrong". Point: not supported. Reason: boiling point of THF is 66 °C, not 56.\n**2.** Facts: “Can’t confirm”. Point: no point made. Reason: the price.\n3. Facts: no problem seen. Point: supported. Reason: the formula.', mc: '1. Facts: No problem seen. Point: Supported. Reason: the formula\n2. Facts: No problem seen. Point: Supported. Reason: the density' };
  const vreply = (b, l, k) => ({ t: vjob(b) === 'A' ? `answer ${k}\n\n1. ${'fact. '.repeat(90)}\n2. It costs 5.\n3. C4H8O\nend ${k}` : checks[b.model] });
  await open({ mode: 'verify', maxChars: 200, members: [AI('a', 'anthropic', { role: 'fact', search: true }), AI('b', 'gemini', { role: 'devil' }), AI('c', 'openai', { role: 'fact', search: true })] });
  assert.match(await text('#gbar'), /3 AIs · 1 round · up to 3 calls · Verify mode/); assert.match(await text('#gread'), /1 round · full text/);
  assert.match(await text('#gchips'), /ANSWERS.*CHECKS.*CHECKS/);
  await page.click('#gbar-btn'); assert.match(await text('#gbar'), /Put the question in the group notice/); assert.equal(calls.length, 0);
  reply = vreply;
  await page.fill('#input', 'What should I know about THF?'); await page.click('#send'); await settle();
  assert.equal(vkinds(), 'Acc'); assert.ok(calls.every((c) => !('search' in c)), "a Fact-checker's tick from another mode does not carry over to Verify");
  assert.match(lastOf(calls[1]), /A has answered the topic; its latest answer is above, marked "\(answer\)"[\s\S]*Never say that anything is verified, confirmed or proven/); assert.match(allOf(calls[1]), /A \(answer\): answer 1\n\n1\. fact[\s\S]*end 1/);
  const CHECK = /\(checker, |boiling point of THF|formula\n2\./;
  for (const c of [calls[1], calls[2]]) {
    assert.doesNotMatch(allOf(c), CHECK, 'the checks are blind'); assert.match(lastOf(c), /You check blind: you see only the answer, never another check\./);
    assert.match(lastOf(c), /Its own rules come first and win over the ones here\. Check each claim against the rules and the facts given there first\. Go by what you know only where the topic does not limit you: if it says to use only its own facts, do the same\. You cannot look anything up\./);
  }
  assert.match(lastOf(calls[0]), /Rules that the topic sets come first and win over the ones here\./);
  assert.deepEqual(await tags(), [['A', 'ANSWER'], ['B', 'CHECK, NO SEARCH'], ['C', 'CHECK, NO SEARCH']]);
  assert.deepEqual(await page.evaluate(() => gc.messages.filter((m) => m.marks).map((m) => m.marks)), [{ 1: { facts: 'wrong', point: 'no' }, 2: { facts: 'unsure', point: 'none' }, 3: { facts: 'fine', point: 'yes' } }, { 1: { facts: 'fine', point: 'yes' }, 2: { facts: 'fine', point: 'yes' } }]);
  assert.match(await text('#gbar'), /Finished · 1 round\s*Questioned, by most checkers first: claim 1 “looks wrong” \(B\), “not supported” \(B\); claim 2 “can't confirm” \(B\); 2 of 12 marks missing, see “not checked” · Next/);
  assert.match(await page.textContent('#gbar-what'), /^Questioned/, 'no stray dot before the result');
  assert.deepEqual(await table(), ['CLAIM|B|C', '1|looks wrong / not supported|no problem seen / supported', "2|can't confirm / no point made|no problem seen / supported", '3|no problem seen / supported|not checked / not checked']);
  assert.match(lastOf(calls[0]), /Number your claims 1, 2, 3 and so on, each on a line of its own, unless the topic already asks for numbered claims: then number them the way it asks\. Each claim makes one point\. Put the facts that support a point together in the same claim, and leave out a fact that makes no point, unless it counts against your answer: then say so in a claim of its own\./);
  for (const c of [calls[1], calls[2]]) {
    assert.match(lastOf(c), /Write one line for every numbered claim in that answer, in number order\. Do not skip a claim, and do not group claims in one line\. Give each claim two marks, in this form: <number>\. Facts: <mark>\. Point: <mark>\. Reason: <a few words>\.\nFacts: does what the claim states match the facts\? Use exactly one of: "looks wrong", "can't confirm", "no problem seen"\.\nPoint: do those facts support what the claim argues\? Use exactly one of: "supported", "not supported", "no point made"\./);
    assert.match(lastOf(c), /The marks must agree with your reason: if your reason raises an objection, one of the two marks has to show it\. Where you know what is right, say it\. Never say that anything is verified/);
    assert.doesNotMatch(lastOf(c), /For each claim ask two things|A few words are enough/);
    assert.doesNotMatch(lastOf(c), /8 lines|most serious/);
  }
  assert.match(await page.$$eval('#glog .gmsg .gbub', (e) => e[1].textContent), /looks wrong[\s\S]*formula\.$/); await shot('verify');
  assert.match((await lines()).join('\n'), /Mode: Verify\. A answers, and the others only check its claims, each without seeing another check: B \(no web search\), C \(no web search\)\./);
  // one more round corrects it; a new question is answered
  await page.click('#gbar-btn'); await settle();
  assert.equal((await page.$$('.gchecks')).length, 2, 'a table for each round'); assert.ok(calls.every((c) => !/claim by claim|not checked/.test(allOf(c))), 'no AI is sent the table');
  assert.equal(vkinds().slice(3), 'Acc'); assert.match(lastOf(calls[3]), /B \(checker, no web search\)[\s\S]*C \(checker, no web search\)[\s\S]*Post your answer again, in full and corrected/);
  assert.match(allOf(calls[4]), /answer 4/); assert.doesNotMatch(lastOf(calls[4]), CHECK, 'nor the checks of an earlier round'); assert.doesNotMatch(allOf(calls[5]), /boiling point of THF/); assert.doesNotMatch(allOf(calls[4]), /formula\n2\./);
  await page.fill('#input', 'And 2-MeTHF?'); await page.click('#send'); await settle();
  assert.equal(vkinds().slice(6), 'Acc'); assert.match(lastOf(calls[6]), /Answer the latest message marked "Added to the topic" in full/);
  assert.match(await page.evaluate(() => gMarkdown()), /- \*\*Answers:\*\* A\n- \*\*Check:\*\* B \(no web search\), C \(no web search\)[\s\S]*\| Claim \| B \| C \|\n\| --- \| --- \| --- \|\n\| 1 \| Facts: looks wrong; Point: not supported \| Facts: no problem seen; Point: supported \|/);
  ok('Verify: one answers whole in numbered claims, the others check every one, nobody searches, and a further round corrects the answer');

  // the checks stay off the screen until all are in; Stop shows what there is; Open then has them all
  await open({ mode: 'verify', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'openai')] });
  reply = vreply; await page.evaluate(() => { $('gstep').checked = true; }); await page.fill('#input', 'THF?'); await page.click('#send'); await settle();
  assert.deepEqual((await tags()).map((t) => t[0]), ['A']); assert.equal(await page.$('#gwaiting'), null);
  await go(); assert.deepEqual((await tags()).map((t) => t[0]), ['A']); assert.match(await text('#gwaiting'), /^In so far: 1 of 2 checks\. You see them together when the last one is in, or if you stop the run\.$/); await shot('verify-waiting');
  await go();
  assert.deepEqual((await tags()).map((t) => t[0]), ['A', 'B', 'C']); assert.equal(calls.length, 3); assert.equal(await page.$('#gwaiting'), null, 'paused after the last check: all are in, so all show');
  await go(); assert.equal(await page.evaluate(() => gc.status), 'finished'); assert.equal(calls.length, 3);
  await go(); await go(); assert.equal((await tags()).length, 4); await page.click('#gbar-end');
  assert.equal((await tags()).length, 5); assert.equal(await page.$('#gwaiting'), null); assert.equal(calls.length, 5);
  assert.deepEqual(await table(), ['CLAIM|B|C', '1|looks wrong / not supported|not checked / not checked', "2|can't confirm / no point made|not checked / not checked", '3|no problem seen / supported|not checked / not checked'], 'stopped after one check'); assert.match(await text('#gbar'), /6 of 12 marks missing, see “not checked”; 1 of 2 checks came back/);
  await page.evaluate(() => { $('gstep').checked = false; }); await page.selectOption('#gmode', 'open'); await page.fill('#input', 'So?'); await page.click('#send'); await settle();
  assert.match(lastOf(calls[6]), /C \(checker, no web search\)/, 'in Open B reads the check it was kept from');
  ok('Verify: the checks are blind, and show together once all are in or the run is stopped');

  // the tick: off by default, one AI at a time, Claude and ChatGPT only, never for the one who answers
  await open({ mode: 'verify', members: [AI('a', 'anthropic'), AI('b', 'openai'), AI('c', 'gemini')] });
  await page.click('#gsetup-btn'); await member(0); assert.equal(await page.isHidden('.f-searchwrap'), true);
  await member(2); assert.equal(await page.isDisabled('.f-search'), true); assert.match(await text('.gs-searchnote'), /^Only Gemini Helium can search here/);
  await member(1); assert.equal(await page.isChecked('.f-search'), false); assert.equal(await page.isDisabled('.f-role'), true); assert.match(await text('.gs-rolenote'), /^B is a checker for the whole run, so it takes no role\./);
  await page.check('.f-search'); await page.evaluate(() => { $('gsetup').scrollTop = $('g-modebox').offsetTop - 330; }); await shot('verify-setup');
  assert.match(await text('#gchips'), /CHECKS, WEB/);
  reply = (b, l, k) => (vjob(b) === 'w' ? { lines: [{ query: 'THF boiling point' }, { src: { url: 'https://example.org/thf', title: 'THF data' } }], t: '1. Facts: source found. Point: supported. Reason: boiling point\n2. Facts: no problem seen. Point: supported. Reason: price', usage: { in: 900, out: 10, search: 1, pages: 800 } } : { t: vjob(b) === 'A' ? '1. 66 °C\n2. Cheap' : 'All good to me.' });
  await page.fill('#input', 'THF?'); await page.click('#send'); await settle();
  assert.equal(vkinds(), 'Awc'); assert.deepEqual(calls.map((c) => c.search === true), [false, true, false]); assert.match(lastOf(calls[1]), /Search the web, or go by what you know, only where the topic does not limit you: if it says to use only its own facts, do the same and do not search\. You may search the web, at most 3 times this turn/);
  assert.deepEqual((await tags())[1], ['B', 'CHECK, WEB']); assert.match(await text('#gbar'), /No claim is marked “looks wrong”, “can't confirm” or “not supported”; 5 of 8 marks missing, see “not checked”[\s\S]*of which web search: 1 web search US\$/);
  assert.deepEqual(await table(), ['CLAIM|B|C', '1|source found / supported|not checked / not checked', '2|not checked / supported|not checked / not checked'], '"no problem seen" is not a mark of a checker that searches');
  assert.match(await text('#glog'), /Searched for: THF boiling point/);
  await page.selectOption('#g-answers', 'b'); assert.equal(await page.evaluate(() => 'vsearch' in gs.members[1]), false);
  await page.selectOption('#gmode', 'open'); await page.evaluate(() => { gs.members[1].vsearch = true; gs.members[1].role = 'fact'; });
  await page.fill('#input', 'Hm'); await page.click('#send'); await settle(); assert.ok(calls.slice(3).every((c) => !c.search), 'a tick in Verify does not carry over either');
  const vs = await page.evaluate(() => gSanitize({ mode: 'verify', members: [{ id: 'a', prov: 'anthropic', name: 'A', answers: true, vsearch: true }, { id: 'b', prov: 'gemini', name: 'B', answers: true, vsearch: true }, { id: 'c', prov: 'openai', name: 'C', vsearch: true }] }).members.map((m) => [m.answers === true, m.vsearch === true]));
  assert.deepEqual(vs, [[true, false], [false, false], [false, true]]);
  ok('Verify searches the web only through a tick of its own, on one checker at a time');

  // the marks: read only after their own labels on a line that has one claim's number, never guessed
  const m2 = (facts, point) => ({ facts, point });
  assert.deepEqual(await page.evaluate(() => [
    '1. Facts: looks wrong. Point: not supported. Reason: x. Point: supported.\n2) **Facts:** **can’t confirm** - **Point:** "no point made"\nClaim 3: Facts: "no problem seen"; Point: Supported\n| 4 | Facts: cannot confirm | Point: supported | z |\n(5) facts: No problem seen, point: supported.\n6 \u2014 Facts: no problem seen Point: supported Reason: z\n7.\n- Facts: looks wrong\n- Point: not supported\nReason: z',
    'claims 1 to 8: Facts: no problem seen. Point: supported.\n1-8. Facts: looks wrong.\n1, 2 and 3. Facts: looks wrong\n3 & 4. Facts: looks wrong\n10. Facts: looks wrong. Point: supported',
    '1. no problem seen: x\n2. Facts: probably fine. Point: partly supported.\n3. Facts: looks wrong / can\'t confirm. Point: supported (partly), then not.\n4. Facts: source found. Point: supported in part\n5. Point: supported. The boiling point: 66.\n6. Facts: supported. Point: looks wrong.',
    '1. Facts: looks wrong. Point: supported.\n1. Facts: no problem seen. Point: supported.',
  ].map((x) => gReadMarks(x).marks)), [
    { 1: m2('wrong', 'no'), 2: m2('unsure', 'none'), 3: m2('fine', 'yes'), 4: m2('unsure', 'yes'), 5: m2('fine', 'yes'), 6: m2('fine', 'yes'), 7: m2('wrong', 'no') },
    { 10: m2('wrong', 'yes') }, { 2: m2('', ''), 3: m2('', ''), 4: m2('', ''), 5: { point: 'yes' }, 6: m2('', '') }, { 1: m2('', 'yes') }]);
  // what stands after the last numbered line, a list of its own included, and nothing where there is no such line
  assert.deepEqual(await page.evaluate(() => [
    '1. Facts: looks wrong. Point: supported.\n2. no problem seen: old form\n\nOverall: fine.\n1. One more\n9. And another\n', '1. Facts: looks wrong.\nPoint: supported.\nReason: x', 'All good to me.\nReally.',
  ].map((x) => gReadMarks(x, false, [1, 2]).tail)), ['Overall: fine.\n1. One more\n9. And another', '', '']);
  assert.deepEqual(await page.evaluate(() => [
    'Intro 5 of 6\n1. a\n   1. b\n   2. c\n**2.** d\n### 3) e\n4.5 g of it\nClaim 4: f\n2027. g', '12.5 g\n10:30 hrs\nno numbers', '1 - a\n2 – b\n4. c',
  ].map(gClaims)), [[1, 2, 3, 4], [], [1, 2, 4]]);
  ok('Verify: a mark counts only after its label, for the one claim whose number stands before it');

  // one checker marks all ten, one leaves a claim out, one groups them, one uses a mark of its own
  await open({ mode: 'verify', members: [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'openai'), AI('d', 'qwen'), AI('e', 'deepseek')] });
  const nos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], two = (n, f = 'no problem seen', q = 'supported') => `${n}. Facts: ${f}. Point: ${q}. Reason: x`;
  reply = (b) => ({ t: { ma: nos.map((n) => `${n}. claim`).join('\n'), mb: nos.map((n) => (n === 2 ? two(2, 'looks wrong') : n === 9 ? two(9, "can't confirm", 'not supported') : two(n))).join('\n'),
    mc: nos.filter((n) => n !== 7).map((n) => (n === 9 ? two(9, undefined, 'not supported') : n === 3 ? two(3, undefined, 'no point made') : two(n))).join('\n') + '\n\nGeneral <b>remark</b>\nsecond line', md: 'claims 1 to 9: no problem seen\n' + two(10, 'looks wrong') + '\n' + two(11, 'looks wrong'), me: nos.map((n) => (n === 4 ? two(4, undefined, 'partly supported') : n === 9 ? two(9, 'looks wrong') : n === 5 ? '5. no problem seen: old form' : two(n))).join('\n') }[b.model] });
  await page.fill('#input', 'Q'); await page.click('#send'); await settle();
  const fine = 'no problem seen / supported', nil = 'not checked / not checked';
  assert.deepEqual(await table(), ['CLAIM|B|C|D|E', ...nos.map((n) => [n, { 2: 'looks wrong / supported', 9: "can't confirm / not supported" }[n] || fine, { 3: 'no problem seen / no point made', 7: nil, 9: 'no problem seen / not supported' }[n] || fine, n === 10 ? 'looks wrong / supported' : nil, { 4: 'no problem seen / not checked', 5: nil, 9: 'looks wrong / supported' }[n] || fine].join('|'))]);
  assert.match(await text('#gbar'), /Questioned, by most checkers first: claim 9 “looks wrong” \(E\), “can't confirm” \(B\), “not supported” \(B, C\); claim 2 “looks wrong” \(B\); claim 10 “looks wrong” \(D\); 23 of 80 marks missing, see “not checked” · Next/);
  assert.match(await text('.gchecks'), /D also marked 11, which the answer does not have\./);
  assert.deepEqual(await page.$$eval('.gafter .a', (e) => e.map((x) => [...x.childNodes].map((y) => y.textContent))), [['C', 'General <b>remark</b>\nsecond line']]);
  assert.match(await page.evaluate(() => gMarkdown()), /\*\*C, after its last numbered line:\*\*\n\nGeneral <b>remark<\/b>\nsecond line/);
  await page.evaluate(() => { $('glog').scrollTop = 1e6; }); await shot('verify-table');
  assert.ok(await page.$eval('.gchecks', (e) => e.scrollHeight - e.clientHeight < 2), 'the whole table shows, not a strip of it');
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { $('glog').scrollTop = 1e6; }); await shot('verify-table-phone');
  // the page settles a moment after the window is made narrow (run 08): wait for that, then measure
  await page.waitForFunction(() => innerWidth === 390 && document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5000 }).catch(() => {});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a wide table scrolls inside its own box');
  assert.ok(await page.$eval('.gchecks', (e) => e.scrollWidth - e.clientWidth < 2), 'four checkers fit side by side on a phone'); assert.ok(await page.$eval('#gbar-what', (e) => e.clientWidth > 320), 'the result has the whole width'); await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { window.__p = ''; printPdf = (n, h) => { window.__p = h; }; gPdf(); }); assert.match(await page.evaluate(() => window.__p), /<tr><th>7<\/th><td>Facts: no problem seen<br>Point: supported<\/td><td>Facts: not checked<br>Point: not checked<\/td>[\s\S]*C, after its last numbered line:<\/b>\nGeneral &lt;b&gt;remark/);
  reply = () => ({ t: 'No numbers here' }); await page.click('#gbar-btn'); await settle();
  assert.match(await text('#gbar'), /The answer has no numbered claims, so the marks are only in the checks/); assert.equal((await page.$$('.gchecks')).length, 1); assert.match((await lines()).at(-1), /no numbered claims, so there is no table/);
  ok('Verify: the table shows every claim and every checker, and what could not be read as not checked');

  // no answer: nothing is checked and nothing spent; a check that fails is named
  await open({ mode: 'verify', members: [AI('a', 'anthropic'), AI('b', 'gemini', { answers: true }), AI('c', 'deepseek')] });
  reply = (b) => (b.model === 'mb' ? { error: 'offline' } : { t: 'x' });
  await page.fill('#input', 'Q'); await page.click('#send'); await settle();
  assert.equal(who(), 'b'); assert.match(await text('#gbar'), /No answer came back, so nothing was checked/);
  reply = (b) => (b.model === 'ma' ? { error: 'offline' } : { t: b.model === 'mb' ? '1. x\n2. y' : '2. Facts: looks wrong. Point: supported. Reason: all of it' });
  await page.click('#gbar-btn'); await settle(); assert.equal(who(), 'bbac');
  assert.match(await text('#gbar'), /Questioned, by most checkers first: claim 2 “looks wrong” \(C\); 6 of 8 marks missing, see “not checked”; 1 of 2 checks came back/);
  await open({ mode: 'verify', members: [AI('a')] }); assert.match(await text('#gbar'), /Verify needs at least 2 AIs/);
  ok('Verify: a failed answer costs no checks, and a missing check is said so');

  await open({ mode: 'verify', members: [AI('a'), AI('b', 'gemini'), AI('c', 'openai')] }, { width: 390, height: 844 });
  reply = vreply; await page.fill('#input', 'Q'); await page.click('#send'); await settle();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await shot('verify-phone');
  ok('Verify fits a phone');

  // ---------- nobody in the room (v0.41.0): Pre-mortem, Jury, Relay and Verify, as in Debate team ----------
  const trio = (role) => [AI('a', 'anthropic'), AI('b', 'gemini'), AI('c', 'deepseek'), ...(role ? [AI('f', 'qwen', { role })] : [])];
  const nobody = (list, why) => { alone(list, why); assert.doesNotMatch(list.map((c) => c.system + '\n' + allOf(c)).join('\n'), /\b(person|people|user|owner|he|his|him|she|her)\b/i, why); };
  const said = { premortem: () => ({ t: 'cause' }), jury: (b) => ({ t: /juror\. /.test(lastOf(b)) ? `VERDICT: ${b.model === 'ma' ? 'No' : 'Yes'}\nCONFIDENCE: 70%` : 'reason' }), relay: (b) => ({ t: 'version from ' + b.model }), verify: (b) => ({ t: vjob(b) === 'A' ? 'answer' : 'looks wrong: this' }) };
  for (const [mode, first, more, thing] of [['premortem', 'Topic', 'Added to the topic', 'topic'], ['jury', 'Topic', 'Added to the topic', 'topic'], ['relay', 'Task', 'Added to the task', 'task'], ['verify', 'Topic', 'Added to the topic', 'topic']]) {
    // a fresh chat: message, a second round, a message added, with a file and a video
    await open({ mode, humanName: 'Zanzibar', members: trio(mode === 'relay' && 'fact') });
    assert.equal(await page.getAttribute('#input', 'placeholder'), `Add to the ${thing}…`); assert.equal(await text('#gheard'), 'The AIs are not told that you are here.');
    reply = said[mode];
    await page.setInputFiles('#pick-file', { name: 'facts.txt', mimeType: 'text/plain', buffer: Buffer.from('Tea has caffeine') });
    await page.waitForFunction(() => pending.length === 1);
    await page.fill('#input', 'Is tea good https://www.youtube.com/watch?v=abcdefghijk'); await page.click('#send'); await settle();
    const k = calls.length;
    await page.fill('#input', 'Only count cost'); await page.click('#send'); await settle();
    await page.click('#gbar-btn'); await settle();
    assert.ok(calls.length > k + 3); nobody(calls, mode);
    assert.match(lastOf(calls[0]), new RegExp(`\\n${first}: Is tea good`)); assert.match(lastOf(calls[0]), new RegExp(`The ${thing} shared the YouTube link`)); assert.match(lastOf(calls[0]), new RegExp(`\\[File facts\\.txt from the ${thing}\\]\\nTea has caffeine`));
    assert.match(lastOf(calls[k]), new RegExp(`\\n${more}: Only count cost`));
    if (mode !== 'verify') assert.match(lastOf(calls[0]), new RegExp(`in the group notice, in the message marked "${first}" \\(later ones are marked "${more}"\\) or in attached files\\.`));
    assert.deepEqual(await page.$$eval('#glog .gtopic .who', (e) => e.map((x) => x.textContent)), [first, more]);
    const rec = await page.evaluate(() => gMarkdown());
    assert.match(rec, new RegExp(`\\d\\d:\\d\\d ${first}:\\*\\* Is tea good`)); assert.match(rec, /\*\*You:\*\* not in the room/); assert.doesNotMatch(rec, /Zanzibar/);
    if (mode === 'relay') { await page.evaluate(() => { $('glog').scrollTop = 0; }); await shot('relay-task'); }
    // back in Open he is introduced as ever
    let j = calls.length; await page.selectOption('#gmode', 'open'); await page.fill('#input', 'thanks all'); await page.click('#send'); await settle();
    assert.match(lastOf(calls[j]), /There is also a real person in the group, "Zanzibar", who just spoke for the first time\./); assert.match(lastOf(calls[j]), /Zanzibar: thanks all/);
    // from Open: what he wrote there is the topic when he only presses Start, and stays so when he adds to it
    await open({ mode: 'open', humanName: 'Zanzibar', rounds: 1, members: trio(mode === 'relay' && 'fact') });
    reply = said.premortem; await page.fill('#input', 'Is tea good'); await page.click('#send'); await settle();
    await page.fill('#input', 'and cheap'); await page.click('#send'); await settle();
    await page.selectOption('#gmode', mode); reply = said[mode]; j = calls.length;
    await page.click('#gbar-btn'); await settle(); nobody(calls.slice(j), mode + ' after Open');
    assert.match(lastOf(calls[j]), new RegExp(`\\n${first}: Is tea good[\\s\\S]*\\n${more}: and cheap`));
    j = calls.length; await page.fill('#input', 'and hot'); await page.click('#send'); await settle(); nobody(calls.slice(j), mode + ', added to');
    assert.match(lastOf(calls[j]), new RegExp(`\\n${more}: and hot`));
    // with a message of its own, that is the topic and the old ones are only what came before
    await page.click('#newchat'); await page.selectOption('#gmode', 'open'); reply = said.premortem; await page.fill('#input', 'Is tea good'); await page.click('#send'); await settle();
    await page.selectOption('#gmode', mode); reply = said[mode]; j = calls.length;
    await page.fill('#input', 'Is milk good'); await page.click('#send'); await settle(); nobody(calls.slice(j), mode + ', its own topic');
    assert.match(allOf(calls[j]), new RegExp(`\\nEarlier in this chat: Is tea good[\\s\\S]*\\n${first}: Is milk good`));
  }
  ok('Pre-mortem, Jury, Relay and Verify: nobody is told a person is in the room; messages are Topic or Task cards, and Open is as before');

  // one such mode after another: each has its own topic; Interview still knows him
  await open({ mode: 'jury', humanName: 'Zanzibar', members: [...five()] });
  reply = said.jury; await page.fill('#input', 'Buy it?'); await page.click('#send'); await settle();
  await page.selectOption('#gmode', 'debate'); reply = judge('WINNER: FOR'); let at = calls.length;
  await page.fill('#input', 'Tea beats coffee'); await page.click('#send'); await settle(); nobody(calls.slice(at), 'Debate team after Jury');
  assert.match(allOf(calls[at]), /\nTopic: Tea beats coffee/);
  await page.selectOption('#gmode', 'relay'); reply = said.relay; at = calls.length; await page.click('#gbar-btn'); await settle();
  assert.match(lastOf(calls[at]), /\nTask: Buy it\?[\s\S]*\nAdded to the task: Tea beats coffee/); nobody(calls.slice(at), 'Relay after both');
  await page.selectOption('#gmode', 'interview'); reply = (b, l, i) => ({ t: chat(b, l, i) }); at = calls.length;
  await page.fill('#input', 'Help me pick a laptop'); await page.click('#send'); await settle();
  assert.match(lastOf(calls[at]), /There is also a real person in the group, "Zanzibar"/); assert.match(lastOf(calls[at]), /Zanzibar wants help with something/); assert.match(lastOf(calls[at]), /Zanzibar: Help me pick a laptop/);
  ok('Each mode without a person has its own topic, and Interview still knows who it is asking');

  // ---------- Persona and roles (v0.38.1) ----------
  const FIRST = /Your persona gives you a viewpoint and a tone, no more\. Where it clashes with your role in this turn, the role wins\./;
  const persOf = (b) => (allOf(b).match(/Your persona: (\w+)/) || [, ''])[1];
  const P = (id, prov, persona, more) => AI(id, prov, { persona, ...more });
  // no role: the persona alone, no line; a role: both; the Fact-checker: neither
  await open({ rounds: 1, members: [P('a', 'openai', 'Operator'), P('b', 'gemini', 'Auditor', { role: 'devil' }), P('c', 'qwen', 'Pirate', { role: 'fact' }), AI('d', 'deepseek', { role: 'steelman' })] });
  await go();
  assert.deepEqual(calls.map(persOf), ['Operator', 'Auditor', '', '']); assert.deepEqual(calls.map((c) => FIRST.test(lastOf(c))), [false, true, false, false]);
  assert.ok(calls.every((c) => !allOf(c).includes('Pirate')), "a Fact-checker's persona never goes out");
  assert.match(await page.evaluate(() => gMarkdown()), /persona: Auditor/); assert.doesNotMatch(await page.evaluate(() => gMarkdown()), /Pirate/);
  // it comes back with the role gone, and the AI is told each time
  await page.evaluate(() => { delete gs.members[2].role; gSave(); }); await page.click('#gbar-btn'); await settle();
  assert.match(lastOf(calls[6]), /\[System\] Your persona is now: Pirate/);
  await page.evaluate(() => { gs.members[2].role = 'fact'; gSave(); }); await page.click('#gbar-btn'); await settle();
  assert.match(lastOf(calls[10]), /\[System\] Your persona is now: \(none\)/);
  ok('Persona: the role wins in a clash, and a Fact-checker is sent none until it stops checking');

  // the critic seat turns: the line comes only with the seat, and a Fact-checker in it stays neutral
  await open({ mode: 'critic', critic: 'round', rounds: 3, members: [P('a', 'openai', 'Operator'), P('b', 'gemini', 'Auditor'), P('c', 'qwen', 'Pirate', { role: 'fact' })] });
  await go();
  const pseat = calls.map((c) => [c.model, /You are the critic for this turn/.test(lastOf(c)), FIRST.test(lastOf(c))]);
  assert.equal(pseat.filter((x) => x[1]).length, 3); assert.ok(pseat.every(([m, critic, line]) => line === (critic && m !== 'mc')), JSON.stringify(pseat));
  assert.ok(calls.every((c) => !allOf(c).includes('Pirate') && !/Your persona is now/.test(lastOf(c))));
  ok('Persona with a turning critic seat: the line moves with the seat');

  // the judge, also when it is seated automatically, and Verify's checkers
  await open({ mode: 'debate', rounds: 1, members: ['a', 'b', 'c', 'd', 'e'].map((id, i) => P(id, ['openai', 'gemini', 'openai', 'gemini', 'qwen'][i], 'Persona' + id)) });
  await page.evaluate(() => { gs.roundsBy = { debate: 1 }; }); await page.fill('#input', 'Flow beats batch'); await page.click('#send'); await settle();
  const pjudge = calls.at(-1); assert.match(lastOf(pjudge), /you are its judge/); assert.doesNotMatch(allOf(pjudge), /Your persona/);
  for (const c of calls.slice(0, 4)) { assert.match(allOf(c), new RegExp('Your persona: Persona' + c.model[1])); assert.match(lastOf(c), FIRST); }
  await open({ mode: 'verify', members: [P('a', 'anthropic', 'Operator'), P('b', 'openai', 'Pirate', { vsearch: true }), P('c', 'gemini', 'Auditor')] });
  await page.fill('#input', 'THF?'); await page.click('#send'); await settle();
  assert.deepEqual(calls.map(persOf), ['Operator', '', '']); assert.deepEqual(calls.map((c) => FIRST.test(lastOf(c))), [true, false, false]);
  await page.click('#gsetup-btn'); await member(1);
  assert.equal(await page.isDisabled('.f-persona'), true); assert.equal(await page.inputValue('.f-persona'), 'Pirate'); await page.locator('.gs-personanote').scrollIntoViewIfNeeded(); await shot('persona-setup');
  assert.equal(await text('.gs-personanote'), 'Not used while B is a checker, which should be neutral. What you typed comes back when that changes.');
  await page.selectOption('#g-answers', 'b'); assert.equal(await page.isDisabled('.f-persona'), false); assert.equal(await text('.gs-personanote'), '');
  await page.selectOption('#gmode', 'open'); await page.selectOption('.f-role', 'fact'); assert.equal(await page.isDisabled('.f-persona'), true); assert.match(await text('.gs-personanote'), /^Not used while B is the Fact-checker/);
  await page.selectOption('.f-role', ''); assert.equal(await page.isDisabled('.f-persona'), false); assert.equal(await page.inputValue('.f-persona'), 'Pirate');
  assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ac-group')).members[1].persona), 'Pirate');
  ok("Persona is greyed out and unsent for the judge, the Fact-checker and Verify's checkers, and comes back");

  // ---------- Gemini search (v0.39.0) ----------
  const gem = { rounds: 1, members: [AI('a', 'gemini', { role: 'fact', model: 'gemini-helium' }), AI('b', 'gemini', { model: 'gemini-4-hydrogen' }), AI('c')] };
  await open(gem); await page.click('#gsetup-btn'); await member(0);
  assert.equal(await page.isDisabled('.f-search'), false); assert.equal(await page.isChecked('.f-search'), false, 'off until it is ticked');
  await go(); assert.ok(calls.length === 3 && calls.every((c) => !('search' in c)), 'nothing searches without the tick');
  await open(gem); await page.click('#gsetup-btn'); await member(0); await page.check('.f-search'); await page.locator('.gs-searchnote').scrollIntoViewIfNeeded(); await shot('gemini-search-setup');
  reply = (b) => (b.search ? { lines: [{ query: 'thf bp' }, { query: 'node lts' }, { src: { url: 'https://example.org/thf', title: 'example.org' } }], t: 'source found.', usage: { in: 651, out: 1416, search: 2 } } : null);
  await go(); assert.deepEqual(calls.map((c) => c.search === true), [true, false, false]);
  assert.match(await page.evaluate(() => gSessionText()), /of which web search: 2 web searches US\$0\.0280/);
  await member(1); await page.selectOption('.f-role', 'fact'); assert.equal(await page.isDisabled('.f-search'), true, 'Helium only');
  // a tick left behind on a model that may not search sends nothing
  await open({ ...gem, members: [AI('a', 'gemini', { role: 'fact', model: 'gemini-4-hydrogen', search: true })] });
  await page.evaluate(() => { gs.members[0].search = true; }); await go(); assert.ok(calls.length === 1 && !('search' in calls[0]));
  ok('Gemini search: Helium only, off until ticked, with its fee in the session spend');

  await browser.close(); server.close();
  assert.deepEqual(errors, []);
  console.log(`\n${n} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });
