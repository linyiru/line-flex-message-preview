import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { renderDocument, renderToString, simulatorProfile } from '../src/index.ts';

const fixture = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

const bubble = (...contents: unknown[]) => ({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents } });

/** The declarations of the generated class that `html` gives the first element matching `marker`. */
function declarations(html: string, marker: RegExp): string {
  const element = marker.exec(html);
  assert.ok(element, `no element matches ${marker}`);
  const name = /\bs\d+\b/.exec(element[0])?.[0];
  if (!name) return '';
  return new RegExp(`\\.${name}\\{([^}]*)\\}`).exec(html)?.[1] ?? '';
}

test('output is a custom element holding a declarative shadow root', async () => {
  const html = renderToString(await fixture('order-confirmation'));
  assert.match(html, /^<flex-message profile="ios"><template shadowrootmode="open"><style>/);
  assert.match(html, /<\/template><\/flex-message>$/);
  assert.doesNotMatch(html, / style="/, 'no inline style attributes, so a nonce-only CSP is enough');
});

test('accepts a flex message or a bare container', async () => {
  const message = (await fixture('order-confirmation')) as { contents: unknown };
  assert.equal(renderToString(message), renderToString(message.contents));
});

test('text content is shown and escaped', () => {
  const html = renderToString(bubble({ type: 'text', text: 'a < b & "c"' }));
  assert.match(html, /<p>a &lt; b &amp; "c"<\/p>/);
});

test('a line break in unwrapped text is a space on a phone and a new line in the Simulator; wrapped text breaks', () => {
  assert.match(renderToString(bubble({ type: 'text', text: 'one\ntwo' })), /<p>one two<\/p>/);
  assert.match(renderToString(bubble({ type: 'text', text: 'one\ntwo' }), { profile: 'simulator' }), /<p>one<\/p><p>two<\/p>/);
  assert.match(renderToString(bubble({ type: 'text', text: 'one\ntwo', wrap: true })), /<p>one<br>two<\/p>/);
  assert.match(renderToString(bubble({ type: 'text', text: 'one\n', wrap: true })), /<p>one<br>​<\/p>/);
});

test('spans replace the text of their component', () => {
  const html = renderToString(bubble({ type: 'text', text: 'ignored', contents: [{ type: 'span', text: 'shown', weight: 'bold' }] }));
  assert.doesNotMatch(html, /ignored/);
  assert.match(html, /<span class="span s\d+">shown<\/span>/);
});

test('maxLines and lineSpacing apply on the ios profile only', () => {
  const node = bubble({ type: 'text', text: 'long', wrap: true, maxLines: 2, lineSpacing: '6px' });
  const ios = renderToString(node);
  assert.match(ios, /<p class="clamp s\d+">/);
  assert.match(declarations(ios, /<p class="clamp[^"]*"/), /-webkit-line-clamp:2!important;--ls:6px!important;margin-block:-3px!important;/);
  const simulator = renderToString(node, { profile: 'simulator' });
  assert.match(simulator, /<p>long<\/p>/);
});

test('maxLines 1 cuts the text off like unwrapped text, unless it holds a line break', () => {
  const one = renderToString(bubble({ type: 'text', text: 'long', wrap: true, maxLines: 1 }));
  assert.match(one, /<div class="c text"><p>long<\/p>/, 'neither wrapped nor clamped');
  const broken = renderToString(bubble({ type: 'text', text: 'one\ntwo', wrap: true, maxLines: 1 }));
  assert.match(broken, /<div class="c text wrap"><p class="clamp s\d+">one<br>two<\/p>/);
  assert.match(renderToString(bubble({ type: 'text', text: 'long', wrap: true, maxLines: 1 }), { profile: 'simulator' }), /<div class="c text wrap">/);
});

test('the ios profile has the line height, text rounding and separator of a phone', () => {
  const ios = renderToString(bubble({ type: 'text', text: 'a' }));
  assert.match(ios, /\.text p, \.span \{ line-height: calc\(1\.1934em \+ var\(--ls, 0px\)\); \}/);
  assert.match(ios, /\.text \{ padding-bottom: 0\.37px; \}/);
  assert.match(ios, /\.sep \{[^}]*height: 0\.5px;/);
  const simulator = renderToString(bubble({ type: 'text', text: 'a' }), { profile: 'simulator' });
  assert.match(simulator, /\.text p, \.span \{ line-height: 1\.4; \}/);
  assert.doesNotMatch(simulator, /\.text \{ padding-bottom/);
  assert.doesNotMatch(simulator, /\.sep \{[^}]*height:/);
});

test('a carousel bubble is 80% of the width between the gaps on a phone, of the whole width in the Simulator', () => {
  const carousel = { type: 'carousel', contents: [bubble({ type: 'text', text: 'a' }), bubble({ type: 'text', text: 'b' })] };
  const ios = renderToString(carousel);
  assert.match(declarations(ios, /<div class="bubble[^"]*"/), /width:calc\(80% - 12\.8px\)!important;margin-inline-start:8px!important;/);
  const simulator = renderToString(carousel, { profile: 'simulator' });
  assert.match(declarations(simulator, /<div class="bubble[^"]*"/), /width:80%!important;margin-inline-start:7px!important;/);
});

test('keywords resolve through the profile; px and % pass through re-serialised', () => {
  const html = renderToString(
    bubble(
      { type: 'text', text: 'a', size: 'xl', margin: 'lg' },
      { type: 'box', layout: 'horizontal', contents: [], paddingAll: '12.5px', width: '50%', cornerRadius: 'md', borderWidth: 'light', borderColor: '#FF0000' },
    ),
  );
  assert.equal(declarations(html, /<div class="c text[^"]*"/), 'margin-block-start:12px!important;font-size:22px!important;');
  const box = declarations(html, /<div class="c box h[^"]*"/);
  for (const part of ['padding-block-start:12.5px', 'width:50%', 'border-radius:8px', 'border-width:0.5px', 'border-color:#ff0000']) {
    assert.ok(box.includes(`${part}!important;`), `${part} in ${box}`);
  }
});

test('spacing goes to every child after the first, unless the child has its own margin', () => {
  const html = renderToString({
    type: 'bubble',
    body: {
      type: 'box',
      layout: 'horizontal',
      spacing: 'md',
      contents: [
        { type: 'text', text: 'a' },
        { type: 'text', text: 'b' },
        { type: 'text', text: 'c', margin: 'none' },
      ],
    },
  });
  const classes = [...html.matchAll(/<div class="c text( s\d+)?"><p>(\w)<\/p>/g)].map((m) => [m[2], m[1]?.trim()]);
  assert.equal(classes[0]?.[1], undefined, 'first child has no margin');
  assert.match(html, new RegExp(`\\.${classes[1]?.[1]}\\{margin-inline-start:8px!important;\\}`));
  assert.match(html, new RegExp(`\\.${classes[2]?.[1]}\\{margin-inline-start:0px!important;\\}`));
});

test('a block gives its root box the default padding of the bubble size', () => {
  const body = { type: 'box', layout: 'vertical', contents: [] };
  const mega = renderToString({ type: 'bubble', body });
  assert.ok(declarations(mega, /<div class="c box v[^"]*"/).includes('padding-block-start:19px!important;padding-inline-end:20px!important;padding-block-end:20px!important;padding-inline-start:20px!important;'));
  const kiloWithFooter = renderToString({ type: 'bubble', size: 'kilo', body, footer: body });
  assert.ok(declarations(kiloWithFooter, /<div class="c box v[^"]*"/).includes('padding-block-end:17px!important;'));
  const overridden = renderToString({ type: 'bubble', body: { ...body, paddingAll: 'none', paddingTop: '5px' } });
  assert.ok(declarations(overridden, /<div class="c box v[^"]*"/).includes('padding-block-start:5px!important;padding-inline-end:0px!important;'));
});

test('bubble size sets the width limit; rtl sets the direction', () => {
  const html = renderToString({ type: 'bubble', size: 'kilo', direction: 'rtl', body: { type: 'box', layout: 'vertical', contents: [] } });
  assert.equal(declarations(html, /<div class="bubble[^"]*"/), `max-width:${simulatorProfile.bubble.kilo.maxWidth}px!important;`);
  assert.match(html, /<div class="card[^"]*" dir="rtl">/);
});

test('images are only loaded from https, without a referrer', () => {
  const ok = renderToString(bubble({ type: 'image', url: 'https://example.com/a.png', aspectRatio: '20:13', aspectMode: 'cover' }));
  assert.match(ok, /<img class="cover" src="https:\/\/example\.com\/a\.png" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable="false">/);
  assert.ok(declarations(ok, /<div class="frame[^"]*"/).includes('aspect-ratio:20 / 13!important;'));
  for (const url of ['http://example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//example.com/a.png', 'https://user:pw@example.com/a.png']) {
    assert.doesNotMatch(renderToString(bubble({ type: 'image', url })), /<img/, url);
  }
});

test('buttons show their label and never carry a link', () => {
  const html = renderToString(bubble({ type: 'button', style: 'primary', color: '#2F6FED', action: { type: 'uri', label: 'Open', uri: 'https://example.com' } }));
  assert.match(html, /<div class="btn primary s\d+"><div class="label">Open<\/div><\/div>/);
  assert.doesNotMatch(html, /href|example\.com/);
});

test('a spacer is a fixed gap along its parent, md by default, and takes no keyword spacing itself', () => {
  const message = {
    type: 'bubble',
    body: { type: 'box', layout: 'vertical', spacing: 'xl', contents: [{ type: 'spacer', size: 'lg' }, { type: 'text', text: 'b' }, { type: 'text', text: 'c' }, { type: 'spacer' }] },
  };
  const html = renderToString(message);
  assert.equal(declarations(html, /<div class="c spacer[^"]*"/), 'flex:none!important;width:1px!important;height:12px!important;');
  assert.equal(declarations(html, /<div class="c text[^"]*"><p>b/), 'margin-block-start:16px!important;', 'on a phone, spacing applies after a spacer');
  assert.equal(declarations(html, /<div class="c text[^"]*"><p>c/), 'margin-block-start:16px!important;');
  assert.match(html, /<div class="c spacer s\d+"><\/div><\/div><\/div>/);
  assert.equal(declarations(html, /<div class="c spacer[^"]*"><\/div><\/div><\/div>/), 'flex:none!important;width:1px!important;height:8px!important;', 'no spacing before a spacer');
  const simulator = renderToString(message, { profile: 'simulator' });
  assert.match(simulator, /<div class="c text"><p>b<\/p>/, 'in the Simulator, no spacing right after a spacer');
  const row = renderToString({ type: 'bubble', body: { type: 'box', layout: 'horizontal', contents: [{ type: 'spacer' }] } });
  assert.equal(declarations(row, /<div class="c spacer[^"]*"/), 'flex:none!important;width:8px!important;height:1px!important;');
});

test('an icon is a box sitting on the baseline on a phone, and part of a line of text in the Simulator', () => {
  const message = { type: 'bubble', body: { type: 'box', layout: 'baseline', contents: [{ type: 'icon', url: 'https://example.com/a.png', size: 'xl', aspectRatio: '2:1' }, { type: 'text', text: 'a' }] } };
  const ios = renderToString(message);
  assert.match(ios, /\.ico \{ display: block; height: 1em; object-fit: contain; \}/);
  assert.equal(declarations(ios, /<div class="c icon[^"]*"/), 'flex:none!important;font-size:22px!important;');
  assert.equal(declarations(ios, /<img class="ico[^"]*"/), 'width:2em!important;');
  assert.match(renderToString(message, { profile: 'simulator' }), /\.ico \{ display: inline-block; height: 1em; vertical-align: baseline; object-fit: contain; \}/);
});

test('a frame draws the chat around the message: the screen, and the sender beside a bubble', () => {
  const message = bubble({ type: 'text', text: 'a' });
  assert.equal(renderToString(message, { frame: false }), renderToString(message), 'no frame unless asked for');
  const framed = renderToString(message, { frame: 390 });
  assert.match(framed, /^<flex-message profile="ios" frame="390">/);
  assert.match(framed, /<div class="root"><div class="screen s\d+"><div class="sender s\d+"><\/div><div class="bubble s\d+">/);
  assert.equal(declarations(framed, /<div class="screen[^"]*"/), 'width:390px!important;padding-block:12px!important;');
  assert.equal(declarations(framed, /<div class="sender[^"]*"/), 'width:30px!important;height:30px!important;margin-inline:8px 6px!important;');
  assert.equal(declarations(framed, /<div class="bubble[^"]*"/), 'max-width:300px!important;margin-block-start:4px!important;', 'the picture starts 4 px above the bubble');
  assert.match(framed, /\.screen \{[^}]*background: var\(--flex-message-chat-background, #1a1a1a\);/);

  const fluid = renderToString(message, { frame: true });
  assert.match(fluid, /^<flex-message profile="ios" frame="">/);
  assert.equal(declarations(fluid, /<div class="screen[^"]*"/), 'padding-block:12px!important;', 'as wide as the element');
  for (const bad of [0, -1, Infinity, NaN, 5000]) assert.equal(declarations(renderToString(message, { frame: bad }), /<div class="screen[^"]*"/), 'padding-block:12px!important;', String(bad));
});

test('a giga bubble and a carousel have no sender beside them in a frame', () => {
  const giga = renderToString({ ...bubble({ type: 'text', text: 'a' }), size: 'giga' }, { frame: 390 });
  assert.match(giga, /<div class="screen s\d+"><div class="bubble s\d+">/);
  assert.doesNotMatch(giga, /class="sender/);
  const carousel = renderToString({ type: 'carousel', contents: [bubble({ type: 'text', text: 'a' })] }, { frame: 390 });
  assert.match(carousel, /<div class="screen s\d+"><div class="carousel">/);
  assert.doesNotMatch(carousel, /class="sender/);
  assert.match(renderToString({}, { frame: 390 }), /<div class="root"><\/div>/, 'nothing to frame');
});

test('annotate marks every component with its JSON Pointer', () => {
  const html = renderToString(bubble({ type: 'text', text: 'a' }, { type: 'separator' }), { annotate: true });
  for (const path of ['', '/body', '/body/contents/0', '/body/contents/1']) assert.ok(html.includes(`data-path="${path}"`), path);
});

test('malformed input never throws and renders nothing', () => {
  for (const input of [null, undefined, 42, 'x', [], {}, { type: 'bubble', body: 'x' }, { type: 'carousel', contents: 'x' }, { type: 'flex' }]) {
    assert.doesNotThrow(() => renderToString(input));
  }
  assert.match(renderToString({}), /<div class="root"><\/div>/);
});

test('the nonce reaches every style element', () => {
  const html = renderDocument(bubble({ type: 'text', text: 'a' }), { nonce: 'abc123' });
  assert.equal(html.match(/<style nonce="abc123">/g)?.length, 2);
  assert.doesNotMatch(html, /<style>/);
});
