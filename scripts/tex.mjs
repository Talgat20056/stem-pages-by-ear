// Reads a .tex file together with the files it includes.
import fs from 'node:fs';
import path from 'node:path';

// In code and in web addresses % is a character, not the start of a comment. Those pieces are set aside
// as a marker (so that no later rule rewrites them either) and put back by restore() before converting.
const CODE = 'verbatim|Verbatim|BVerbatim|LVerbatim|lstlisting|minted|alltt';
const LITERAL = new RegExp([
  String.raw`(\\begin\{((?:${CODE})\*?)\}[\s\S]*?\\end\{\2\}` // code blocks
    + String.raw`|\\(?:verb\*?|lstinline(?:\[[^\]]*\])?)([^A-Za-z0-9\s*{\[])[^\n]*?\3` // code inside a line
    + String.raw`|\\(?:url|nolinkurl|path|href)\s*\{(?:[^{}\n]|\{[^{}\n]*\})*\})`, // web addresses
  String.raw`(\\[\s\S])`, // any escaped character, so \% stays and \\% starts a comment
  '%.*',
].join('|'), 'g');

export function readTex(file, onMissing = () => {}) {
  const dir = path.dirname(path.resolve(file));
  const allowed = path.dirname(dir) + path.sep; // course folders often share files one level up
  const used = [], literal = [];
  const strip = (s) => s.replace(LITERAL, (_, code, _env, _mark, escaped) => (code ? `\uE000${literal.push(code) - 1}\uE001` : escaped ?? ''));
  const restore = (s) => s.replace(/\uE000(\d+)\uE001/g, (_, i) => literal[i]);
  const read = (f, depth) => strip(fs.readFileSync(f, 'utf8'))
    .replace(/\\(?:input|include|subfile)(?:\s*\{([^}]+)\}|\s+([^\s\\{}]+))/g, (_, a, b) => {
      const want = (a ?? b).trim();
      const p = [want, `${want}.tex`].map((x) => path.resolve(dir, x)).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
      if (depth > 8 || !p || !p.startsWith(allowed)) { onMissing(want); return ''; }
      used.push(p);
      return `${read(p, depth + 1)}\n`;
    });
  return { text: read(path.resolve(file), 0), used, restore };
}
