import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const run = (...args) => spawnSync(process.execPath, [at('../scripts/check.mjs'), ...args], { encoding: 'utf8' });

test('a well-made page passes', () => {
  const r = run(at('good.html'));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Errors \(0\)/);
  assert.match(r.stdout, /Listen again \(0\)/);
  assert.match(r.stdout, /square root of g R/);
});

test('a broken page is reported', () => {
  const r = run(at('bad.html'));
  assert.equal(r.status, 1, r.stderr);
  for (const expected of [
    /no language/, /no title/, /Raw TeX/, /alt text is a file name/, /"fig2.png" has no alt/,
    /cells have no row header/, /cells have no column header/, /scope="colgroup"/,
    /operator is spoken as a product/, /spoken as "g of R"/, /axe /,
  ]) assert.match(r.stdout, expected);
});

test('a divergence is not mistaken for a stray invisible times', () => {
  const r = run(at('divergence.html'));
  assert.doesNotMatch(r.stdout, /remove the invisible times/);
  assert.match(r.stdout, /say "divergence" in the text/);
});

test('numbers missing from the page are listed', () => {
  const r = run(at('good.html'), '--source', at('original.txt'));
  assert.match(r.stdout, /not on the page.*33, 191/);
});
