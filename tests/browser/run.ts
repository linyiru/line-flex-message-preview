// The custom element in a real browser: isolation from the page's CSS, and the
// element's behaviour (properties, attributes, events, upgrade).
//
//   pnpm build && node tests/browser/run.ts

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToString } from '../../src/index.ts';
import { root, runHarness } from './lib.ts';

const message = JSON.parse(await readFile(join(root, 'tests/fixtures/order-confirmation.json'), 'utf8'));
const kitchenSink = JSON.parse(await readFile(join(root, 'tests/fixtures/kitchen-sink.json'), 'utf8'));

// What a careless host page might do. The element itself is spared `display`, since a page is
// entitled to lay the host box out as it likes; everything else is aimed at the inside.
const HOSTILE_CSS = `
* { font-size: 31px !important; line-height: 3 !important; letter-spacing: 4px !important; word-spacing: 9px !important;
    text-transform: uppercase !important; text-align: right !important; text-indent: 20px !important; font-weight: 900 !important;
    font-style: italic !important; color: red !important; white-space: pre !important; font-family: serif !important;
    box-sizing: content-box !important; visibility: visible; }
*:not(flex-message):not(html):not(body):not(main) { margin: 7px !important; padding: 9px !important; border: 3px solid red !important;
    display: inline !important; position: static !important; width: 13px !important; float: left !important; }
div, p, span, img, br { background: lime !important; max-width: 5px !important; }
.root, .bubble, .card, .block, .c, .box, .text, .btn, .label, .frame, .sep { display: none !important; }
body { direction: rtl; }
`;

const page = (css: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}main{display:block;width:375px}${css}</style></head><body><main>${body}</main></body></html>`;
const live = (json: unknown) =>
  `<flex-message annotate><script type="application/json">${JSON.stringify(json).replace(/</g, '\\u003c')}</script></flex-message><script type="module" src="/dist/define.js"></script>`;

const pages = new Map<string, string>();
for (const [name, json] of [['order', message], ['sink', kitchenSink]] as const) {
  pages.set(`/${name}-plain-live.html`, page('', live(json)));
  pages.set(`/${name}-hostile-live.html`, page(HOSTILE_CSS, live(json)));
  pages.set(`/${name}-plain-static.html`, page('', renderToString(json, { annotate: true })));
  pages.set(`/${name}-hostile-static.html`, page(HOSTILE_CSS, renderToString(json, { annotate: true })));
}
pages.set('/static-then-upgrade.html', page('', `${renderToString(message, { annotate: true })}<script type="module" src="/dist/define.js"></script>`));
pages.set('/blank.html', page('', ''));

pages.set(
  '/harness.html',
  `<!doctype html><meta charset="utf-8"><body><pre id="result"></pre><script type="module">
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail: String(detail) });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function load(src) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:375px;height:2000px;border:0;display:block';
  document.body.append(frame);
  await new Promise((resolve) => { frame.onload = resolve; frame.src = src; });
  await frame.contentDocument.fonts.ready;
  await tick();
  return frame;
}
function boxes(frame) {
  const host = frame.contentDocument.querySelector('flex-message');
  // Relative to the bubble: where the page puts the host box is the page's business.
  const origin = host.shadowRoot.querySelector('.bubble').getBoundingClientRect();
  const out = {};
  for (const el of host.shadowRoot.querySelectorAll('.root *')) {
    const r = el.getBoundingClientRect();
    const cs = frame.contentWindow.getComputedStyle(el);
    const key = el.localName + '#' + Object.keys(out).length + (el.hasAttribute('data-path') ? ' ' + el.getAttribute('data-path') : '');
    out[key] = [r.x - origin.x, r.y - origin.y, r.width, r.height, cs.color, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.fontFamily,
      cs.lineHeight, cs.letterSpacing, cs.textTransform, cs.whiteSpace, cs.backgroundColor, cs.textAlign, cs.borderTopWidth, cs.display].join('|');
  }
  return out;
}
function same(a, b) {
  const keys = Object.keys(a);
  if (keys.length === 0 || keys.length !== Object.keys(b).length) return 'element count ' + keys.length + ' vs ' + Object.keys(b).length;
  for (const key of keys) if (a[key] !== b[key]) return key + ': ' + a[key] + ' vs ' + b[key];
  return '';
}

