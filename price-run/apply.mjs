// aichat price run: apply what the run found on the providers' pricing pages.
// Usage: node price-run/apply.mjs <found.json> [--root <repo dir>] [--dry]
// Reads found.json (format in price-run/README.md), then edits, in the repo:
//   index.html   PRICES (changed or missing prices of Gary's picks, each dated), PROVIDERS
//                (new models appended to the picks; defaults untouched), PRICES_CHECKED,
//                APP_VERSION (patch bump)
//   CHANGELOG.md the new version's entry, at the top, in Singapore time
//   price-run/known-models.json  every model id each provider has listed so far
// Prints a summary in Markdown, then a last line MERGE=yes or MERGE=no: <reasons>.
// Nothing is written with --dry, or when the run found nothing to record.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const rootAt = args.indexOf('--root');
const ROOT = rootAt >= 0 ? path.resolve(args[rootAt + 1]) : path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const foundPath = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--root');
if (!foundPath) { console.error('usage: node price-run/apply.mjs <found.json> [--root dir] [--dry]'); process.exit(2); }

const found = JSON.parse(fs.readFileSync(foundPath, 'utf8'));
const htmlPath = path.join(ROOT, 'index.html');
const clPath = path.join(ROOT, 'CHANGELOG.md');
const knownPath = path.join(ROOT, 'price-run', 'known-models.json');
let html = fs.readFileSync(htmlPath, 'utf8');
let cl = fs.readFileSync(clPath, 'utf8');
const known = fs.existsSync(knownPath) ? JSON.parse(fs.readFileSync(knownPath, 'utf8')) : {};

