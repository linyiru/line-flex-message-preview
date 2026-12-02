// Differential test against LINE's Flex Message Simulator.
//
// The Simulator cannot be run offline, so the reference is rebuilt from two
// public things, fetched on demand into .cache/ and never committed:
//
//   - lis186/line-flex-message-skill (MIT) at a pinned commit: a renderer that
//     reproduces the Simulator's HTML, verified by its authors against 292
//     single-property probes, plus those probes;
//   - LINE's own stylesheet, from LINE's CDN, pinned by sha256.
//
// Each case is rendered twice in one Chrome (the reference, and this package
// with the `simulator` profile) and the boxes of all components are compared.
//
//   node tests/browser/parity.ts [--tolerance 0.5] [--filter text] [--verbose]

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { renderDocument, validate } from '../../src/index.ts';
import { ensureReference, readJson, root, runHarness } from './lib.ts';

const { values: args } = parseArgs({
  options: {
    tolerance: { type: 'string', default: '0.5' },
    filter: { type: 'string' },
    verbose: { type: 'boolean', default: false },
  },
});
const tolerance = Number(args.tolerance);

const reference = await ensureReference();
const cache = join(root, '.cache', 'parity');

interface ReferenceRenderer {
  CSS_URL: string;
  CSS_SHA256: string;
  renderDocument(input: unknown, options: { annotate: boolean }): string;
}
const referenceRenderer = (await import(
  pathToFileURL(join(reference, 'skills/line-flex-message/scripts/render.mjs')).href
)) as ReferenceRenderer;

const cssFile = join(cache, `line-${referenceRenderer.CSS_SHA256.slice(0, 12)}.css`);
if (!existsSync(cssFile)) {
  const response = await fetch(referenceRenderer.CSS_URL);
  if (!response.ok) throw new Error(`could not download ${referenceRenderer.CSS_URL}: HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  const digest = createHash('sha256').update(body).digest('hex');
  if (digest !== referenceRenderer.CSS_SHA256) {
    throw new Error(`LINE's stylesheet has changed (sha256 ${digest}). The reference must be re-established.`);
  }
  await writeFile(cssFile, body);
}
const lineCss = await readFile(cssFile, 'utf8');

interface Case {
  id: string;
  container: unknown;
  /** HTTP status LINE returned for it, when the corpus recorded one. */
  status?: number;
}

const cases: Case[] = [];
const containerOf = (value: any): unknown => (value?.type === 'flex' ? value.contents : value);

const probes: any[] = await readJson(join(reference, 'tests/data/probes.json'));
const probeResults: any[] = await readJson(join(reference, 'tests/data/probe-results.json'));
probes.forEach((probe, i) => {
  cases.push({
    id: `probe/${probe.comp}.${probe.p}=${JSON.stringify(probe.v)}${probe.parentLayout ? `@${probe.parentLayout}` : ''}`,
    container: probe.bubble,
    status: probeResults[i]?.status,
  });
});
for (const file of await readdir(join(reference, 'tests/cases'))) {
  cases.push({ id: `case/${file}`, container: containerOf(await readJson(join(reference, 'tests/cases', file))) });
}
for (const name of await readdir(join(reference, 'examples'))) {
  const file = join(reference, 'examples', name, 'message.json');
  if (existsSync(file)) cases.push({ id: `example/${name}`, container: containerOf(await readJson(file)) });
}
for (const file of ['calibration.json', 'single-bubble.json']) {
  const value = await readJson(join(reference, 'tests/device', file));
  for (const [i, item] of (Array.isArray(value?.messages) ? value.messages : [value]).entries()) {
    cases.push({ id: `device/${file}#${i}`, container: containerOf(item) });
  }
}
const fixtures = join(root, 'tests', 'fixtures');
for (const file of (await readdir(fixtures)).filter((f) => f.endsWith('.json'))) {
  cases.push({ id: `fixture/${file}`, container: containerOf(await readJson(join(fixtures, file))) });
}

const selected = cases.filter((c) => !args.filter || c.id.includes(args.filter));