// --- Isolation: the page's CSS must not change anything inside.
for (const name of ['order', 'sink']) {
  const plain = boxes(await load('/' + name + '-plain-live.html'));
  for (const variant of ['hostile-live', 'plain-static', 'hostile-static']) {
    const diff = same(plain, boxes(await load('/' + name + '-' + variant + '.html')));
    check('isolation: ' + name + ' ' + variant + ' is identical to plain-live (' + Object.keys(plain).length + ' elements)', diff === '', diff);
  }
}

// --- Behaviour.
const frame = await load('/blank.html');
const win = frame.contentWindow;
const doc = frame.contentDocument;
const bubble = (text) => ({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [
  { type: 'text', text, wrap: true },
  { type: 'button', action: { type: 'uri', label: 'Go', uri: 'https://example.com/' } },
] } });
const textOf = (el) => el.shadowRoot.querySelector('p')?.textContent;

// A property set before the element is defined survives the upgrade.
const early = doc.createElement('flex-message');
early.message = bubble('early');
doc.querySelector('main').append(early);
check('not defined yet', !win.customElements.get('flex-message'));
const mod = await win.eval("import('/dist/define.js')");
await tick();
check('property set before upgrade renders', textOf(early) === 'early', textOf(early));
check('element module exports the class', early instanceof mod.FlexMessageElement);

// Setting the property re-renders, once, and reports issues.
let renders = 0;
let lastIssues;
early.addEventListener('flex-message-render', (event) => { renders++; lastIssues = event.detail.issues; });
early.message = bubble('second');
early.message = bubble('third');
await tick();
check('re-renders on property change', textOf(early) === 'third', textOf(early));
check('coalesces changes into one render', renders === 1, renders);
check('valid message reports no issues', Array.isArray(lastIssues) && lastIssues.length === 0, JSON.stringify(lastIssues));

// A JSON string works too; issues are reported with paths.
early.message = JSON.stringify({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'x', colour: 'red' }] } });
await tick();
check('accepts a JSON string', textOf(early) === 'x', textOf(early));
check('reports issues', early.issues.length === 1 && early.issues[0].path === '/body/contents/0/colour', JSON.stringify(early.issues));

// Invalid JSON shows the error part instead of a blank.
early.message = '{ nope';
await tick();
const errorPart = early.shadowRoot.querySelector('[part="error"]');
check('invalid JSON shows an error part', errorPart && early.issues[0].code === 'invalid-json', early.shadowRoot.innerHTML.slice(0, 200));

// Declarative source: a child script, re-read when it changes; null goes back to it.
const declared = doc.createElement('flex-message');
declared.innerHTML = '<script type="application/json">' + JSON.stringify(bubble('declared')) + '</' + 'script>';
doc.querySelector('main').append(declared);
await tick();
check('renders from a child script', textOf(declared) === 'declared', textOf(declared));
declared.querySelector('script').textContent = JSON.stringify(bubble('edited'));
await tick(); await tick();
check('re-renders when the child script changes', textOf(declared) === 'edited', textOf(declared));
declared.message = bubble('property');
await tick();
check('property wins over the child script', textOf(declared) === 'property', textOf(declared));
declared.message = null;
await tick();
check('null falls back to the child script', textOf(declared) === 'edited', textOf(declared));