const fail = (m) => { console.error('apply.mjs: ' + m); process.exit(2); };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
if (!ISO.test(found.checked || '')) fail('found.checked must be YYYY-MM-DD');
const checked = found.checked;
const ddmmyy = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y.slice(2)}`; };
const num = (n) => String(Number(n));
const okPrice = (p) => p && Number.isFinite(Number(p.in)) && Number.isFinite(Number(p.out)) && Number(p.in) >= 0 && Number(p.out) >= 0;

// ---------- read PROVIDERS and PRICES from index.html ----------
const provBlock = html.match(/const PROVIDERS = \{\n([\s\S]*?)\n\};/);
if (!provBlock) fail('PROVIDERS not found in index.html');
const PROVS = {};
for (const line of provBlock[1].split('\n')) {
  const m = line.match(/^\s*(\w+): \{ name: '([^']+)'.*?models: \[([^\]]*)\]/);
  if (m) PROVS[m[1]] = { name: m[2], models: [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]) };
}
const pricesBlock = html.match(/const PRICES = \{\n([\s\S]*?)\n\};/);
if (!pricesBlock) fail('PRICES not found in index.html');
const PRICES = {};
for (const m of pricesBlock[1].matchAll(/'([^']+)': \[([\d.]+), ([\d.]+)(?:, '(\d{4}-\d{2}-\d{2})')?\]/g)) PRICES[m[1]] = [Number(m[2]), Number(m[3]), m[4] || null];
const provOf = (id) => Object.keys(PROVS).find((p) => PROVS[p].models.includes(id))
  || (/(^|-)unrestricted(-fast)?$/.test(id) ? 'unrestricted' : /^claude/.test(id) ? 'anthropic' : /^(gpt|o\d|chatgpt)/.test(id) ? 'openai' : /^gemini/.test(id) ? 'gemini' : /^deepseek/.test(id) ? 'deepseek' : /^qwen/.test(id) ? 'qwen' : /^([a-z]+\.)?amazon\.ergo/.test(id) ? 'amazon' : /^amazon\/ergo/.test(id) ? 'vercel' : /^(spacexai|xai)\/grok/.test(id) ? 'grok' : null);

const lines = []; // CHANGELOG change lines
const report = []; // summary lines
const review = []; // reasons not to merge by itself
const unread = found.unread || {};
for (const [p, why] of Object.entries(unread)) report.push(`- ${PROVS[p] ? PROVS[p].name : p}: page not read (${why}). Its prices stay as they were.`);

// ---------- new models ----------
// Not candidates: dated snapshots and aliases, and anything that is not a general chat model.
const dated = /-(\d{4}-?\d{2}-?\d{2}|\d{4})$|latest$/;
const NOT_CHAT = /embed|tts|image|imagen|veo|lyria|video|audio|speech|live|realtime|transcri|whisper|robotics|computer-use|search|cyber|research|moderation|omni|-vl|coder|codex|math|character|-mt|ocr|customtools|instruct|nano-banana/i;
// Gemini's image models (ids ending -image) answer in the chat from v0.10.0. They are not added to
// Gary's picks (they show under More models), but their prices are kept like the picks' prices.
// Nano Banana 3 (gemini-nano-banana-3) is one too; Gary picked it himself on 18/12/26 (v0.21.0).
const IMAGE_MODEL = /^gemini-([\w.-]*-image(-preview)?|nano-banana-[\w.-]+)$/;
const complete = found.complete || {};
const added = {}; // prov -> [ids]
const images = {}; // prov -> [new image model ids to price]
let baseline = false;
for (const [prov, list] of Object.entries(found.listed || {})) {
  if (!PROVS[prov] || unread[prov] || !Array.isArray(list)) continue;
  const ids = [...new Set(list.map(String))];
  const inPrices = Object.keys(PRICES).filter((k) => provOf(k) === prov);
  if (!Array.isArray(known[prov]) || !known[prov].length) {
    if (complete[prov] !== true) { report.push(`- ${PROVS[prov].name}: no list of known models yet, and this run did not read its model list in full, so none recorded.`); continue; }
    known[prov] = [...new Set([...ids, ...PROVS[prov].models, ...inPrices])].sort();
    baseline = true;
    report.push(`- ${PROVS[prov].name}: first run, recorded the ${ids.length} models its page lists today. Later runs add any model that appears after this.`);
    continue;
  }
  const fresh = ids.filter((id) => !known[prov].includes(id) && !PROVS[prov].models.includes(id) && !inPrices.includes(id)
    && !dated.test(id) && !NOT_CHAT.test(id) && provOf(id) === prov && !id.includes('/')
    // Ergo (v0.12.0): from Singapore only the global inference profiles answer.
    && (prov !== 'amazon' || id.startsWith('global.')));
  if (fresh.length > 2) review.push(`${fresh.length} new ${PROVS[prov].name} models in one run (${fresh.join(', ')}): check they are real releases`);
  for (const id of ids.filter((x) => IMAGE_MODEL.test(x) && !PRICES[x] && !dated.test(x) && provOf(x) === prov)) {
    if (okPrice((found.prices || {})[id])) (images[prov] = images[prov] || []).push(id);
    else report.push(`- New ${PROVS[prov].name} image model ${id} found with no price, so not priced.`);
  }
  for (const id of fresh) {
    const pr = (found.prices || {})[id];
    if (!okPrice(pr)) { report.push(`- New ${PROVS[prov].name} model ${id} found with no price, so not added.`); continue; }
    (added[prov] = added[prov] || []).push(id);
  }
  known[prov] = [...new Set([...known[prov], ...ids])].sort();
}

// ---------- prices of the picks (and of the models just added) ----------
const changes = [];
const picks = Object.values(PROVS).flatMap((p) => p.models);
// Cached input has its own prices for some picks (Ergo on Bedrock, v0.29.1).
const cacheIds = picks.flatMap((id) => [id + ':cache-read', id + ':cache-write']).filter((id) => PRICES[id]);
const want = [...picks, ...cacheIds, ...Object.values(added).flat(),
  ...Object.keys(PRICES).filter((id) => IMAGE_MODEL.test(id)), ...Object.values(images).flat()];
for (const id of want) {
  const prov = provOf(id);
  if (unread[prov]) continue;
  const pr = (found.prices || {})[id];
  if (!okPrice(pr)) { report.push(`- ${id}: no price found on the page, left as it was.`); continue; }
  const now = [Number(pr.in), Number(pr.out)];
  const old = PRICES[id];
  if (old && old[0] === now[0] && old[1] === now[1]) continue;
  if (old) {
    const big = [0, 1].some((k) => (old[k] === 0 ? now[k] !== 0 : Math.abs(now[k] - old[k]) / old[k] > 0.5));
    if (big) review.push(`${id} moves by more than half (from ${num(old[0])}/${num(old[1])} to ${num(now[0])}/${num(now[1])})`);
  }
  changes.push({ id, prov, old, now, source: pr.source || '' });
  PRICES[id] = [now[0], now[1], checked];
}

// ---------- the web search fee, US$ per 1,000 searches (v0.32.0) ----------
const feeBlock = html.match(/const SEARCH_FEE = \{([^}]*)\}/);
if (!feeBlock) fail('SEARCH_FEE not found in index.html');
const feeNow = Object.fromEntries([...feeBlock[1].matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
const fees = found.searchFees || {}, feeLines = [];
let feesRead = true;
for (const [prov, old] of Object.entries(feeNow)) {
  const fee = fees[prov] && Number(fees[prov].fee);
  if (!Number.isFinite(fee) || fee <= 0) { feesRead = false; report.push(`- Web search fee of ${PROVS[prov].name}: not read, so it stays at US$${num(old)} per 1,000 searches.`); continue; }
  if (fee === old) continue;
  if (Math.abs(fee - old) / old > 0.5) review.push(`the ${PROVS[prov].name} web search fee moves by more than half (from ${num(old)} to ${num(fee)} per 1,000)`);
  feeLines.push(`- ${PROVS[prov].name}'s web search fee changed from US$${num(old)} to US$${num(fee)} per 1,000 searches.`);
  feeNow[prov] = fee;
}
const oldFeesChecked = (html.match(/const SEARCH_CHECKED = '([^']+)'/) || [])[1];
if (!oldFeesChecked) fail('SEARCH_CHECKED not found in index.html');

