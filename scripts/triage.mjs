#!/usr/bin/env node
// Sorts a folder of course files by how much work they need. Reads files only; nothing leaves the computer.
// Usage: node triage.mjs folder [--out list.csv]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readTex } from './tex.mjs';

const args = process.argv.slice(2);
const i = args.indexOf('--out');
const out = i < 0 ? null : args.splice(i, 2)[1];
if (!args[0]) { console.error('Usage: node triage.mjs folder [--out list.csv]'); process.exit(2); }
const root = path.resolve(args[0]);
const sh = (cmd, a) => { const r = spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.error) { console.error(`${cmd} is missing; install poppler.`); process.exit(2); } return r.stdout || ''; };
const n = (s, re) => (s.match(re) || []).length;

const files = fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && /\.(tex|pdf|pptx?|docx?|html?)$/i.test(e.name))
  .map((e) => path.join(e.parentPath, e.name))
  .filter((f) => !/node_modules|[\\/]\.git[\\/]|-html[\\/]/.test(f));
// Files that a .tex file pulls in are parts of it, not documents of their own
const parts = new Set(), sources = new Map();
for (const f of files.filter((x) => /\.tex$/i.test(x))) {
  const { text, used } = readTex(f);
  sources.set(f, text);
  used.forEach((u) => parts.add(u));
  for (const [, g] of text.matchAll(/\\includegraphics(?:<[^>]*>)?(?:\[[^\]]*\])?\{([^}]+)\}/g))
    for (const e of ['', '.pdf']) parts.add(path.resolve(path.dirname(f), g + e));
}
const seen = new Map();
const rows = [];
for (const f of files) {
  const rel = path.relative(root, f), ext = path.extname(f).slice(1).toLowerCase();
  const row = { file: rel, changed: fs.statSync(f).mtime.toISOString().slice(0, 10), pages: '', found: '', route: '', effort: 2 };
  rows.push(row);
  const hash = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
  if (seen.has(hash)) { Object.assign(row, { found: `same as ${seen.get(hash)}`, route: 'delete or skip', effort: 0 }); continue; }
  seen.set(hash, rel);
  if (parts.has(f)) { Object.assign(row, { found: 'part of another file', route: 'none', effort: 0 }); continue; }
  if (ext === 'tex') {
    const s = sources.get(f);
    if (!/\\documentclass/.test(s)) { Object.assign(row, { found: 'part of another file', route: 'none', effort: 0 }); continue; }
    const figs = n(s, /\\includegraphics/g), noAlt = figs - n(s, /\\includegraphics\[[^\]]*alt\s*=/g), draw = n(s, /\\begin\{(tikzpicture|tikzcd|circuitikz)\}/g), tabs = n(s, /\\begin\{tabular/g);
    row.found = [/\{beamer\}/.test(s) && 'slides', `${noAlt + draw} figures to describe`, `${tabs} tables`].filter(Boolean).join(', ');
    row.route = 'build.mjs'; row.effort = noAlt + draw > 5 ? 2 : 1;
  } else if (ext === 'pdf') {
    if (fs.existsSync(f.replace(/\.pdf$/i, '.tex'))) { Object.assign(row, { found: 'has LaTeX source', route: 'use the .tex file', effort: 0 }); continue; }
    const info = sh('pdfinfo', [f]);
    row.pages = info.match(/^Pages:\s+(\d+)/m)?.[1] ?? '?';
    const tagged = /^Tagged:\s+yes/m.test(info);
    const scan = sh('pdftotext', ['-l', '5', f, '-']).replace(/\s/g, '').length < 100 * Math.min(5, +row.pages || 1);
    const maker = info.match(/^(?:Creator|Producer):.*\b(LaTeX|TeX|PowerPoint|Word)\b/m)?.[1];
    row.found = scan ? 'scan or handwriting, no usable text' : [tagged ? 'tagged' : 'untagged', maker && `made with ${maker}`].filter(Boolean).join(', ');
    row.route = scan ? 'transcribe from images' : tagged ? 'check only' : maker ? 'find the source file first' : 'transcribe, text helps';
    row.effort = scan ? 4 : tagged ? 1 : maker ? 2 : 3;
  } else if (/^(ppt|doc)/.test(ext)) row.route = 'Office accessibility checker';
  else Object.assign(row, { route: 'check.mjs', effort: 1 });
}
rows.sort((a, b) => a.effort - b.effort || b.changed.localeCompare(a.changed));
const word = ['skip', 'low', 'medium', 'high', 'highest'];
const cols = ['effort', 'file', 'pages', 'found', 'route', 'changed'];
const get = (r, c) => (c === 'effort' ? word[r.effort] : r[c]);
if (out) fs.writeFileSync(out, [cols, ...rows.map((r) => cols.map((c) => get(r, c)))].map((r) => r.map((x) => `"${String(x).replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\n') + '\n');
console.log(`| ${cols.join(' | ')} |\n|${cols.map(() => '---|').join('')}`);
for (const r of rows) console.log(`| ${cols.map((c) => get(r, c)).join(' | ')} |`);
console.log(`\n${rows.length} files. ${word.map((w, e) => `${w}: ${rows.filter((r) => r.effort === e).length}`).join(', ')}.\nStart with what students use this term, then work down from "low".`);