// Attributes.
const long = { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', wrap: true, maxLines: 2, text: 'word '.repeat(80) }] } };
declared.message = long;
await tick();
const iosHeight = declared.getBoundingClientRect().height;
declared.setAttribute('profile', 'simulator');
await tick();
const simulatorHeight = declared.getBoundingClientRect().height;
check('profile attribute switches metrics (maxLines only on ios)', iosHeight > 0 && simulatorHeight > iosHeight * 2, iosHeight + ' vs ' + simulatorHeight);
check('annotate is off by default', !declared.shadowRoot.querySelector('[data-path]'));
declared.setAttribute('annotate', '');
await tick();
check('annotate attribute adds data-path', !!declared.shadowRoot.querySelector('[data-path="/body/contents/0"]'));
check('no frame by default', !declared.shadowRoot.querySelector('.screen'));
// The page is 375 px wide; a wider screen would stop at that.
declared.setAttribute('frame', '360');
await tick();
const screenBox = declared.shadowRoot.querySelector('.screen').getBoundingClientRect();
const senderBox = declared.shadowRoot.querySelector('.sender').getBoundingClientRect();
const framedBubble = declared.shadowRoot.querySelector('.bubble').getBoundingClientRect();
check(
  'frame attribute draws a screen of that width, the sender, and the bubble 44 px in',
  screenBox.width === 360 && senderBox.width === 30 && senderBox.left - screenBox.left === 8 && framedBubble.left - screenBox.left === 44 && framedBubble.top - senderBox.top === 4,
  JSON.stringify([screenBox.width, senderBox.width, senderBox.left - screenBox.left, framedBubble.left - screenBox.left, framedBubble.top - senderBox.top]),
);
declared.removeAttribute('frame');
await tick();
check('removing the frame attribute removes the frame', !declared.shadowRoot.querySelector('.screen'));

// One stylesheet object per profile, shared by every instance.
early.message = bubble('shared');
declared.removeAttribute('profile');
await tick();
check('instances share one constructed stylesheet', early.shadowRoot.adoptedStyleSheets.length === 1 && early.shadowRoot.adoptedStyleSheets[0] === declared.shadowRoot.adoptedStyleSheets[0]);
check('no style element when adoptedStyleSheets is available', !early.shadowRoot.querySelector('style'));

// Actions are reported, never followed.
let action;
doc.addEventListener('flex-message-action', (event) => { action = event.detail; });
const href = win.location.href;
early.shadowRoot.querySelector('.label').click();
await tick();
check('tap dispatches flex-message-action (bubbling, composed)', action?.action?.uri === 'https://example.com/' && action.path === '/body/contents/1', JSON.stringify(action));
check('tap does not navigate', win.location.href === href && !early.shadowRoot.querySelector('a, [href]'));
action = undefined;
early.shadowRoot.querySelector('p').click();
await tick();
check('tap on a component without an action reports nothing', action === undefined);

// An image that fails to load keeps its box but shows nothing.
early.message = { type: 'bubble', hero: { type: 'image', url: 'https://example.invalid/missing.png', size: 'full' } };
await tick();
const broken = early.shadowRoot.querySelector('img');
await new Promise((resolve) => { if (broken.complete) resolve(); else broken.addEventListener('error', resolve, { once: true }); });
await tick();
check('a failed image is hidden, its frame kept', broken.style.visibility === 'hidden' && early.shadowRoot.querySelector('.frame').getBoundingClientRect().height === 300, broken.style.visibility);

// Server-rendered markup is kept when the element upgrades with nothing to render.
const upgraded = await load('/static-then-upgrade.html');
const host = upgraded.contentDocument.querySelector('flex-message');
await upgraded.contentWindow.customElements.whenDefined('flex-message');
await tick();
check('declarative shadow root survives the upgrade', host.shadowRoot.querySelector('[data-path="/body"]') && host.shadowRoot.querySelector('style'), host.shadowRoot.innerHTML.slice(0, 120));
host.message = bubble('hydrated');
await tick();
check('and is replaced once a message is set', textOf(host) === 'hydrated' && !host.shadowRoot.querySelector('style'), textOf(host));

document.getElementById('result').textContent = JSON.stringify(results);
</script></body>`,
);

const results = await runHarness<{ name: string; ok: boolean; detail: string }[]>(pages);
for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${result.name}${result.ok || !result.detail ? '' : `\n       ${result.detail}`}`);
const failed = results.filter((result) => !result.ok).length;
console.log(`\nbrowser: ${results.length - failed}/${results.length} checks passed`);
process.exit(failed > 0 || results.length === 0 ? 1 : 0);
