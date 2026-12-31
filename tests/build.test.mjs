import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const node = (script, ...args) => spawnSync(process.execPath, [at(`../scripts/${script}`), ...args], { encoding: 'utf8' });
const course = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'course-')); fs.cpSync(at('course'), d, { recursive: true }); return d; };
const pandoc = process.env.PANDOC || 'pandoc';
const version = spawnSync(pandoc, ['--version'], { encoding: 'utf8' }).stdout?.match(/^pandoc\S* (\d+)\.(\d+)/);
const skip = !version ? 'pandoc is not installed' : +version[1] * 1000 + +version[2] < 3005 ? 'pandoc is older than 3.5' : false;

test('notes keep what plain pandoc drops', { skip }, () => {
  const d = course();
  const r = node('build.mjs', path.join(d, 'notes.tex'));
  assert.equal(r.status, 0, r.stderr);
  const page = fs.readFileSync(path.join(d, 'notes-html/notes.html'), 'utf8');
  assert.match(page, /Margin note: Check units here/);
  assert.match(page, /<img src="drawing-\w+\.png"/);
  assert.match(page, /Equation \(1\)/);
  assert.match(page, />\(1\)<\/a>/);
  assert.match(page, />Theorem 1<\/a>/);
  assert.match(page, /<th scope="col">stroke<\/th>/);
  assert.match(page, /<th scope="row">Control<\/th>/);
  assert.match(r.stdout, /drawing-\w+\.png" needs alt text/);
  for (const [, kids] of page.matchAll(/<mfrac>(.*?)<\/mfrac>/g)) assert.doesNotMatch(kids, /\u2062/);
});

test('fixes survive a rebuild and an edited drawing asks again', { skip }, () => {
  const d = course(), tex = path.join(d, 'notes.tex'), file = path.join(d, 'notes.fixes.json');
  node('build.mjs', tex);
  const fixes = JSON.parse(fs.readFileSync(file, 'utf8'));
  const key = Object.keys(fixes.figures).find((k) => k.startsWith('drawing-'));
  fixes.figures[key] = { alt: 'A pendulum.', description: 'A mass on a line.' };
  fs.writeFileSync(file, JSON.stringify(fixes));
  assert.doesNotMatch(node('build.mjs', tex).stdout, /needs alt text/);
  assert.match(fs.readFileSync(path.join(d, 'notes-html/notes.html'), 'utf8'), /Description: A mass on a line\./);
  fs.writeFileSync(tex, fs.readFileSync(tex, 'utf8').replace('(1,-2)', '(2,-2)'));
  assert.match(node('build.mjs', tex).stdout, /needs alt text/);
});

test('slides get headings and keep overlay text', { skip }, () => {
  const d = course();
  node('build.mjs', path.join(d, 'slides.tex'));
  const page = fs.readFileSync(path.join(d, 'slides-html/slides.html'), 'utf8');
  assert.match(page, /<h3[^>]*>Energy/);
  assert.match(page, /<h3[^>]*>Second/);
  assert.match(page, /Hidden line/);
});

test('missing files and unknown commands are reported, and macros fix them', { skip }, () => {
  const d = course(), tex = path.join(d, 'x.tex');
  fs.writeFileSync(tex, '\\documentclass{article}\\begin{document}Words here. \\input gone\n$\\mystery{x}$\\end{document}');
  const r = node('build.mjs', tex);
  assert.match(r.stdout, /"gone" was not found/);
  assert.match(r.stdout, /1 of 1 equations are still raw TeX.*\\mystery \(1\)/);
  fs.writeFileSync(path.join(d, 'x.fixes.json'), JSON.stringify({ macros: ['\\newcommand{\\mystery}[1]{\\sqrt{#1}}'] }));
  assert.doesNotMatch(node('build.mjs', tex).stdout, /raw TeX/);
});

test('triage sorts a folder', () => {
  const d = course();
  fs.copyFileSync(path.join(d, 'slides.tex'), path.join(d, 'copy.tex'));
  const r = node('triage.mjs', d, '--out', path.join(d, 'list.csv'));
  if (/poppler/.test(r.stderr)) return;
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /low \| notes\.tex .*2 figures|low \| notes\.tex .*1 figures/);
  assert.match(r.stdout, /same as/);
  assert.ok(fs.existsSync(path.join(d, 'list.csv')));
});

test('percent signs in code and links are not comments', { skip }, () => {
  const d = course(), tex = path.join(d, 'code.tex');
  fs.writeFileSync(tex, String.raw`\documentclass{article}\usepackage{hyperref,listings}
\begin{document}
Kept words. % a private remark
Line one\\% another remark
Fifty\% of them. See \url{https://example.com/a%20b/page} and \href{https://example.com/c%20d}{this link}, or \verb|x % 3|.
\begin{verbatim}
printf("%d items", count);
\input{gone}
\marginpar{shown as code}
\end{verbatim}
\begin{lstlisting}
y = 7 % 3
\end{lstlisting}
% \begin{verbatim}
Closing sentence.
\end{document}`);
  const r = node('build.mjs', tex);
  assert.equal(r.status, 0, r.stderr);
  const page = fs.readFileSync(path.join(d, 'code-html/code.html'), 'utf8');
  for (const kept of ['printf("%d items", count);', '\\input{gone}', '\\marginpar{shown as code}', 'y = 7 % 3', 'x % 3', 'a%20b/page', 'c%20d', 'Closing sentence.']) assert.ok(page.includes(kept), `missing: ${kept}`);
  assert.match(page, /Fifty% of them/);
  assert.doesNotMatch(page, /private remark|another remark/);
  assert.doesNotMatch(r.stdout, /"gone" was not found|margin note/);
});

test('figures with the same file name in two folders stay apart', { skip }, () => {
  const d = course();
  for (const [dir, body] of [['a', 'first'], ['b', 'second']]) { fs.mkdirSync(path.join(d, dir)); fs.writeFileSync(path.join(d, dir, 'plot.png'), body); }
  fs.writeFileSync(path.join(d, 'two.tex'), String.raw`\documentclass{article}\usepackage{graphicx}\begin{document}
\includegraphics{a/plot.png} \includegraphics{b/plot.png} \includegraphics{a/plot.png}\end{document}`);
  assert.equal(node('build.mjs', path.join(d, 'two.tex')).status, 0);
  const page = fs.readFileSync(path.join(d, 'two-html/two.html'), 'utf8');
  const files = [...page.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(files.map((f) => fs.readFileSync(path.join(d, 'two-html', f), 'utf8')), ['first', 'second', 'first']);
});

test('an old pandoc is reported', { skip: skip || process.platform === 'win32' }, () => {
  const d = course(), old = path.join(d, 'old-pandoc');
  fs.writeFileSync(old, `#!/bin/sh\nif [ "$1" = --version ]; then echo "pandoc 3.1.3"; else exec "${pandoc}" "$@"; fi\n`, { mode: 0o755 });
  const r = spawnSync(process.execPath, [at('../scripts/build.mjs'), path.join(d, 'notes.tex')], { encoding: 'utf8', env: { ...process.env, PANDOC: old } });
  assert.match(r.stdout, /pandoc 3\.1 is too old/);
});
