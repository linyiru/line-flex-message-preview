// Reads the screenshots of a phone (from scripts/device-capture.ts) and
// compares them with this package's rendering of the same messages.
//
//   node scripts/device-compare.ts <raw dir> --out calibration/shots/<name> [--profile ios] [--tolerance 1] [--scale 3]
//
// Both pictures are measured by the same code (scripts/lib/measure.ts): the
// phone's screenshot, and a screenshot of the preview in Chrome at the phone's
// pixel density, in a box as wide as the phone's screen. Written to --out:
//
//   <name>.png          the phone's bubble cut out of its screenshot (nothing
//                       else of the screen)
//   measurements.json   device, date, and every box of every bubble; what
//                       `pnpm test:device` holds the preview to from then on
//   preview/            the preview's bubbles, and contact sheets of phone and
//                       preview side by side (not committed)
//
// Exits 1 when any measurement differs by more than the tolerance (CSS px).

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { screenshot } from './lib/chrome.ts';
import { BACKGROUND, compare, digest, measureOptions, previewOf, tally, type DeviceMeasurements } from './lib/device.ts';
import { measure, type Measurement } from './lib/measure.ts';
import { crop, decodePng, encodePng, type Image } from './lib/png.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, profile: { type: 'string', default: 'ios' }, tolerance: { type: 'string', default: '1' }, scale: { type: 'string', default: '3' } },
});
const [raw] = positionals;
if (!raw || !values.out) {
  console.error('usage: node scripts/device-compare.ts <raw dir> --out <dir> [--profile ios] [--tolerance 1] [--scale 3]');
  process.exit(2);
}
const scale = Number(values.scale);
const tolerance = Number(values.tolerance);
const out = resolve(values.out);
const previewDir = join(out, 'preview');
await mkdir(previewDir, { recursive: true });

interface Manifest extends Pick<DeviceMeasurements, 'date' | 'device' | 'line' | 'note'> {
  shots: Record<string, { altText: string; file: string; width: number; height: number }>;
}
const manifest = JSON.parse(await readFile(join(raw, 'manifest.json'), 'utf8')) as Manifest;
const screenWidth = Object.values(manifest.shots)[0]!.width / scale;

const cut = (picture: Image, m: Measurement) => encodePng(crop(picture, m.bubblePixels.x, m.bubblePixels.y, m.bubblePixels.width, m.bubblePixels.height));
const measurements: DeviceMeasurements = { date: manifest.date, device: manifest.device, line: manifest.line, note: manifest.note, screenWidth, scale, bubbles: {} };
const results = tally([], tolerance);
const pairs: { name: string; device: string; preview: string; width: number }[] = [];

for (const [name, shot] of Object.entries(manifest.shots)) {
  const message: unknown = JSON.parse(await readFile(join(raw, `${name}.json`), 'utf8'));
  const image = decodePng(await readFile(join(raw, shot.file)));
  const phone = measure(image, measureOptions(name, scale));
  measurements.bubbles[name] = {
    altText: shot.altText,
    message: digest(message),
    left: phone.bubblePixels.x / scale,
    bubble: phone.bubble,
    rulerScale: phone.rulerScale,
    boxes: phone.boxes,
    ...(phone.sender ? { sender: phone.sender } : {}),
  };
  await writeFile(join(out, `${name}.png`), cut(image, phone));

  const preview = await previewOf(name, message, { profile: values.profile, screenWidth, scale });
  await writeFile(join(previewDir, `${name}.png`), cut(preview.image, preview.measurement));
  tally(compare(name, measurements.bubbles[name]!, preview), tolerance, results);
  pairs.push({ name, device: join(out, `${name}.png`), preview: join(previewDir, `${name}.png`), width: phone.bubble.width });
}
await writeFile(join(out, 'measurements.json'), `${JSON.stringify(measurements, null, 2)}\n`);

// Contact sheets: phone on the left, preview on the right, at the same size.
const work = await mkdtemp(join(tmpdir(), 'flex-sheet-'));
try {
  const sheet = async (file: string, names: string[], columns: number, height: number) => {
    const cells = pairs.filter((pair) => names.includes(pair.name)).map((pair) =>
      `<figure><figcaption>${pair.name}: phone | preview</figcaption><div><img src="${pathToFileURL(pair.device).href}" width="${pair.width}"><img src="${pathToFileURL(pair.preview).href}" width="${pair.width}"></div></figure>`);
    const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:12px;background:${BACKGROUND};color:#ddd;font:12px -apple-system,sans-serif;display:grid;grid-template-columns:repeat(${columns},max-content);gap:16px;align-items:start;width:max-content}figure{margin:0}figure div{display:flex;gap:8px;align-items:flex-start}figcaption{margin-bottom:4px}img{display:block}</style>${cells.join('')}`;
    const page = join(work, 'sheet.html');
    await writeFile(page, html);
    await screenshot(pathToFileURL(page).href, join(previewDir, file), { width: columns === 1 ? 800 : 1300, height, scale: 1.5 });
  };
  const cards = pairs.map((pair) => pair.name).filter((name) => !name.startsWith('s-'));
  for (let i = 0; i < cards.length; i += 4) await sheet(`sheet-cards-${i / 4 + 1}.png`, cards.slice(i, i + 4), 2, 1000);
  await sheet('sheet-singles.png', pairs.map((pair) => pair.name).filter((name) => name.startsWith('s-')), 1, 1900);
} finally {
  await rm(work, { recursive: true, force: true });
}

const lefts = Object.values(measurements.bubbles).map((bubble) => bubble.left);
console.log(`${manifest.device.model}, ${manifest.device.os}, ${manifest.device.appearance} mode, text size ${manifest.device.textSize}; screen ${screenWidth} CSS px wide at ${scale}x`);
console.log(`bubble left edge: ${[...new Set(lefts)].map((left) => `${left} px (${lefts.filter((l) => l === left).length})`).join(', ')}`);
for (const row of results.failures) console.log(`DIFF ${row.name} ${row.field}: phone ${row.device}, preview ${row.preview}`);
console.log(`${values.profile} profile: ${results.compared - results.failures.length}/${results.compared} measurements of ${pairs.length} bubbles within ${tolerance} px of the phone (largest difference ${Math.round(results.worst * 100) / 100} px)`);
process.exit(results.failures.length ? 1 : 0);
