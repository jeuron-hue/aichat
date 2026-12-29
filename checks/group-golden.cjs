// Group chat's Open and Critic modes, held to a recording (v0.31.1, Gary 25/12/26: they must behave
// exactly as before while new modes are added). Each scenario runs the page against fake replies and
// writes down every call it made (who, in what order, the full prompt), every message, what the bar,
// the chips and the log said at each step, the saved setup, and both downloads. The result must match
// checks/group-golden.json, recorded from v0.31.0 before the mode engine went in.
// node checks/group-golden.cjs            compare
// PAGE=/path/index.html node checks/group-golden.cjs --record   write the recording from that page
// The Copy button on Gary's own messages (v0.54.0) is taken out before comparing, so the recording stands.
// Record again only when Gary asks for a change to Open or Critic, and say so in CHANGELOG.md.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PAGE = process.env.PAGE || path.join(ROOT, 'index.html');
const FILE = path.join(__dirname, 'group-golden.json');
const RECORD = process.argv.includes('--record');
const line = (o) => JSON.stringify(o) + '\n';
let calls = [], k = 0;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
function mock(body, res) {
  if (body.action === 'models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"models":[]}'); }
  calls.push(body); k++;
  const last = body.messages.at(-1).content, text = typeof last === 'string' ? last : last[0].text;
  if (body.model === 'credit') { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'no_credit', status: 429, message: 'answered 429: You exceeded your current quota.' })); }
  if (body.model === 'down') { res.writeHead(502, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: 'provider_down', status: 503, message: 'answered 503: Overloaded' })); }
  res.writeHead(200, { 'content-type': 'application/x-ndjson' });
  const end = (o) => res.end(o + line({ done: true, usage: { in: 100 + k, out: 20 } }));
  if (body.model === 'paint') return end(line({ think: 'A flask.' }) + line({ img: { mime: 'image/png', data: PNG } }) + line({ other: 'executable code' }));
  if (body.model === 'hid') return end(line({ other: 'hidden reasoning' }) + line({ t: `hid reply ${k}` }));
  if (/^Final rewrite\./m.test(text)) return end(line({ t: `<<<\nRewrite ${k}.\n\nSecond para.\n>>>` }));
  if (body.model === 'passer' || (body.model === 'half' && k % 2)) return end(line({ t: '[pass]' }));
  if (body.model === 'long') return end(line({ t: `long reply ${k} ` + 'word '.repeat(380) }));
  end(line({ think: 'Hm.' }) + line({ t: `"${body.model} reply ${k}\n\nwith a second line"` }));
}
const server = http.createServer((req, res) => {
  if (req.url === '/fn') {
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); return res.end(); }
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => mock(JSON.parse(b), res)); return;
  }
  const u = req.url.split('?')[0], f = u === '/' ? PAGE : path.join(ROOT, decodeURIComponent(u));
  if (u !== '/' && (!f.startsWith(ROOT) || !fs.existsSync(f))) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const AI = (id, model, prov = 'openai', more = {}) => ({ id, name: id.toUpperCase(), prov, model, persona: '', ...more });