// Pages. The reference page has its stylesheet inlined and its CSP removed so the harness can read it.
const pages = new Map<string, string>();
const skipped: { id: string; reason: string }[] = [];
const measured: Case[] = [];
for (const [i, c] of selected.entries()) {
  let ref: string;
  try {
    ref = referenceRenderer.renderDocument(c.container, { annotate: true });
  } catch (error) {
    skipped.push({ id: c.id, reason: `reference renderer threw: ${(error as Error).message}` });
    continue;
  }
  ref = ref
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${lineCss}</style>`);
  pages.set(`/ref/${i}.html`, ref);
  pages.set(`/ours/${i}.html`, renderDocument(c.container, { profile: 'simulator', annotate: true, background: 'transparent' }));
  measured.push({ ...c, id: `${i}|${c.id}` });
}

const HARNESS = `<!doctype html><meta charset="utf-8"><body><pre id="result"></pre><script type="module">
const ids = ${JSON.stringify(measured.map((c) => c.id.split('|')[0]))};
const rect = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
const STYLE = ['color', 'fontSize', 'fontWeight', 'fontStyle', 'textDecorationLine', 'backgroundColor', 'backgroundImage',
  'borderTopWidth', 'borderTopLeftRadius', 'justifyContent', 'alignItems', 'position'];
const styleOf = (el, names = STYLE) => { const cs = getComputedStyle(el); return Object.fromEntries(names.map((n) => [n, cs[n]])); };
// Inner elements with no JSON path of their own, matched between the two renderings by document order.
const LANDMARKS = {
  buttonFace: ['.MdBtn > a', '.btn', ['backgroundColor', 'borderTopLeftRadius', 'fontSize']],
  buttonLabel: ['.MdBtn > a > div', '.label', ['color']],
  imageFrame: ['.MdImg > div', '.frame', []],
  icon: ['.MdIco span', '.ico', []],
  paragraph: ['.MdTxt p', '.text p', ['textAlign', 'lineHeight', 'whiteSpace', 'textOverflow']],
  separator: ['.MdSep', '.sep', []],
};
async function measure(src, ours) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:375px;height:3000px;border:0;display:block';
  document.body.append(frame);
  await new Promise((resolve) => { frame.onload = resolve; frame.src = src; });
  const doc = frame.contentDocument;
  await doc.fonts.ready;
  const scope = ours ? doc.querySelector('flex-message').shadowRoot : doc;
  const boxes = {};
  const styles = {};
  for (const el of scope.querySelectorAll('[data-path]')) {
    const path = el.getAttribute('data-path');
    if (ours && el.classList.contains('bubble')) continue;
    boxes[path] = rect(el);
    styles[path] = styleOf(el);
    // Not comparable by design: a separator's line colour is checked on the line itself (below), and a
    // corner radius only shows on boxes, since everything else is clipped by the bubble.
    if (el.matches('.sep, .MdSep')) delete styles[path].color;
    if (!el.matches('.box, .MdBx')) delete styles[path].borderTopLeftRadius;
  }
  const cards = [...scope.querySelectorAll(ours ? '.card' : '.T1')].map((el) => rect(el));
  const cardStyles = [...scope.querySelectorAll(ours ? '.card' : '.T1')].map((el) => styleOf(el, ['backgroundColor', 'borderTopLeftRadius', 'direction']));
  const blocks = [...scope.querySelectorAll(ours ? '.block' : '.t1Header, .t1Hero, .t1Body, .t1Footer')].map((el) => ({ box: rect(el), style: styleOf(el, ['backgroundColor']) }));
  const landmarks = {};
  for (const [name, [refSelector, ourSelector, names]] of Object.entries(LANDMARKS)) {
    landmarks[name] = [...scope.querySelectorAll(ours ? ourSelector : refSelector)].map((el) => {
      const style = styleOf(el, names);
      if (name === 'separator') {
        // The line itself: drawn by a border in the reference, by a background here.
        const line = getComputedStyle(el, '::before');
        style.lineColor = ours ? line.backgroundColor : (line.borderTopWidth !== '0px' ? line.borderTopColor : line.borderBottomWidth !== '0px' ? line.borderBottomColor : line.borderLeftWidth !== '0px' ? line.borderLeftColor : line.borderRightColor);
        style.lineTransform = line.transform;
      }
      return { box: rect(el), style };
    });
  }
  frame.remove();
  return { boxes, styles, cards, cardStyles, blocks, landmarks };
}
const out = {};
const queue = [...ids];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    try {
      out[id] = { ref: await measure('/ref/' + id + '.html', false), ours: await measure('/ours/' + id + '.html', true) };
    } catch (error) {
      out[id] = { error: String(error) };
    }
  }
}));
document.getElementById('result').textContent = JSON.stringify(out);
</script></body>`;
pages.set('/harness.html', HARNESS);

type Box = [number, number, number, number];
type Style = Record<string, string>;
interface Landmark {
  box: Box;
  style: Style;
}
interface Measurement {
  boxes: Record<string, Box>;
  styles: Record<string, Style>;
  cards: Box[];
  cardStyles: Style[];
  blocks: Landmark[];
  landmarks: Record<string, Landmark[]>;
}
const results = await runHarness<Record<string, { ref?: Measurement; ours?: Measurement; error?: string }>>(pages);

const NAMES = ['x', 'y', 'width', 'height'];
function compare(label: string, ref: Box | undefined, ours: Box | undefined): string | undefined {
  if (!ref) return undefined;
  if (!ours) return `${label}: missing in our output`;
  const diffs = ref
    .map((value, i) => ({ name: NAMES[i], delta: (ours[i] as number) - value }))
    .filter((d) => Math.abs(d.delta) > tolerance);
  if (diffs.length === 0) return undefined;
  return `${label}: ${diffs.map((d) => `${d.name} ${d.delta > 0 ? '+' : ''}${d.delta.toFixed(2)}`).join(', ')}  (ref ${ref.map((n) => +n.toFixed(2)).join(',')} / ours ${ours.map((n) => +n.toFixed(2)).join(',')})`;
}

function compareStyle(label: string, ref: Style | undefined, ours: Style | undefined): string | undefined {
  if (!ref || !ours) return undefined;
  const diffs = Object.keys(ref).filter((name) => ref[name] !== ours[name]);
  return diffs.length === 0 ? undefined : `${label}: ${diffs.map((name) => `${name} ref ${ref[name]} / ours ${ours[name]}`).join('; ')}`;
}

let failed = 0;
let boxesCompared = 0;
let stylesCompared = 0;
const failures: string[] = [];
for (const c of measured) {
  const [index, id] = c.id.split('|') as [string, string];
  const result = results[index];
  if (!result || result.error || !result.ref || !result.ours) {
    failed++;
    failures.push(`✗ ${id}\n    harness: ${result?.error ?? 'no measurement'}`);
    continue;
  }
  const problems: string[] = [];
  result.ref.cards.forEach((card, i) => {
    boxesCompared++;
    const problem = compare(`bubble[${i}]`, card, result.ours?.cards[i]);
    if (problem) problems.push(problem);
  });
  const note = (problem: string | undefined) => {
    if (problem) problems.push(problem);
  };
  result.ref.cardStyles.forEach((style, i) => {
    stylesCompared++;
    note(compareStyle(`bubble[${i}]`, style, result.ours?.cardStyles[i]));
  });
  for (const [path, box] of Object.entries(result.ref.boxes)) {
    boxesCompared++;
    stylesCompared++;
    note(compare(path, box, result.ours.boxes[path]));
    note(compareStyle(path, result.ref.styles[path], result.ours.styles[path]));
  }
  const lists: [string, Landmark[], Landmark[] | undefined][] = [['block', result.ref.blocks, result.ours.blocks]];
  for (const [name, list] of Object.entries(result.ref.landmarks)) lists.push([name, list, result.ours.landmarks[name]]);
  for (const [name, refList, ourList] of lists) {
    // A wrapped text is one paragraph here and one per line in the reference; its outer box is compared above.
    if (name === 'paragraph' && refList.length !== ourList?.length) continue;
    if (refList.length !== (ourList?.length ?? 0)) {
      problems.push(`${name}: ${refList.length} in the reference, ${ourList?.length ?? 0} in ours`);
      continue;
    }
    refList.forEach((landmark, i) => {
      boxesCompared++;
      stylesCompared++;
      note(compare(`${name}[${i}]`, landmark.box, ourList?.[i]?.box));
      note(compareStyle(`${name}[${i}]`, landmark.style, ourList?.[i]?.style));
    });
  }
  if (problems.length > 0) {
    failed++;
    failures.push(`✗ ${id}\n    ${problems.slice(0, args.verbose ? 50 : 4).join('\n    ')}${problems.length > 4 && !args.verbose ? `\n    … ${problems.length - 4} more` : ''}`);
  }
}

// Second, cheaper comparison: does validate() agree with what LINE answered for each probe?
const disagreements: string[] = [];
let judged = 0;
for (const c of selected) {
  if (c.status === undefined) continue;
  judged++;
  const errors = validate(c.container).filter((issue) => issue.severity === 'error');
  const accepted = c.status === 200;
  if (accepted && errors.length > 0) disagreements.push(`LINE accepted, validate() rejected: ${c.id} — ${errors[0]?.message}`);
  if (!accepted && errors.length === 0) disagreements.push(`LINE rejected (${c.status}), validate() found nothing: ${c.id}`);
}

for (const failure of failures) console.log(failure);
for (const skip of skipped) console.log(`- skipped ${skip.id}: ${skip.reason}`);
console.log(`\nlayout: ${measured.length - failed}/${measured.length} cases match within ${tolerance}px (${boxesCompared} boxes and ${stylesCompared} computed styles compared, ${skipped.length} skipped)`);
console.log(`validation: ${judged - disagreements.length}/${judged} probes agree with LINE's recorded verdict`);
for (const line of disagreements) console.log(`  ${line}`);
process.exit(failed > 0 ? 1 : 0);
