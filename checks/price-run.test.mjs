// Tests for price-run/apply.mjs on a copy of the repo files. Run: node checks/price-run.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const APPLY = path.join(ROOT, 'price-run', 'apply.mjs');
let n = 0;
const ok = (m) => { n++; console.log('ok ' + m); };

function sandbox(known) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-price-'));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'));
  fs.copyFileSync(path.join(ROOT, 'CHANGELOG.md'), path.join(dir, 'CHANGELOG.md'));
  fs.mkdirSync(path.join(dir, 'price-run'));
  if (known) fs.writeFileSync(path.join(dir, 'price-run', 'known-models.json'), JSON.stringify(known));
  return dir;
}
function run(dir, found, extra = []) {
  const f = path.join(dir, 'found.json');
  fs.writeFileSync(f, JSON.stringify(found));
  return execFileSync('node', [APPLY, f, '--root', dir, ...extra], { encoding: 'utf8' });
}
const html = (dir) => fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const ver = (h) => h.match(/const APP_VERSION = '([^']+)'/)[1];
const PROVS = ['anthropic', 'openai', 'gemini', 'deepseek', 'qwen', 'amazon', 'vercel', 'grok', 'unrestricted'];
const base = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const picks = Object.fromEntries(PROVS.map((p) => [p, [...base.match(new RegExp(`\\n\\s*${p}: \\{[^\\n]*?models: \\[([^\\]]*)\\]`))[1].matchAll(/'([^']+)'/g)].map((m) => m[1])]));
const curPrice = (h, id) => { const m = h.match(new RegExp(`'${id.replace(/\./g, '\\.')}': \\[([\\d.]+), ([\\d.]+)`)); return m ? { in: Number(m[1]), out: Number(m[2]) } : null; };
// every pick at its current price, gemini carbon and neon at a made-up one
const samePrices = () => Object.fromEntries(Object.values(picks).flat().map((id) => [id, curPrice(base, id) || { in: 1, out: 2, source: 'test' }]));

// 1. first run: baseline recorded, missing prices added, nothing else changes
{
  const dir = sandbox(null);
  const listed = { ...picks, openai: [...picks.openai, 'gpt-5.5', 'gpt-6.2-sol-2026-11-01'] };
  const out = run(dir, { checked: '2026-12-15', prices: samePrices(), listed, complete: Object.fromEntries(PROVS.map((p) => [p, true])) });
  const h = html(dir);
  assert.match(out, /MERGE=yes/);
  assert.match(h, /const PRICES_CHECKED = '2026-12-15'/);
  const unpriced = Object.values(picks).flat().find((id) => !curPrice(base, id));
  if (unpriced) assert.ok(h.includes(`'${unpriced}': [1, 2, '2026-12-15']`));
  const entry = (x) => x.match(/'claude-opus-5-5': \[[^\]]*\]/)[0];
  assert.equal(entry(h), entry(base)); // unchanged
  const [a, b, c] = ver(base).split('.').map(Number);
  assert.equal(ver(h), `${a}.${b}.${c + 1}`);
  const known = JSON.parse(fs.readFileSync(path.join(dir, 'price-run', 'known-models.json'), 'utf8'));
  assert.ok(known.openai.includes('gpt-5.5') && known.openai.includes('gpt-6.2-sol'));
  assert.equal(h.match(/openai: \{[^\n]*models: \[([^\]]*)\]/)[1], picks.openai.map((x) => `'${x}'`).join(', '));
  const cl = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
  assert.match(cl, new RegExp(`## v${a}\\.${b}\\.${c + 1}, \\d\\d/\\d\\d/\\d\\d \\d{4} hrs\\n- Prices of the picked models checked`));
  assert.match(cl, /Recorded the models each provider lists today/);
  ok('first run records the baseline, adds missing prices, keeps the picks, bumps the patch');
}
// 2. later run: a price change and a new model; dated snapshots ignored; defaults kept
{
  const known = Object.fromEntries(PROVS.map((p) => [p, [...picks[p]]]));
  const dir = sandbox(known);
  const s0 = curPrice(base, 'claude-sonnet-5-5'), s1 = { in: s0.in * 1.25, out: s0.out * 1.2, source: 'test' };
  const prices = { ...samePrices(), 'claude-sonnet-5-5': s1, 'claude-opus-6': { in: 5, out: 25, source: 'Opus 6 $5 / $25' } };
  prices['global.amazon.ergo-1.0:cache-write'] = { in: 1.5, out: 0, source: 'cache write $1.50' };
  const listed = { ...picks, anthropic: [...picks.anthropic, 'claude-opus-6', 'claude-opus-6-20270101'],
    qwen: [...picks.qwen, 'glm-6', 'mindlab/macaron-v2', 'qwen5-vl-plus', 'qwen5-embedding'] };
  const out = run(dir, { checked: '2027-01-01', prices, listed });
  const h = html(dir);
  assert.match(out, /MERGE=yes/);
  assert.ok(h.includes(`'claude-sonnet-5-5': [${s1.in}, ${s1.out}, '2027-01-01']`));
  assert.match(h, /'claude-opus-6': \[5, 25, '2027-01-01'\]/);
  assert.match(h, /anthropic: \{[^\n]*models: \['claude-opus-5-5', [^\]]*'claude-opus-6'\]/);
  assert.doesNotMatch(h, /'claude-opus-6-20270101'|glm-6|macaron|qwen5-vl-plus|qwen5-embedding/);
  assert.match(h, /anthropic: \{[^\n]*group: 'claude-haiku-5-5'/);
  assert.ok(h.includes("'global.amazon.ergo-1.0:cache-write': [1.5, 0, '2027-01-01']"), 'cached input prices kept up to date');
  assert.doesNotMatch(h, /models: \[[^\]]*:cache-/);
  assert.match(out, /New model in the Claude list: claude-opus-6/);
  assert.ok(out.includes(`claude-sonnet-5-5: price changed from US$${s0.in} in, ${s0.out} out to US$${s1.in} in, ${s1.out} out`));
  ok('a changed price is dated, a new model joins the picks with its price, the default stays; snapshots, other makers and non-chat models are skipped');
}
// 3. guards: a big jump or an unread page stops the merge or the checked date
{
  const known = Object.fromEntries(PROVS.map((p) => [p, [...picks[p]]]));
  const dir = sandbox(known);
  const g0 = curPrice(base, 'gpt-6.2-sol');
  const prices = { ...samePrices(), 'gpt-6.2-sol': { in: g0.in * 10, out: g0.out * 10 } };
  const { qwen, ...listed } = picks;
  const out = run(dir, { checked: '2027-01-15', prices, listed, unread: { qwen: 'page blocked' } });
  const h = html(dir);
  assert.match(out, /MERGE=no: gpt-6\.2-sol moves by more than half/);
  assert.equal(h.match(/const PRICES_CHECKED = '[^']+'/)[0], base.match(/const PRICES_CHECKED = '[^']+'/)[0]);
  assert.match(out, /Qwen: page not read/);
  ok('a price that moves by more than half needs Gary; an unread page keeps the old checked date');
}
// 4. no baseline from a list that was not read in full
{
  const dir = sandbox(null);
  const out = run(dir, { checked: '2026-12-15', prices: samePrices(), listed: picks, complete: { anthropic: true } });
  const known = JSON.parse(fs.readFileSync(path.join(dir, 'price-run', 'known-models.json'), 'utf8'));
  assert.deepEqual(Object.keys(known), ['anthropic']);
  assert.match(out, /Gemini: no list of known models yet, and this run did not read its model list in full/);
  ok('a known-models list is only started from a model list read in full');
}
// 5. --dry writes nothing
{
  const dir = sandbox(null);
  run(dir, { checked: '2026-12-15', prices: samePrices(), listed: picks }, ['--dry']);
  assert.equal(html(dir), base);
  assert.ok(!fs.existsSync(path.join(dir, 'price-run', 'known-models.json')));
  ok('--dry writes nothing');
}
// 6. Gemini image models (v0.10.0): priced and kept up to date, never added to the picks
{
  const known = Object.fromEntries(PROVS.map((p) => [p, [...picks[p]]]));
  const dir = sandbox(known);
  const prices = { ...samePrices(), 'gemini-3.1-flash-image': { in: 0.5, out: 50, source: 'test' }, 'gemini-4-argon-image': { in: 4, out: 120, source: 'test' } };
  const listed = { ...picks, gemini: [...picks.gemini, 'gemini-3.1-flash-image', 'gemini-4-argon-image', 'gemini-4-neon-image', 'imagen-5.0-generate'] };
  const out = run(dir, { checked: '2027-02-01', prices, listed });
  const h = html(dir);
  assert.match(h, /'gemini-3\.1-flash-image': \[0\.5, 50, '2027-02-01'\]/);
  assert.match(h, /'gemini-4-argon-image': \[4, 120, '2027-02-01'\]/);
  assert.match(h, /'gemini-3-pro-image': \[2, 120, '2026-12-03'\]/);
  assert.doesNotMatch(h.match(/\n\s*gemini: \{[^\n]*/)[0], /-image|imagen/);
  assert.doesNotMatch(h, /'imagen-5/);
  assert.match(out, /gemini-3\.1-flash-image: price changed from US\$0\.5 in, 60 out to US\$0\.5 in, 50 out/);
  assert.match(out, /New image model priced: gemini-4-argon-image, US\$4 in, 120 out \(image output rate\)[^\n]*More models/);
  assert.match(out, /New Gemini image model gemini-4-neon-image found with no price, so not priced/);
  ok('Gemini image models are priced and kept up to date but never join the picks; Imagen stays out');
}
// 7. the web search fee (v0.32.0): dated when read, changed when it moved, left alone when not read
{
  const known = Object.fromEntries(PROVS.map((p) => [p, [...picks[p]]]));
  const dir = sandbox(known), at = (h) => h.match(/const SEARCH_FEE = [^\n]+\nconst SEARCH_CHECKED = [^\n]+/)[0];
  const base7 = { checked: '2027-02-15', prices: samePrices(), listed: picks };
  run(dir, base7); assert.equal(at(html(dir)), at(base));
  let out = run(dir, { ...base7, searchFees: { anthropic: { fee: 10 }, openai: { fee: 12, source: 'test' }, gemini: { fee: 14 } } });
  assert.equal(at(html(dir)), "const SEARCH_FEE = { anthropic: 10, openai: 12, gemini: 14 };\nconst SEARCH_CHECKED = '2027-02-15';");
  assert.match(out, /ChatGPT's web search fee changed from US\$10 to US\$12 per 1,000 searches[\s\S]*MERGE=yes/);
  out = run(dir, { ...base7, searchFees: { anthropic: { fee: 30 }, openai: { fee: 12 } } });
  assert.match(out, /MERGE=no: the Claude web search fee moves by more than half/);
  ok('the web search fee is kept up to date and dated; a big jump needs Gary');
}
console.log(`\n${n} checks passed`);
