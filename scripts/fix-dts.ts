// tsc rewrites `./x.ts` to `./x.js` in emitted JavaScript but leaves the
// specifiers in declaration files alone. A published package has no .ts
// sources next to them, so they are rewritten here, after tsc.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'dist');
let rewritten = 0;
for (const name of await readdir(dist)) {
  if (!name.endsWith('.d.ts')) continue;
  const file = join(dist, name);
  const before = await readFile(file, 'utf8');
  const after = before.replace(/((?:from|import)\s*\(?\s*['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3');
  if (after !== before) {
    await writeFile(file, after);
    rewritten++;
  }
}
if (rewritten === 0) throw new Error('no declaration file needed rewriting: has the build changed?');