const addedCount = Object.values(added).flat().length;
const allRead = Object.keys(PROVS).every((p) => !unread[p] && found.listed && found.listed[p]);
const oldChecked = (html.match(/const PRICES_CHECKED = '([^']+)'/) || [])[1];
if (!oldChecked) fail('PRICES_CHECKED not found in index.html');
const newChecked = allRead ? checked : oldChecked;

// ---------- write index.html ----------
for (const c of changes) {
  const entry = `'${c.id}': [${num(c.now[0])}, ${num(c.now[1])}, '${checked}']`;
  const re = new RegExp(`'${c.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}': \\[[^\\]]*\\]`);
  if (re.test(html.slice(html.indexOf('const PRICES = {')))) {
    const at = html.indexOf('const PRICES = {');
    html = html.slice(0, at) + html.slice(at).replace(re, entry);
  } else {
    html = html.replace(/(const PRICES = \{\n[\s\S]*?)(\n\};)/, `$1\n  ${entry},$2`);
  }
}
for (const [prov, ids] of Object.entries(added)) {
  const re = new RegExp(`^(\\s*${prov}: \\{[^\\n]*?models: \\[)([^\\]]*)(\\])`, 'm');
  html = html.replace(re, (_, a, b, c) => a + b + ids.map((id) => `, '${id}'`).join('') + c);
}
html = html.replace(/const PRICES_CHECKED = '[^']+'/, `const PRICES_CHECKED = '${newChecked}'`);

html = html.replace(/const SEARCH_FEE = \{[^}]*\}/, `const SEARCH_FEE = { ${Object.entries(feeNow).map(([k, v]) => `${k}: ${num(v)}`).join(', ')} }`);
if (feesRead) html = html.replace(/const SEARCH_CHECKED = '[^']+'/, `const SEARCH_CHECKED = '${checked}'`);

