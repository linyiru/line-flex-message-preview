// Checks the `ios` profile against measurements taken from LINE on an iPhone.
//
// The measurements are third-party for now: lis186/line-flex-message-skill
// pushed a calibration carousel to an iPhone and measured the screenshots
// (their tests/device/ios-expected.json, taken 2026-10-24). Each tinted box of
// a calibration card is rendered here and must have the same number of text
// lines and a height within 1px of the phone. Once this project has its own
// measurements they belong in measurements/ and replace this source.
//
//   node tests/browser/device.ts

import { join } from 'node:path';
import { renderDocument } from '../../src/index.ts';
import { ensureReference, readJson, runHarness } from './lib.ts';

const TOLERANCE = 1;
// Cards that exercise what this renderer does not draw yet (adjustMode, scaling).
const NOT_COVERED: Record<string, string> = { C4: 'adjustMode: shrink-to-fit', C5: 'scaling' };

const reference = await ensureReference();
const expected = await readJson(join(reference, 'tests/device/ios-expected.json'));
const cards: unknown[] = (await readJson(join(reference, 'tests/device/calibration.json'))).contents.contents;

const pages = new Map<string, string>();
const names = Object.keys(expected.cards).filter((name) => !(name in NOT_COVERED));
for (const name of names) {
  const card = cards[Number(name.slice(1)) - 1];
  pages.set(`/${name}.html`, renderDocument(card, { profile: expected.device, annotate: true, background: 'transparent' }));
}
pages.set(
  '/harness.html',
  `<!doctype html><meta charset="utf-8"><body><pre id="result"></pre><script type="module">
const out = {};
for (const name of ${JSON.stringify(names)}) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:${Number(expected.width)}px;height:3000px;border:0;display:block';
  document.body.append(frame);
  await new Promise((resolve) => { frame.onload = resolve; frame.src = '/' + name + '.html'; });
  const doc = frame.contentDocument;
  await doc.fonts.ready;
  const scope = doc.querySelector('flex-message').shadowRoot;
  out[name] = [];
  // The tinted boxes are the children of the body after the ruler.
  for (let i = 1; ; i++) {
    const box = scope.querySelector('[data-path="/body/contents/' + i + '"]');
    if (!box) break;
    const tops = new Set();
    for (const p of box.querySelectorAll('p')) {
      const range = doc.createRange();
      range.selectNodeContents(p);
      const clip = p.getBoundingClientRect();
      for (const r of range.getClientRects()) {
        // Lines cut off by maxLines are laid out but not shown.
        if (r.width > 0 && r.top < clip.bottom - 1) tops.add(Math.round(r.top));
      }
    }
    out[name].push({ height: box.getBoundingClientRect().height, lines: tops.size });
  }
  const ruler = scope.querySelector('[data-path="/body/contents/0"]').getBoundingClientRect();
  out[name].ruler = [ruler.width, ruler.height];
  frame.remove();
}
document.getElementById('result').textContent = JSON.stringify(out);
</script></body>`,
);

const results = await runHarness<Record<string, { height: number; lines: number }[]>>(pages);

let failures = 0;
let checked = 0;
for (const name of names) {
  const want: { height: number; lines: number }[] = expected.cards[name].boxes;
  want.forEach((box, i) => {
    const have = results[name]?.[i];
    const ok = have !== undefined && Math.abs(have.height - box.height) <= TOLERANCE && have.lines === box.lines;
    checked++;
    if (!ok) failures++;
    const got = have ? `${have.height.toFixed(1)}px, ${have.lines} lines` : 'missing';
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} box ${i + 1}: iPhone ${box.height}px, ${box.lines} lines — rendered ${got}`);
  });
}
for (const [name, reason] of Object.entries(NOT_COVERED)) {
  if (name in expected.cards || name === expected.scaling?.card) console.log(`skip ${name}: ${reason} is not rendered yet`);
}
console.log(`\nios profile: ${checked - failures}/${checked} boxes within ${TOLERANCE}px of the iPhone measurements (${expected.note})`);
process.exit(failures > 0 ? 1 : 0);
