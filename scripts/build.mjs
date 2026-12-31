#!/usr/bin/env node
// Builds a readable HTML page from LaTeX and reports everything the conversion would lose.
// The hand-made parts (figure descriptions, table headers) live in <name>.fixes.json, so
// next term's edit to the .tex file needs one command, not a new round of manual work.
// Usage: node build.mjs notes.tex [--out dir] [--lang en]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { readTex } from './tex.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const outArg = opt('--out');
const lang = opt('--lang') || 'en';
const input = args[0];
if (!input) { console.error('Usage: node build.mjs notes.tex [--out dir] [--lang en]'); process.exit(2); }

const src = path.resolve(input);
const srcDir = path.dirname(src);
const name = path.basename(src, '.tex');
const outDir = path.resolve(outArg || path.join(srcDir, `${name}-html`));
const fixesFile = path.join(srcDir, `${name}.fixes.json`);
const pandoc = process.env.PANDOC || 'pandoc';
fs.mkdirSync(outDir, { recursive: true });
const todo = [], done = [];

// ---- LaTeX helpers ----
const closing = (s, i) => { // index of the brace that closes the one at i
  for (let depth = 0, j = i; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return j;
  }
  return -1;
};
const replaceCommand = (s, re, fn) => { // re must end right before the opening brace
  let out = '', m;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length, end = s[open] === '{' ? closing(s, open) : -1;
    if (end < 0) { out += s.slice(0, open); s = s.slice(open); continue; }
    out += s.slice(0, m.index) + fn(s.slice(open + 1, end), m);
    s = s.slice(end + 1);
  }
  return out + s;
};

const source = readTex(src, (f) => todo.push(`Included file "${f}" was not found, so its content is missing.`));
let tex = source.text;
const beamer = /\\documentclass(\[[^\]]*\])?\{beamer\}/.test(tex);

// Margin notes disappear in pandoc: keep them in the text
let count = 0;
tex = replaceCommand(tex, /\\(?:marginpar|marginnote|sidenote)(?:\[[^\]]*\])?(?=\{)/, (body) => { count++; return ` (Margin note: ${body}) `; });
if (count) done.push(`${count} margin note(s) moved into the text.`);

// Slides: text shown in steps disappears too, and frame titles are not headings
if (beamer) {
  count = 0;
  tex = replaceCommand(tex, /\\(?:only|onslide|uncover|visible)\s*<[^>]*>\s*(?=\{)/, (body) => { count++; return ` ${body} `; });
  if (count) todo.push(`${count} step-by-step overlay(s) are now all shown; read those slides for text that contradicts itself.`);
  let frames = 0;
  tex = tex.replace(/\\begin\{frame\}\s*(?:<[^>]*>)?\s*(?:\[[^\]]*\])*/g, () => { frames++; return '\\begin{frame}'; });
  tex = replaceCommand(tex, /\\begin\{frame\}\s*(?=\{)/, (title) => `\n\n\\subsection*{${title}}\n\n`).replace(/\\(?:begin|end)\{frame\}/g, '\n\n');
  tex = replaceCommand(tex, /\\frametitle\s*(?:<[^>]*>)?\s*(?=\{)/, (title) => `\n\n\\subsection*{${title}}\n\n`);
  done.push(`${frames} slide(s) read; slide titles became headings.`);
}
tex = tex.replace(/\\(?:cline|cmidrule)\s*(?:\([^)]*\))?\s*\{[^}]*\}/g, '');

// Drawings made with TikZ disappear without a trace: render them, or at least leave a mark
const preamble = (tex.split('\\begin{document}')[0].match(/^\s*\\(?:usepackage|usetikzlibrary|pgfplotsset|tikzset|newcommand|renewcommand|DeclareMathOperator|definecolor|def)\b.*$/gm) || [])
  .map((l) => l.replace(/(\\usepackage(?:\[[^\]]*\])?)\{([^}]*)\}/, (_, cmd, list) => {
    const keep = list.split(',').map((x) => x.trim()).filter((x) => !/^(geometry|hyperref|cleveref|enumitem|titlesec)$/.test(x));
    return keep.length ? `${cmd}{${keep}}` : '';
  })).join('\n');
