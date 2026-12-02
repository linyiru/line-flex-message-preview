// Renders a Flex message file to a PNG with a local Chrome.
//
//   node scripts/screenshot.ts <message.json> <out.png> [--profile ios|simulator] [--width 375] [--height 800] [--scale 2]
//     [--frame 390]   in its chat frame, on a screen that many px wide

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { renderDocument } from '../src/index.ts';
import { screenshot } from './lib/chrome.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    profile: { type: 'string', default: 'ios' },
    width: { type: 'string', default: '375' },
    height: { type: 'string', default: '800' },
    scale: { type: 'string', default: '2' },
    padding: { type: 'string', default: '12' },
    frame: { type: 'string' },
  },
});
const [input, output] = positionals;
if (!input || !output) {
  console.error('usage: node scripts/screenshot.ts <message.json> <out.png> [--profile ios|simulator] [--width 375]');
  process.exit(2);
}

const message: unknown = JSON.parse(await readFile(input, 'utf8'));
const dir = await mkdtemp(join(tmpdir(), 'flex-shot-'));
try {
  const page = join(dir, 'page.html');
  await writeFile(page, renderDocument(message, { profile: values.profile, padding: Number(values.padding), lang: 'zh-Hant', ...(values.frame ? { frame: Number(values.frame) } : {}) }));
  await screenshot(pathToFileURL(page).href, resolve(output), {
    width: Number(values.width),
    height: Number(values.height),
    scale: Number(values.scale),
  });
  console.log(`wrote ${output}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