const abc = () => [AI('a', 'ma', 'anthropic'), AI('b', 'mb', 'gemini'), AI('c', 'mc')];
const five = () => [...abc(), AI('d', 'md', 'deepseek'), AI('e', 'me', 'qwen')];
// Steps: a word is an action below, a function runs in the page. A snapshot follows each step.
const SCENES = {
  'open: a run, then more rounds': [{ rounds: 3, members: abc() }, 'go', 'go'],
  'open: one member': [{ rounds: 2, members: [AI('a', 'ma')] }, 'go'],
  'open: a first message starts the run, a later one adds a round': [{ rounds: 2, members: abc() }, 'say:Which solvent?\n\nTHF or MeTHF?', 'say:And toluene?'],
  'open: setup changes mid-run': [{ rounds: 3, members: abc() }, 'step', 'go', 'go',
    () => { gs.groupName = 'New name'; gs.maxChars = 90; gs.members[0].name = 'Ada'; gs.members[1].persona = 'A chemist'; $('gnote-text').value = 'Talk about THF.\nBriefly.'; gSave(); gRender(); }, 'go', 'say:hello', 'go', 'unstep', 'go'],
  'open: passes, and the all-PASS stop': [{ rounds: 4, members: [AI('a', 'half'), AI('b', 'passer', 'gemini')] }, 'go', () => { gs.members[0].model = 'passer'; gSave(); }, 'go', 'say:still there?', 'go'],
  'open: failures, sitting out, all out': [{ rounds: 3, members: [AI('a', 'credit'), AI('b', 'down', 'gemini'), AI('c', 'mc', 'qwen')] }, 'go', () => { for (const m of gs.members) m.model = 'credit'; gSave(); }, 'go', () => { for (const m of gs.members) m.model = 'mz'; gSave(); }, 'go'],
  'open: members added and removed inside a round': [{ rounds: 3, members: abc() }, 'step', 'go', () => { gs.members.splice(1, 1); gs.members.push({ id: 'z', name: 'Zed', prov: 'grok', model: 'mz', persona: '' }); gSave(); gRender(); }, 'go', 'go', 'unstep', 'go'],
  'open: long replies are cut and the oldest trimmed': [{ rounds: 6, maxChars: 2000, members: [AI('a', 'long'), AI('b', 'long', 'gemini'), AI('c', 'long'), ...['d', 'e', 'f', 'g', 'h'].map((x) => AI(x, 'long', 'qwen'))], callCap: 60 }, 'say:PASTE ' + 'lorem ipsum '.repeat(1200)],
  'open: images, hidden reasoning, attachments, a video': [{ rounds: 2, members: [AI('a', 'paint', 'gemini'), AI('b', 'hid', 'amazon'), AI('c', 'mc', 'gemini')] },
    () => { pending = [{ kind: 'text', name: 'notes.txt', text: 'mp 45 C', size: 7 }]; renderTray(); }, 'say:Watch https://youtu.be/dQw4w9WgXcQ please', 'say:thanks'],
  'open: the call cap': [{ rounds: 3, callCap: 8, members: abc() }, 'go', 'say:hi', () => { gs.callCap = 9; gSave(); $('input').value = ''; gRender(); }, 'go', () => { gs.rounds = 2; gs.callCap = 6; gSave(); }, 'step', 'go', 'unstep', () => { gc.burstCap = 1; }, 'go'],
  'open: pause after every round, Stop, top up': [{ rounds: 3, members: abc() }, 'roundstep', 'go', 'go', 'stop', 'unroundstep', 'go', 'go'],
  'open: final rewrite': [{ rounds: 2, rewrite: 'b', members: abc() }, 'say:The old text.\n\nIts second line.', 'final', 'go', 'say:one more'],
  'open: final rewrite stopped, capped, sitting out': [{ rounds: 2, rewrite: 'b', members: [AI('a', 'ma'), AI('b', 'credit', 'gemini')] }, 'roundstep', 'go', 'stop', 'final', 'unroundstep', () => { gs.members[1].model = 'mb'; gSave(); }, 'go', 'final'],
  'open: final rewrite after an all-PASS stop': [{ rounds: 3, rewrite: 'a', members: [AI('a', 'passer'), AI('b', 'passer', 'gemini')] }, 'say:Text to fix.'],
  'critic: rotate each round, five AIs': [{ mode: 'critic', critic: 'round', rounds: 6, members: five() }, 'go', 'say:what about cost?'],
  'critic: a named seat, switched off and on': [{ mode: 'critic', critic: 'b', rounds: 3, members: abc() }, 'step', 'go', 'go', 'go', () => { gs.mode = 'open'; gModeChanged(); }, 'go', 'go', () => { gs.mode = 'critic'; gs.critic = 'round'; gModeChanged(); }, 'go', 'go', 'unstep', 'go'],
  'critic: rotate each topic': [{ mode: 'critic', critic: 'rotate', rounds: 1, members: abc() }, 'go', () => { $('gnote-text').value = 'Topic two'; gRender(); }, 'go', 'new', 'go', 'new', 'say:third topic'],
  'critic: nothing new since the last critic': [{ mode: 'critic', critic: 'round', rounds: 4, members: [AI('a', 'ma'), AI('b', 'passer', 'gemini'), AI('c', 'passer', 'qwen')], criticText: 'Attack the weakest claim.' }, 'go'],
  'critic: final rewrite, failures, round pauses': [{ mode: 'critic', critic: 'round', rounds: 3, rewrite: 'c', members: [AI('a', 'ma'), AI('b', 'credit', 'gemini'), AI('c', 'mc', 'qwen')] }, 'roundstep', 'say:My text.', 'go', 'go', 'go'],
  'critic: from open mid-chat': [{ rounds: 2, members: abc() }, 'go', () => { gs.mode = 'critic'; gModeChanged(); }, 'go', () => { gs.mode = 'open'; gModeChanged(); }, 'say:back to open'],
  'the setup as saved and cleaned': [{ mode: 'jeopardy', critic: 'gone', rounds: 0, maxChars: 99999, callCap: 9999, rewrite: '!!', members: [...five(), ...five(), AI('x', '')] }],
};

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const out = {};
  for (const [name, [setup, ...steps]] of Object.entries(SCENES)) {
    calls = []; k = 0;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await ctx.route('**/rest/v1/rpc/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await ctx.addInitScript(([fn, s]) => {
      window.AC_FN_URL = fn; window.AC_TEST_TOKEN = 'test';
      if (!sessionStorage.getItem('ac-group')) sessionStorage.setItem('ac-group', JSON.stringify(s));
      let q = 7; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647; // added members get the same ids each run
    }, [base + '/fn', { groupName: 'Discussion', maxChars: 200, humanName: 'Host', ...setup }]);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept()); // New chat asks first
    await page.goto(base + '/');
    await page.waitForSelector('#app:not([hidden])');
    await page.click('#tab-group');
    const settle = () => page.waitForFunction(() => !gLooping && !gc.typing && (gc.status !== 'running' || gc.held));
    const snap = () => page.evaluate(() => {
      const t = (id) => $(id).textContent.replace(/\s+/g, ' ').trim();
      return [t('gbar'), t('gchips'), t('gread'), t('gcount'), ['gbar-btn', 'gbar-end', 'gbar-final'].filter((x) => !$(x).hidden).join(' ')].join(' | ');
    });
    const DO = {
      go: () => page.click('#gbar-btn'), stop: () => page.click('#gbar-end'), final: () => page.click('#gbar-final'), new: () => page.click('#newchat'),
      step: () => page.check('#gstep'), unstep: () => page.uncheck('#gstep'), roundstep: () => page.check('#gstepr'), unroundstep: () => page.uncheck('#gstepr'),
    };
    const bars = [await snap()];
    for (const s of steps) {
      if (typeof s === 'function') await page.evaluate(s);
      else if (s.startsWith('say:')) { await page.fill('#input', s.slice(4)); await page.click('#send'); }
      else await DO[s]();
      await settle(); bars.push(await snap());
    }
    const end = await page.evaluate(() => {
      printPdf = (n, h) => { window._pdf = h; };
      const has = gHas(); if (has) gPdf();
      gOpenSetup(false);
      const clean = (h) => h.replace(/\d{2}-\d{2}-\d{2}-\d{4,6}/g, 'STAMP').replace(/blob:[^"')\s]+/g, 'BLOB').replace(/\d{2}\/\d{2}\/\d{2}/g, 'DATE').replace(/\d{2}-\d{2}-\d{2}/g, 'DATE').replace(/\b\d{2}:?\d{2} hrs/g, 'TIME').replace(/\b\d{2}:\d{2}\b/g, 'TIME');
      return {
        messages: gc.messages.map((m) => [m.round, m.kind, m.name || '', m.text || '', m.cut || 0].join(' | ')),
        log: clean($('glog').innerHTML).replaceAll('<button type="button" class="quiet gcopy" title="Copy your message">Copy</button>', ''), md: has ? clean(gMarkdown()) : '', pdf: clean(window._pdf || ''),
        saved: sessionStorage.getItem('ac-group'), prompts: [...gRt].map(([id, r]) => [id, r.history.length, r.lastSeen]),
      };
    });
    const sha = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
    const brief = (t) => (t.length > 1500 ? `${t.slice(0, 700)} ... ${t.slice(-700)} [${t.length} characters, ${sha(t)}]` : t);
    out[name] = {
      calls: calls.map((b) => { const l = b.messages.at(-1).content; const { messages, system, ...rest } = b; return { ...rest, turns: messages.length, all: sha([system, messages]), last: typeof l === 'string' ? brief(l) : [brief(l[0].text), ...l.slice(1).map((p) => p.type)] }; }),
      bars, messages: end.messages.map(brief), log: sha(end.log), md: brief(end.md), mdAll: sha(end.md), pdf: sha(end.pdf), saved: end.saved, prompts: end.prompts, errors,
    };
    await ctx.close();
  }
  await browser.close(); server.close();
  if (RECORD) { fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n'); console.log(`recorded ${Object.keys(out).length} scenarios, ${Object.values(out).reduce((n, s) => n + s.calls.length, 0)} calls`); return; }
  const want = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let bad = 0, n = 0;
  const diff = (a, b, at) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object') { for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[key], b[key], `${at}.${key}`); return; }
    if (bad++ < 12) console.log(`     ${at}\n       was ${JSON.stringify(a)}\n       now ${JSON.stringify(b)}`);
  };
  for (const name of new Set([...Object.keys(want), ...Object.keys(out)])) {
    const before = bad; diff(want[name], out[name], ''); n++;
    console.log(bad === before ? 'ok  ' : 'FAIL', name);
  }
  if (bad) { console.log(`\n${bad} differences from the recording`); process.exit(1); }
  console.log(`\n${n} scenarios match the recording, ${Object.values(out).reduce((c, s) => c + s.calls.length, 0)} calls`);
})().catch((e) => { console.error(e); process.exit(1); });
