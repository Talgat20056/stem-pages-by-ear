// Reads a .tex file together with the files it includes.
import fs from 'node:fs';
import path from 'node:path';

const stripComments = (s) => s.replace(/(?<!\\)%.*$/gm, '');

export function readTex(file, onMissing = () => {}) {
  const dir = path.dirname(path.resolve(file));
  const allowed = path.dirname(dir) + path.sep; // course folders often share files one level up
  const used = [];
  const read = (f, depth) => stripComments(fs.readFileSync(f, 'utf8'))
    .replace(/\\(?:input|include|subfile)(?:\s*\{([^}]+)\}|\s+([^\s\\{}]+))/g, (_, a, b) => {
      const want = (a ?? b).trim();
      const p = [want, `${want}.tex`].map((x) => path.resolve(dir, x)).find((x) => fs.existsSync(x) && fs.statSync(x).isFile());
      if (depth > 8 || !p || !p.startsWith(allowed)) { onMissing(want); return ''; }
      used.push(p);
      return `${read(p, depth + 1)}\n`;
    });
  return { text: read(path.resolve(file), 0), used };
}
