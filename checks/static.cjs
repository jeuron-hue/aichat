#!/usr/bin/env node
// aichat static checks. Run from anywhere: node checks/static.cjs
// - only the expected files are in the repo; every vendor script index.html loads exists
// - index.html: SOURCE OF RECORD header pointing to CHANGELOG.md; inline script parses;
//   no em dashes; APP_VERSION is x.y.z; the function URL is ac-chat in the travelboard project
// - nothing saved: index.html writes no chat text to storage (only ac-theme, ac-prov<n>,
//   ac-model<n>-<provider>, ac-group (group setup: names, models, rounds, limits) keys) and keeps
//   the auth session in sessionStorage
// - no API key, service_role or sb_secret_ string anywhere in the repo
// - ac-chat: reads keys only from AC_* secrets, admits only Gary's user id, verify_jwt noted
// - CHANGELOG.md (versioning rule, 30/10/26)
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const failures = [], passes = [];
const check = (ok, msg) => (ok ? passes : failures).push(msg);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) walk(rel, out); else out.push(rel);
  }
  return out;
}
const files = walk('');

// ---------- files ----------
const REQUIRED = ['index.html', 'demo.html', 'supabase/migrations/0001_ac_usage.sql', 'CHANGELOG.md', 'CLAUDE.md', 'README.md', 'supabase/functions/ac-chat/index.ts',
  'checks/static.cjs', 'checks/fn.test.mjs', 'checks/ui.test.cjs', 'checks/price-run.test.mjs', 'checks/group-golden.cjs', 'checks/group-golden.json', 'checks/modes.test.cjs', 'price-run/README.md', 'price-run/apply.mjs'];
const ALLOWED = [...REQUIRED, '.gitignore', '.nojekyll', 'price-run/known-models.json'];
for (const f of REQUIRED) check(files.includes(f), `required file ${f}`);
const extra = files.filter((f) => !ALLOWED.includes(f) && !f.startsWith('vendor/') && !/^supabase\/migrations\/\d{4}_[a-z0-9_]+\.sql$/.test(f));
check(!extra.length, `no unexpected files${extra.length ? ': ' + extra.join(', ') : ''}`);

// demo.html: fake replies only. It names no real address, and the calls it catches have one that cannot exist.
check(!/supabase\.co|localStorage|apikey/i.test(read('demo.html')) && read('demo.html').includes("AC_FN_URL = 'https://demo.invalid/fn'"), 'demo.html calls no real address');

