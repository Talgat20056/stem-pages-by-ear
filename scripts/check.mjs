#!/usr/bin/env node
// Checks an HTML page of STEM material: spoken maths, tables, images, structure.
// Usage: node check.mjs page.html [--source original.txt] [--out report.md]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM, VirtualConsole } from 'jsdom';
import sre from 'speech-rule-engine';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const source = opt('--source');
const out = opt('--out');
const file = args[0];
if (!file) { console.error('Usage: node check.mjs page.html [--source original.txt] [--out report.md]'); process.exit(2); }

const errors = [], warnings = [];
const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
const doc = dom.window.document;
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();

// Page structure
if (!doc.documentElement.lang) errors.push('The page has no language (html lang).');
if (!doc.title.trim()) errors.push('The page has no title.');
if (doc.querySelectorAll('h1').length !== 1) warnings.push(`The page has ${doc.querySelectorAll('h1').length} h1 headings; one is expected.`);

// Images
for (const img of doc.querySelectorAll('img, embed, object')) {
  const name = (img.getAttribute('src') || img.getAttribute('data') || '').slice(0, 60);
  const alt = img.getAttribute('alt');
  if (img.localName !== 'img') errors.push(`Figure "${name}" is embedded without an image and description.`);
  else if (alt === null) errors.push(`Image "${name}" has no alt attribute.`);
  else if (/\.(png|jpe?g|gif|svg|pdf)$/i.test(alt.trim())) errors.push(`Image alt text is a file name: "${alt}".`);
}

// Tables: every data cell needs a row header and a column header
[...doc.querySelectorAll('table')].forEach((table, n) => {
  const label = table.caption ? `"${text(table.caption)}"` : `number ${n + 1}`;
  if (!table.caption) warnings.push(`Table ${label} has no caption.`);
  const grid = [];
  [...table.rows].forEach((row, r) => {
    let c = 0;
    for (const cell of row.cells) {
      while (grid[r]?.[c]) c++;
      for (let i = 0; i < cell.rowSpan; i++) for (let j = 0; j < cell.colSpan; j++) (grid[r + i] ??= [])[c + j] = cell;
      c += cell.colSpan;
    }
  });
  const isHead = (cell, axis) => cell?.localName === 'th' && (!cell.scope || cell.scope.startsWith(axis));
  let noRow = 0, noCol = 0;
  grid.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.localName !== 'td' || !text(cell)) return;
    if (!row.some((x) => isHead(x, 'row'))) noRow++;
    if (!grid.slice(0, r).some((x) => isHead(x[c], 'col'))) noCol++;
  }));
  if (noRow) errors.push(`Table ${label}: ${noRow} cells have no row header.`);
  if (noCol) errors.push(`Table ${label}: ${noCol} cells have no column header.`);
  for (const th of table.querySelectorAll('th[colspan]'))
    if (th.colSpan > 1 && th.scope !== 'colgroup') warnings.push(`Table ${label}: header "${text(th)}" spans ${th.colSpan} columns but has no scope="colgroup".`);
});

// Maths, as two rule sets speak it
const maths = [...doc.querySelectorAll('math')];
const spoken = maths.map(() => ({}));
for (const domain of ['mathspeak', 'clearspeak']) {
  await sre.setupEngine({ locale: 'en', domain, modality: 'speech' });
  await sre.engineReady();
  maths.forEach((m, i) => { spoken[i][domain] = sre.toSpeech(m.outerHTML); });
}
const listen = [
  [/\breal\b/, '"Re" is spoken as "real" (explain the name in the text, or confirm that the real part is meant)'],
  [/zero width|word joiner|unknown/i, 'an invisible or unknown character is spoken'],
];
maths.forEach((m, i) => {
  const all = spoken[i].mathspeak + ' ' + spoken[i].clearspeak;
  for (const [re, why] of listen) if (re.test(all)) warnings.push(`Equation ${i + 1}: ${why}.`);
  const parts = { mfrac: 2, msub: 2, msup: 2, munder: 2, mover: 2, mroot: 2, msubsup: 3, munderover: 3 };
  for (const e of m.querySelectorAll(Object.keys(parts).join())) if (e.children.length !== parts[e.localName]) { errors.push(`Equation ${i + 1}: a <${e.localName}> has ${e.children.length} parts instead of ${parts[e.localName]}, so it is read wrongly.`); break; }
  if (/[\u0300-\u036f]/.test(all)) warnings.push(`Equation ${i + 1}: an accent is written as a combining character and is not spoken.`);
  const raw = m.textContent.replace(/\s+/g, '');
  if (/[∂∇]\u2062/.test(raw)) warnings.push(`Equation ${i + 1}: an operator is spoken as a product (remove the invisible times after it).`);
  if (/∇[·⋅∙]/.test(raw) && /nabla times/.test(spoken[i].clearspeak)) warnings.push(`Equation ${i + 1}: the divergence "∇ ·" is spoken as "nabla times" in ClearSpeak (say "divergence" in the text).`);
  for (const [, a, b] of spoken[i].clearspeak.matchAll(/\b(\w) of (\w)\b/g))
    if (!m.textContent.includes('\u2061')) warnings.push(`Equation ${i + 1}: spoken as "${a} of ${b}"; mark a product with U+2062 or a function with U+2061.`);
  if (m.hasAttribute('aria-label')) warnings.push(`Equation ${i + 1}: aria-label hides the structure of the equation.`);
  if (!spoken[i].mathspeak.trim()) errors.push(`Equation ${i + 1} is silent.`);
});
if (/\$[^$\n]*\\[a-zA-Z]+[^$\n]*\$|\\\(|\\\[/.test(doc.body.textContent)) errors.push('Raw TeX is left in the text.');

// Numbers that did not make it from the original
if (source) {
  const numbers = (s) => new Set(s.match(/\d+(?:[.,]\d+)*/g) || []);
  const here = numbers(doc.body.textContent);
  const gone = [...numbers(fs.readFileSync(source, 'utf8'))].filter((x) => !here.has(x));
  if (gone.length) warnings.push(`Numbers in the original but not on the page (page numbers are fine): ${gone.slice(0, 40).join(', ')}.`);
}

// axe-core (jsdom has no layout, so colour contrast must be checked in a browser)
dom.window.eval(fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'));
const axe = await dom.window.axe.run(doc, { rules: { 'color-contrast': { enabled: false } } });
for (const v of axe.violations) {
  const line = `axe ${v.id} (${v.impact}): ${v.help}, ${v.nodes.length} place(s).`;
  (['serious', 'critical'].includes(v.impact) ? errors : warnings).push(line);
}

const list = (items) => (items.length ? items.map((x) => `- ${x}`).join('\n') : '- none');
const report = `# Check report

## Errors (${errors.length})
${list(errors)}

## Listen again (${warnings.length})
${list(warnings)}

## Equations as spoken (${maths.length})
${maths.map((_, i) => `${i + 1}. MathSpeak: ${spoken[i].mathspeak}\n   ClearSpeak: ${spoken[i].clearspeak}`).join('\n') || 'none'}

Not checked: whether the content matches the original, colour contrast, and a real screen reader.
`;
if (out) fs.writeFileSync(out, report);
console.log(report);
process.exit(errors.length ? 1 : 0);