let drawings = 0;
tex = tex.replace(/\\begin\{(tikzpicture|tikzcd|circuitikz)\}[\s\S]*?\\end\{\1\}/g, (code) => {
  drawings++;
  code = source.restore(code);
  // Named by content: an edited drawing asks for a new description instead of keeping a wrong one
  const id = `drawing-${crypto.createHash('sha1').update(code).digest('hex').slice(0, 8)}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stem-'));
  fs.writeFileSync(path.join(tmp, 'd.tex'), `\\documentclass{article}\n\\usepackage{tikz}\n${preamble}\n\\usepackage[active,tightpage]{preview}\n\\setlength\\PreviewBorder{4pt}\n\\begin{document}\n\\begin{preview}${code}\\end{preview}\n\\end{document}\n`);
  const run = (cmd, a) => spawnSync(cmd, a, { cwd: tmp, timeout: 60000, stdio: 'ignore', env: { ...process.env, TEXINPUTS: `${srcDir}:` } }).status === 0;
  const ok = run('pdflatex', ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'd.tex'])
    && run('pdftoppm', ['-png', '-r', '200', '-singlefile', 'd.pdf', 'd']);
  if (ok) fs.copyFileSync(path.join(tmp, 'd.png'), path.join(outDir, `${id}.png`));
  else todo.push(`TikZ drawing ${drawings} could not be rendered; save it by hand as ${id}.png in the output folder.`);
  fs.rmSync(tmp, { recursive: true, force: true });
  return `\\includegraphics{${id}.png}`;
});
if (drawings) done.push(`${drawings} TikZ drawing(s) kept as images; plain pandoc drops them.`);

// Equation and theorem numbers come from the .aux file that LaTeX wrote
const labels = {};
const aux = path.join(srcDir, `${name}.aux`);
if (fs.existsSync(aux)) {
  if (fs.statSync(aux).mtimeMs < fs.statSync(src).mtimeMs) todo.push(`${name}.aux is older than the .tex file; compile again so that equation numbers are right.`);
  for (const [, key, num] of fs.readFileSync(aux, 'utf8').matchAll(/\\newlabel\{([^}@]+)\}\{\{\{?([^{}]*)\}?\}/g)) labels[key] = { num };
  for (const [, key, kind] of fs.readFileSync(aux, 'utf8').matchAll(/\\newlabel\{([^}@]+)@cref\}\{\{\[(\w+)\]/g)) if (labels[key]) labels[key].kind = kind;
} else if (/\\label\{/.test(tex)) todo.push(`No ${name}.aux found, so equation numbers are missing; compile the .tex file once and run this again.`);

// Fixes made by a person or an agent; new entries are added, existing ones are never changed
const fixes = fs.existsSync(fixesFile) ? JSON.parse(fs.readFileSync(fixesFile, 'utf8')) : {};
fixes.figures ??= {}; fixes.tables ??= {};
fixes.macros ??= []; // LaTeX definitions for commands pandoc does not know, one per line
if (fixes.macros.length) tex = tex.replace('\\begin{document}', () => `${fixes.macros.join('\n')}\n\\begin{document}`);

tex = source.restore(tex);

// ---- Convert ----
const version = (spawnSync(pandoc, ['--version'], { encoding: 'utf8' }).stdout ?? '').match(/^pandoc\S* (\d+)\.(\d+)/);
if (version && +version[1] * 1000 + +version[2] < 3005) todo.push(`pandoc ${version[1]}.${version[2]} is too old: it drops alt text and \\cref numbers. Install 3.5 or later and run this again.`);
const res = spawnSync(pandoc, ['-f', 'latex', '-t', 'html5', '-s', '--mathml', '--shift-heading-level-by=1', '-M', `lang=${lang}`, '-M', `pagetitle=${name}`], { cwd: srcDir, input: tex, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 90000 });
if (res.error) { console.error(`pandoc was not found. Install it from https://pandoc.org or set PANDOC to its path.`); process.exit(2); }
if (res.signal) { console.error('pandoc ran out of memory or was stopped. Convert one chapter at a time.'); process.exit(1); }
if (res.status !== 0) { console.error(res.stderr); process.exit(res.status); }
for (const line of new Set(res.stderr.split('\n').filter((l) => /WARNING/.test(l) && !/Could not convert TeX math/.test(l)))) todo.push(`pandoc: ${line.replace('[WARNING] ', '')}`);

const doc = new JSDOM(res.stdout).window.document;
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const title = doc.querySelector('h1.title');
if (title) doc.title = text(title);
else { const h = doc.createElement('h1'); h.textContent = name; doc.body.prepend(h); }
const main = doc.createElement('main');
main.append(...doc.body.childNodes);
doc.body.append(main);


// Figures. Two files called plot.png in different folders must not overwrite each other
const taken = new Map();
const outName = (from, file) => {
  const free = (n) => (taken.get(n.toLowerCase()) ?? from) === from;
  let n = path.basename(file);
  if (!free(n)) n = path.relative(srcDir, from).split(path.sep).slice(0, -1).concat(n).join('-');
  for (let i = 2, base = n; !free(n); i++) n = `${i}-${base}`;
  taken.set(n.toLowerCase(), from);
  return n;
};
for (const img of doc.querySelectorAll('img, embed, object')) {
  let file = img.getAttribute('src') || img.getAttribute('data');
  const key = file;
  const from = path.resolve(srcDir, file);
  if (/\.pdf$/i.test(file) && fs.existsSync(from)) {
    const png = outName(from, file.replace(/\.pdf$/i, '.png'));
    if (spawnSync('pdftoppm', ['-png', '-r', '200', '-singlefile', from, path.join(outDir, png.slice(0, -4))]).status === 0) file = png;
    else todo.push(`Figure "${file}" could not be turned into an image.`);
  } else if (!key.startsWith('drawing-') && from.startsWith(srcDir + path.sep) && fs.existsSync(from)) {
    file = outName(from, file); fs.copyFileSync(from, path.join(outDir, file));
  } else if (!key.startsWith('drawing-')) todo.push(`Figure file "${file}" was not found.`);
  const own = img.getAttribute('alt');
  const fix = (fixes.figures[key] ??= { alt: own && own !== 'image' ? own : '', description: '' });
  const el = doc.createElement('img');
  el.setAttribute('src', file);
  if (fix.alt) el.setAttribute('alt', fix.alt);
  else todo.push(`Figure "${key}" needs alt text and, if it carries information, a description (${name}.fixes.json).`);
  img.replaceWith(el);
  if (fix.description) {
    const p = doc.createElement('p');
    p.textContent = `Description: ${fix.description}`;
    (el.closest('figure')?.querySelector('figcaption') ?? el.closest('p') ?? el).after(p);
  }
}

// Tables: pandoc keeps one header row and no row headers
doc.querySelectorAll('table').forEach((table, n) => {
  const key = table.caption ? text(table.caption) : `table ${n + 1}`;
  const spans = [...(table.rows[0]?.cells ?? [])].some((c) => c.colSpan > 1);
  const words = [...table.rows].slice(spans ? 2 : 1).every((r) => !/^[-\d.,%\s]*\d[-\d.,%\s]*$/.test(text(r.cells[0] ?? r)));
  if (!fixes.tables[key]) {
    fixes.tables[key] = { headerRows: spans ? 2 : 1, rowHeaders: words };
    todo.push(`Table "${key}": guessed ${spans ? 2 : 1} header row(s) and ${words ? 'a' : 'no'} header column; confirm in ${name}.fixes.json.`);
  }
  const { headerRows, rowHeaders } = fixes.tables[key];
  const toTh = (cell, scope) => {
    const th = doc.createElement('th');
    for (const a of cell.attributes) if (/span$/.test(a.name)) th.setAttribute(a.name, a.value);
    th.setAttribute('scope', scope); th.innerHTML = cell.innerHTML; cell.replaceWith(th);
  };
  [...table.rows].forEach((row, r) => {
    if (r < headerRows) {
      for (const c of [...row.cells]) text(c) ? toTh(c, c.colSpan > 1 ? 'colgroup' : 'col') : c.replaceWith(doc.createElement('td'));
      if (row.parentElement !== table.tHead) (table.tHead ?? table.createTHead()).append(row);
    } else if (rowHeaders && row.cells[0]) toTh(row.cells[0], 'row');
  });
});
fs.writeFileSync(fixesFile, JSON.stringify(fixes, null, 2) + '\n');

// Equations: numbers, references, and the product sign that speech engines need
const commands = (t) => t.match(/\\[A-Za-z]+/g) ?? [];
const known = new Set([...doc.querySelectorAll('annotation')].flatMap((e) => commands(e.textContent)));
const failed = [...doc.querySelectorAll('span.math')];
if (failed.length) {
  const suspects = {};
  for (const c of failed.flatMap((e) => [...new Set(commands(e.textContent))])) if (!known.has(c)) suspects[c] = (suspects[c] ?? 0) + 1;
  const top = Object.entries(suspects).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, n]) => `${c} (${n})`);
  todo.push(`${failed.length} of ${failed.length + doc.querySelectorAll('math').length} equations are still raw TeX. Commands to define in "macros" of ${name}.fixes.json: ${top.join(', ') || 'none found, look at them by hand'}.`);
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
for (const m of doc.querySelectorAll('math')) {
  const keys = [...(m.querySelector('annotation')?.textContent ?? '').matchAll(/\\label\{([^}]+)\}/g)].map((x) => x[1]);
  for (const k of keys) {
    const s = doc.createElement('span');
    s.id = k; s.textContent = labels[k] ? `Equation (${labels[k].num}) ` : '';
    m.before(s);
  }
  // Bare combining accents are silent or read as a symbol; speech engines know the spacing ones
  for (const mo of m.querySelectorAll('mo[accent]')) mo.textContent = { '\u0307': '\u02d9', '\u0308': '\u00a8', '\u0302': '^', '\u0303': '~', '\u0304': '\u00af' }[mo.textContent] ?? mo.textContent;
  for (const mi of m.querySelectorAll('mi')) {
    if (!/^(math|mrow|mtd|msqrt|mstyle)$/.test(mi.parentElement.localName)) continue; // never add a child to a fraction or exponent
    const next = mi.nextElementSibling;
    const letter = (e) => e?.localName === 'mi' && !e.getAttribute('mathvariant') && /^\p{L}$/u.test(e.textContent) && !/[dΔδ]/.test(e.textContent);
    if (!letter(mi) || !letter(next)) continue;
    const times = doc.createElementNS('http://www.w3.org/1998/Math/MathML', 'mo');
    times.textContent = '\u2062'; mi.after(times);
  }
}
for (const a of doc.querySelectorAll('a[data-reference]')) {
  const l = labels[a.dataset.reference];
  if (!l) { if (/^\[/.test(a.textContent)) todo.push(`Reference "${a.dataset.reference}" has no number.`); continue; }
  const type = a.dataset.referenceType;
  a.textContent = type === 'eqref' ? `(${l.num})` : type === 'ref+label' && l.kind ? `${cap(l.kind)} ${l.num}` : l.num;
}

// Last line of defence: a big drop in words means something disappeared that the rules above do not know
const words = (t) => new Set((t.match(/\p{L}{4,}/gu) ?? []).map((w) => w.toLowerCase()));
const before = words((tex.split('\\begin{document}')[1] ?? tex).replace(/\\(?:begin|end|label|\w*ref|cite\w*|includegraphics|input|vspace|hspace)\*?(?:\[[^\]]*\])?\{[^}]*\}|\\[A-Za-z]+/g, ' '));
const after = words(main.textContent);
const missing = [...before].filter((w) => !after.has(w));
const kept = before.size ? 1 - missing.length / before.size : 0;
if (kept < 0.95) todo.unshift(`Text is missing: ${Math.round(kept * 100)}% of the different words arrived. Not on the page: ${missing.slice(0, 25).join(', ') || 'everything'}.`);

const css = doc.createElement('style');
css.textContent = 'body{max-width:44em;margin:auto;padding:1rem;font:1.05rem/1.6 system-ui,sans-serif}table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border:1px solid #767676;padding:.3em .6em}img{max-width:100%}math[display=block]{overflow-x:auto}';
doc.head.querySelectorAll('style').forEach((s) => s.remove());
doc.head.append(css);
const html = path.join(outDir, `${name}.html`);
fs.writeFileSync(html, '<!DOCTYPE html>\n' + doc.documentElement.outerHTML + '\n');
fs.writeFileSync(path.join(outDir, `${name}.body.html`), main.innerHTML + '\n'); // for pasting into an LMS page

console.log(`Wrote ${html}\nDifferent words that arrived: ${Math.round(kept * 100)}%\n\nKept:\n${done.map((x) => `- ${x}`).join('\n') || '- nothing special'}\n\nStill to do (${todo.length}):\n${todo.map((x) => `- ${x}`).join('\n') || '- nothing'}`);