// ---------- change lines ----------
for (const [prov, ids] of Object.entries(added)) {
  for (const id of ids) { const p = PRICES[id]; lines.push(`- New model in the ${PROVS[prov].name} list: ${id} (US$${num(p[0])} in, US$${num(p[1])} out per million tokens). The default stays as it was.`); }
}
for (const c of changes) {
  if (Object.values(added).flat().includes(c.id)) continue;
  lines.push(c.old
    ? `- ${c.id}: price changed from US$${num(c.old[0])} in, ${num(c.old[1])} out to US$${num(c.now[0])} in, ${num(c.now[1])} out per million tokens.`
    : IMAGE_MODEL.test(c.id)
      ? `- New image model priced: ${c.id}, US$${num(c.now[0])} in, ${num(c.now[1])} out (image output rate) per million tokens. It shows under More models.`
      : `- ${c.id}: price added, US$${num(c.now[0])} in, ${num(c.now[1])} out per million tokens.`);
}
lines.push(...feeLines);
if (!changes.length && !addedCount && !feeLines.length) lines.push('- No price changes and no new models.');
lines.unshift(allRead
  ? `- Prices of the picked models checked against the five providers' pricing pages on ${ddmmyy(checked)} (fortnightly scheduled run).`
  : `- Scheduled price check of ${ddmmyy(checked)}: only part done, ${Object.keys(unread).map((p) => (PROVS[p] ? PROVS[p].name : p)).join(', ')} not read, so "checked" stays at ${ddmmyy(oldChecked)}.`);
if (baseline) lines.push('- Recorded the models each provider lists today (price-run/known-models.json), so later runs can spot new ones.');

const somethingNew = changes.length || feeLines.length || (feesRead && checked !== oldFeesChecked) || addedCount || newChecked !== oldChecked || baseline;

// ---------- version and CHANGELOG ----------
const vm = html.match(/const APP_VERSION = '(\d+)\.(\d+)\.(\d+)'/);
if (!vm) fail('APP_VERSION not found');
const ver = `${vm[1]}.${vm[2]}.${Number(vm[3]) + 1}`;
html = html.replace(/const APP_VERSION = '[^']+'/, `const APP_VERSION = '${ver}'`);
const sg = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
const g = (t) => sg.find((x) => x.type === t).value;
const heading = `## v${ver}, ${g('day')}/${g('month')}/${g('year')} ${g('hour')}${g('minute')} hrs`;
const entry = `${heading}\n${lines.join('\n')}\n\n`;
const first = cl.indexOf('\n## v');
cl = first < 0 ? cl + '\n' + entry : cl.slice(0, first + 1) + entry + cl.slice(first + 1);

// ---------- summary ----------
const out = [];
out.push(`# Price run ${ddmmyy(checked)}`, '');
out.push(somethingNew ? `Release v${ver}.` : 'Nothing to record, no release.', '');
out.push('## Changes', ...(changes.length || addedCount || feeLines.length ? lines.slice(1).filter((l) => !l.startsWith('- Recorded')) : ['- None.']), '');
if (changes.length) {
  out.push('## Sources', ...changes.map((c) => `- ${c.id}: ${c.source || '(no quote given)'}`), '');
}
if (report.length) out.push('## Notes', ...report, '');
if (review.length) out.push('## Needs Gary', ...review.map((r) => '- ' + r), '');
console.log(out.join('\n'));

if (somethingNew && !dry) {
  fs.writeFileSync(htmlPath, html);
  fs.writeFileSync(clPath, cl);
  fs.mkdirSync(path.dirname(knownPath), { recursive: true });
  fs.writeFileSync(knownPath, JSON.stringify(known, null, 2) + '\n');
}
console.log(!somethingNew ? 'MERGE=no: nothing to release' : review.length ? 'MERGE=no: ' + review.join('; ') : 'MERGE=yes');