// ---------- index.html ----------
const html = read('index.html');
check(/^<!doctype html>\s*<!--\s*\nSOURCE OF RECORD/.test(html), 'index.html opens with a SOURCE OF RECORD comment');
check(/<!--[\s\S]*?CHANGELOG\.md[\s\S]*?-->/.test(html.slice(0, 2000)), 'header points to CHANGELOG.md');
check(!html.includes('—'), 'no em dashes in index.html');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
check(scripts.length === 1, 'one inline script');
scripts.forEach((s, i) => { try { new vm.Script(s); check(true, `inline script ${i} parses`); } catch (e) { check(false, `inline script ${i} parses: ${e.message}`); } });
for (const m of html.matchAll(/<script src="([^"]+)"/g)) {
  check(!/^https?:/.test(m[1]), `script ${m[1]} served from this repo`);
  check(files.includes(m[1]), `script ${m[1]} exists`);
}
const ver = (html.match(/const APP_VERSION = '(\d+\.\d+\.\d+)';/) || [])[1];
check(!!ver, 'APP_VERSION is x.y.z');
check(html.includes("const PROJECT_REF = 'nnnnonspfljdkrxstslw'"), 'project is travelboard (Gary, 02/12/26)');
check(html.includes("'/functions/v1/ac-chat'"), 'calls ac-chat');
check(/storage: window\.sessionStorage/.test(html), 'auth session kept in sessionStorage');
check(!/indexedDB|document\.cookie|localStorage\.setItem|sessionStorage\.setItem\(\s*(?!'ac-' \+ k, v\))/.test(html), 'no IndexedDB, cookies, localStorage or other storage writes');
const storeKeys = [...html.matchAll(/store\.set\(([^,]+),/g)].map((m) => m[1].trim());
const okKey = (k) => /^'theme'$|^'prov' \+ n$|^`model\$\{n\}-\$\{\$\('prov' \+ n\)\.value\}`$|^thinkKey\(n\)$|^'group'$/.test(k);
check(storeKeys.length > 0 && storeKeys.every(okKey), `browser keeps only theme, AI picks (with their Thinking level) and the group setup (${storeKeys.join(' | ')})`);
// the group setup holds names, models, rounds and limits only: never the notice or any message
check(/function gSave\(\) \{ store\.set\('group', JSON\.stringify\(gs\)\); \}/.test(html) && !/gs\.(notice|announcement|messages)\b/.test(html), 'group setup stored without the group notice or messages');
check(/sessionStorage\.setItem\('ac-' \+ k, v\)/.test(html) && /localStorage\.removeItem\(k\)/.test(html), 'settings kept for the tab only (sessionStorage, ac- keys), old localStorage keys cleared (v0.9.0)');

// ---------- secrets ----------
const KEYISH = /sk-ant-[A-Za-z0-9_-]{10,}|sk-(proj-)?[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|sb_secret_|service_role/;
const leaks = files.filter((f) => !f.startsWith('vendor/') && f !== 'checks/static.cjs' && KEYISH.test(read(f)));
check(!leaks.length, `no API key, service_role or sb_secret_ in the repo${leaks.length ? ': ' + leaks.join(', ') : ''}`);

// ---------- ac-chat ----------
const fn = read('supabase/functions/ac-chat/index.ts');
const envs = [...fn.matchAll(/Deno\.env\.get\(([^)]+)\)/g)].map((m) => m[1]);
check(envs.length > 0 && envs.every((e) => /^SECRET\[/.test(e) || e === "'SUPABASE_URL'"), 'ac-chat reads only the AC_* secrets and SUPABASE_URL');
const rpcs = [...fn.matchAll(/\/rest\/v1\/([a-z0-9_/]+)/g)].map((m) => m[1]);
check(rpcs.length === 1 && rpcs[0] === 'rpc/ac_usage_add', 'ac-chat calls only rpc/ac_usage_add in the database');
check(!/p_text|content:\s*b\.messages|JSON\.stringify\(\{ p_provider[^}]*messages/.test(fn), 'usage row carries no chat text');
check(/forwards the caller's own JWT/.test(fn) && !/SUPABASE_SERVICE_ROLE|service_role/i.test(fn), 'usage written as the caller, no service key');
const secretNames = [...new Set([...fn.matchAll(/'(AC_[A-Z_]+)'/g)].map((m) => m[1]))];
check(secretNames.length === 7 && secretNames.every((s) => /^AC_[A-Z]+_API_KEY$/.test(s)), 'seven AC_*_API_KEY secrets (v0.12.0: AC_BEDROCK_API_KEY for Ergo; v0.14.0: AC_VERCEL_API_KEY for Ergo via Vercel, and Grok from v0.30.0)');
// ac-chat admits exactly the members that the newest migration inserts into ac.members
const migs = files.filter((f) => f.startsWith('supabase/migrations/')).sort();
const memberMig = migs.filter((f) => /insert into ac\.members/.test(read(f))).pop();
const memberUids = memberMig ? [...read(memberMig).split('insert into ac.members')[1].split(';')[0].matchAll(/'([0-9a-f-]{36})'/g)].map((m) => m[1]).sort() : [];
const allowSet = (fn.match(/const ALLOWED_USERS = new Set\(\[([^\]]*)\]\)/) || [, ''])[1];
const allowed = [...allowSet.matchAll(/'([0-9a-f-]{36})'/g)].map((m) => m[1]).sort();
check(memberUids.length > 0 && JSON.stringify(allowed) === JSON.stringify(memberUids) && !allowed.includes('40d3790a-88d0-44f5-8425-2cedbaa6a147'), 'ac-chat admits exactly the ac.members sign-ins, not the travelboard one');
check(/verify_jwt on/.test(fn), 'ac-chat header records verify_jwt on');
check(!/createClient|\.from\(|\.rpc\(/.test(fn), 'ac-chat uses no Supabase client');
const pageRpcs = [...html.matchAll(/sb\.rpc\('([a-z_]+)'/g)].map((m) => m[1]);
const PAGE_RPCS = ['ac_me', 'ac_usage_summary', 'ac_prices_get', 'ac_prices_set', 'ac_prices_reset'];
check(pageRpcs.length > 0 && pageRpcs.every((r) => PAGE_RPCS.includes(r)), 'page calls only ac_me, ac_usage_summary and the ac_prices_* functions in the database');
// migrations: guests in travelboard's project, so only ac objects (aichat CLAUDE.md rule 3)
for (const f of files.filter((f) => f.startsWith('supabase/migrations/'))) {
  const sql = read(f).replace(/--.*$/gm, '');
  const made = [...sql.matchAll(/create\s+(?:or\s+replace\s+)?(schema|table|function|index|view)\s+([a-z0-9_."]+)/gi)].map((m) => [m[1].toLowerCase(), m[2].toLowerCase()]);
  const okObj = ([k, n]) => (k === 'schema' && n === 'ac') || (k === 'table' && n.startsWith('ac.')) || (k === 'function' && n.startsWith('public.ac_')) || (k === 'index' && n.startsWith('usage_'));
  // A migration may instead only replace check constraints on ac tables (0004, v0.12.0).
  const alters = [...sql.matchAll(/alter\s+table\s+([a-z0-9_."]+)\s+(drop|add)\s+constraint\s+[a-z0-9_]+/gi)];
  const onlyChecks = !made.length && alters.length > 0 && alters.every((m) => m[1].toLowerCase().startsWith('ac.')) &&
    sql.replace(/alter\s+table\s+ac\.[a-z0-9_]+\s+(drop|add)\s+constraint\s+[a-z0-9_]+(\s+check\s*\((?:[^;])*\))?\s*;/gi, '').replace(/\b(begin|commit)\s*;/gi, '').trim() === '';
  check((made.length > 0 && made.every(okObj)) || onlyChecks, `${f} creates only ac objects${onlyChecks ? ' (it only replaces check constraints on ac tables)' : ''}`);
  const sqlNoChecks = sql.replace(/alter\s+table\s+ac\.[a-z0-9_]+\s+drop\s+constraint\s+[a-z0-9_]+_check\b/gi, '');
  check(!/\b(drop|alter\s+table\s+(?!ac\.)|grant\s+[^;]*\bto\s+anon)\b/i.test(sqlNoChecks) || !/drop|to anon/i.test(sqlNoChecks), `${f} drops nothing (bar a check constraint it replaces) and grants nothing to anon`);
  const tables = made.filter(([k]) => k === 'table').map(([, n]) => n);
  const closed = tables.every((t) => new RegExp('revoke all on ' + t.replace('.', '\\.') + ' from public, anon, authenticated').test(sql) && new RegExp('alter table ' + t.replace('.', '\\.') + ' enable row level security').test(sql));
  const fns = made.filter(([k]) => k === 'function').map(([, n]) => n);
  const gated = fns.every((n) => new RegExp('revoke all on function ' + n.replace('.', '\\.') + '\\([^)]*\\) from public, anon').test(sql) && new RegExp('grant execute on function ' + n.replace('.', '\\.') + '\\([^)]*\\) to authenticated').test(sql));
  // each definer function admits a fixed user (0001, 0002: Gary's uid) or a member (0003 on)
  const gates = (sql.match(/40d3790a-88d0-44f5-8425-2cedbaa6a147'::uuid then|from ac\.members where uid = (v_uid|auth\.uid\(\))/g) || []).length;
  check(/^\s*begin;/m.test(sql) && /^\s*commit;/m.test(sql) && closed && gated && gates >= fns.length && (sql.match(/security definer/gi) || []).length === fns.length, `${f}: one transaction, tables closed with RLS on, definer functions admit only Gary or the members`);
  check(!/\bdelete\s+from\s+ac\.(usage|members)\b|\btruncate\b/i.test(sql), `${f} deletes no usage rows or members`);
}
// ---------- colours (v0.9.1, Gary's colour pass): text and tile letters reach 4.5:1 ----------
const lum = (hex) => { const v = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const themeOf = (re) => { const m = html.match(re); const o = {}; if (m) for (const [, k, v] of m[1].matchAll(/--([\w-]+):(#[0-9A-Fa-f]{6})/g)) o[k] = v; return o; };
const LIGHT = themeOf(/:root\{([^}]*)\}/), DARK = themeOf(/:root\[data-theme="dark"\]\{([^}]*)\}/);
const lowText = [];
for (const [name, t] of [['light', LIGHT], ['dark', DARK]]) {
  for (const ink of ['ink', 'ink-2', 'ink-muted']) for (const surf of ['bg', 'row1', 'row2', 'panel', 'composer', 'control']) {
    if (!t[ink] || !t[surf]) { lowText.push(`${name} --${ink} or --${surf} missing`); continue; }
    if (ratio(t[ink], t[surf]) < 4.5) lowText.push(`${name} --${ink} on --${surf} ${ratio(t[ink], t[surf]).toFixed(2)}`);
  }
  if (ratio(t['on-accent'], t.accent) < 4.5) lowText.push(`${name} text on accent`);
  if (ratio(t['empty-ink'], t['empty-tile']) < 4.5) lowText.push(`${name} empty-state icon`);
}
check(!lowText.length, `every text colour reaches 4.5:1 on its surfaces in both themes${lowText.length ? ': ' + lowText.join('; ') : ''}`);
const pcSrc = (html.match(/const PROVIDER_COLOURS = \{([\s\S]*?)\n\};/) || [])[1] || '';
const pcs = [...pcSrc.matchAll(/(\w+): \{ dark: \['(#\w{6})', '(#\w{6})'\], light: \['(#\w{6})', '(#\w{6})'\] \}/g)];
const provKeys = [...((html.match(/\nconst PROVIDERS = \{([\s\S]*?)\n\};/) || [])[1] || '').matchAll(/^  (\w+): \{ name: '/gm)].map((m) => m[1]);
const lowTile = pcs.filter(([, , dt, dl, lt, ll]) => ratio(dt, dl) < 4.5 || ratio(lt, ll) < 4.5 || ratio(dt, DARK.row2) < 4.5).map((m) => m[1]);
check(pcs.length === 8 && provKeys.length > 0 && provKeys.every((k) => pcs.some((m) => m[1] === k)) && !lowTile.length, `one colour per provider in PROVIDER_COLOURS, letters 4.5:1 on their tiles, dark tiles 4.5:1 on row 2${lowTile.length ? ': ' + lowTile.join(', ') : ''}`);
check(!/--ai[123]\b|\.tile\.a[123]\b|class="tile[^"]*\ba[123]\b/.test(html), 'no per-slot AI colours left (AI 1 amber, AI 2 violet replaced by provider colours)');
// ---------- nothing paid for is dropped (v0.10.0, Gary 03/12/26) ----------
check(/send\(\{ img: \{ mime, data \} \}\)/.test(fn) && /send\(\{ think: t \}\)/.test(fn) && /send\(\{ other: k \}\)/.test(fn), 'ac-chat passes on images, reasoning and other output parts');
check(!/const NOT_CHAT = [^\n]*\bimage\|/.test(fn) && /responseModalities: \['TEXT', 'IMAGE'\]/.test(fn), "Gemini image models stay listed and are asked for images");
check(/else if \(m\.img\)/.test(html) && /typeof m\.think === 'string'/.test(html) && /else if \(m\.other\)/.test(html), 'AI chat handles images, reasoning and other parts');
check(/else if \(j\.img\) imgs\.push/.test(html) && /typeof j\.think === 'string'/.test(html) && /else if \(j\.other\)/.test(html), 'Group chat handles images, reasoning and other parts');
check(/which the page cannot show\. It was billed\./.test(html), 'parts the page cannot show are named as billed');
check(/'gemini-3\.1-flash-image': \[[\d.]+, [\d.]+, '\d{4}-\d{2}-\d{2}'\]/.test(html), 'Gemini image models are priced, with a date');
check(/id="save-md"/.test(html) && /id="save-pdf"/.test(html) && /id="m-pdf"/.test(html), 'Download chat offers Markdown and PDF, on desktop and phone');
check(!fn.includes('—') && !read('CLAUDE.md').includes('—') && !read('README.md').includes('—'), 'no em dashes in function or docs');

// ---------- web search only where Gary ticks it (v0.32.0, Gary 25/12/26) ----------
check((html.match(/\.search = true/g) || []).length === 1 && /if \(search\) body\.search = true;/.test(html) && (html.match(/, !closer && !!\(gJobDef\(gJob\(member\)\) \|\| \{\}\)\.web\)/g) || []).length === 1, 'the page asks for a web search in one place, for a job that may search');
// Two jobs may search: a Fact-checker with its tick (search) and, in Verify, a checker with its own (vsearch).
check((html.match(/\bweb: true\b/g) || []).length === 2 && /return role === 'fact' && gSearches\(member\) \? 'factweb' : role;/.test(html) && /gCheckWeb\(member\) \? 'checkweb' : 'check'/.test(html) &&
  /const gSearches = \(member\) => member\.search === true && gCanSearch\(member\);/.test(html) && /const gCheckWeb = \(m\) => m !== gAnswerer\(\) && m\.vsearch === true && gCanSearch\(m\);/.test(html), 'only a ticked Fact-checker or a ticked checker in Verify may search');
check(!/\.vsearch = true/.test(html) && (html.match(/m\[k\] = true/g) || []).length === 1 && /fSearch\.addEventListener\('change', \(\) => \{ const k = gMode\(\)\.tick\(m\); if \(fSearch\.checked && k\) m\[k\] = true; else delete m\[k\];/.test(html), 'the tick box alone sets either tick');
check(/const SEARCHES = new Set<Provider>\(\['anthropic', 'openai', 'gemini'\]\);/.test(fn) && /const GEMINI_SEARCH = \/\^gemini-helium\/;/.test(fn) && /const gCanSearch = \(m\) => G_SEARCH\.includes\(m\.prov\) \|\| \(m\.prov === 'gemini' && \/\^gemini-helium\/\.test\(m\.model\)\);/.test(html) && /const MAX_SEARCHES = 3;/.test(fn) && /const G_SEARCH = \['anthropic', 'openai'\];/.test(html), 'web search: Claude and ChatGPT, 3 searches a call, and Gemini Helium');

// ---------- CHANGELOG.md (versioning rule, 30/10/26) ----------
// Every heading is "## <version>, dd/mm/yy HHMM hrs" with an optional ", <label>"; the
// version is vX.Y.Z, a legacy vN, or Brief. Newest first: the top entry is the current
// APP_VERSION, x.y.z versions strictly fall, times never rise going down, and every entry
// has at least one "- " change line.
function changelogProblems(text, appVersion) {
  const probs = [];
  const heads = [];
  const lines = text.split('\n');
  lines.forEach((l, i) => { if (l.startsWith('## ')) heads.push(i); });
  if (!heads.length) return ['no entries'];
  const cmp = (a, b) => { for (let k = 0; k < 3; k++) if (a[k] !== b[k]) return a[k] - b[k]; return 0; };
  let prevVer = null, prevStamp = null;
  heads.forEach((h, n) => {
    const m = lines[h].match(/^## (v\d+\.\d+\.\d+|v\d+|Brief), (\d\d)\/(\d\d)\/(\d\d) (\d\d)(\d\d) hrs(, .+)?$/);
    if (!m) { probs.push(`heading not "## vX.Y.Z, dd/mm/yy HHMM hrs": ${lines[h]}`); return; }
    const [, label, dd, mo, yy, hh, mi] = m;
    if (+dd < 1 || +dd > 31 || +mo < 1 || +mo > 12 || +hh > 23 || +mi > 59) probs.push(`bad date or time: ${lines[h]}`);
    if (n === 0 && label !== 'v' + appVersion) probs.push(`newest entry ${label} is not the current version v${appVersion}`);
    const stamp = yy + mo + dd + hh + mi;
    if (prevStamp && stamp > prevStamp) probs.push(`${label} is later than the entry above it`);
    prevStamp = stamp;
    const xyz = label.match(/^v(\d+)\.(\d+)\.(\d+)$/);
    if (xyz) {
      const v = xyz.slice(1).map(Number);
      if (prevVer && cmp(v, prevVer) >= 0) probs.push(`${label} is not below the version above it`);
      prevVer = v;
    }
    const body = lines.slice(h + 1, heads[n + 1] ?? lines.length);
    if (!body.some((l) => l.startsWith('- '))) probs.push(`${label} has no "- " change line`);
  });
  return probs;
}
const cl = changelogProblems(read('CHANGELOG.md'), ver);
check(!cl.length, `CHANGELOG.md${cl.length ? ': ' + cl.join('; ') : ' entries in order, newest is the current version'}`);

console.log(passes.map((p) => 'pass  ' + p).join('\n'));
if (failures.length) { console.log(failures.map((f) => 'FAIL  ' + f).join('\n')); process.exit(1); }
console.log(`\n${passes.length} passed`);
