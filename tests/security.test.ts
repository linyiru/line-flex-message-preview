// A message is untrusted input (in a back office it is written by tenants), so
// nothing in it may reach the page as markup, script, CSS or a non-https URL.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMPONENT_RULES } from '../src/validate.ts';
import { profiles, renderDocument, renderToString, stylesheetFor } from '../src/index.ts';

const BREAKOUT = '"><script>pwn()</script>';
const PAYLOADS = [
  BREAKOUT,
  '0"><meta http-equiv="refresh" content="0;url=https://evil.example"><div class="',
  "0');background:url('https://evil.example",
  '0;}</style><script>pwn()</script><style>',
  '#000;} </style><script>pwn()</script><style>',
  '1px;background:url(https://evil.example)',
  '0 onerror=pwn()',
  'javascript:pwn()',
  'constructor',
  '__proto__',
];

/**
 * Checks the three places input could do harm, each on its own terms:
 * the URLs that will be fetched, the CSS generated from values, and the tags
 * and attributes around them.
 */
function assertInert(html: string, context: string): void {
  // 1. Fetched URLs: https only, and nothing that could end the attribute.
  const withoutUrls = html.replace(/ src="([^"]*)"/g, (_, url: string) => {
    assert.match(url, /^https:\/\/[^\s<>"]+$/, `${context}: src ${url}`);
    return '';
  });

  // 2. Generated CSS: after the fixed stylesheet, only `.sN{property:value!important;}` rules whose
  //    values hold nothing but numbers, units, colours and the few functions the renderer writes.
  const withoutCss = withoutUrls.replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (_, css: string) => {
    let generated = css;
    for (const profile of Object.values(profiles)) generated = generated.replace(stylesheetFor(profile), '');
    assert.match(
      generated.trim(),
      /^(html,body\{margin:0\}body\{background:[#a-z0-9]+;padding:\d+px\})?(\.s\d+\{([a-z-]+:[a-z0-9 .,%#()/-]+!important;)+\})*$/,
      `${context}: generated css ${generated.slice(0, 300)}`,
    );
    assert.doesNotMatch(generated, /url\(|@import|expression|evil/i, context);
    return '<style></style>';
  });

  // 3. What is left once text nodes are removed: tags and attributes.
  const markup = withoutCss.replace(/>[^<]*</g, '><');
  assert.doesNotMatch(markup, /<script|<meta http-equiv|<link|<iframe|<object|<a\b|href|onerror|onload|javascript:|evil\.example|pwn\(/i, context);
  assert.doesNotMatch(markup, / style="/, context);
  const tags = new Set([...markup.matchAll(/<([a-z-]+)/g)].map((m) => m[1]));
  for (const tag of tags) {
    assert.ok(['html', 'head', 'meta', 'style', 'body', 'flex-message', 'template', 'div', 'p', 'span', 'br', 'img'].includes(tag as string), `${context}: <${tag}>`);
  }
}

test('a hostile bubble stays inert', () => {
  const evil = {
    type: 'bubble',
    size: 'constructor',
    direction: BREAKOUT,
    styles: { body: { backgroundColor: PAYLOADS[4], separator: true, separatorColor: BREAKOUT }, [BREAKOUT]: {} },
    header: { type: 'box', layout: BREAKOUT, contents: [{ type: BREAKOUT }] },
    body: {
      type: 'box',
      layout: 'vertical',
      margin: 'constructor',
      spacing: `3px${BREAKOUT}`,
      paddingAll: `1px${BREAKOUT}`,
      cornerRadius: BREAKOUT,
      borderWidth: BREAKOUT,
      borderColor: BREAKOUT,
      offsetTop: BREAKOUT,
      justifyContent: BREAKOUT,
      alignItems: BREAKOUT,
      contents: [
        {
          type: 'text',
          text: '<img src=x onerror=pwn()>',
          color: PAYLOADS[4],
          size: `1px;${BREAKOUT}`,
          maxLines: `1;${BREAKOUT}`,
          lineSpacing: BREAKOUT,
          flex: `1;${BREAKOUT}`,
          wrap: true,
          contents: [{ type: 'span', text: '</p><script>pwn()</script>', size: BREAKOUT, color: BREAKOUT }],
        },
        { type: 'image', url: `https://x.example/a.png');"><img src=x onerror=pwn()>`, size: `9px${BREAKOUT}`, aspectRatio: BREAKOUT, backgroundColor: BREAKOUT },
        { type: 'image', url: 'javascript:pwn()' },
        { type: 'image', url: 'http://127.0.0.1:9222/json' },
        { type: 'box', layout: 'baseline', contents: [{ type: 'icon', url: `https://x.example/i.png'); x:url('https://evil.example`, size: BREAKOUT, aspectRatio: '1:0' }] },
        { type: 'button', style: 'primary', color: BREAKOUT, action: { type: 'uri', label: '<script>pwn()</script>', uri: 'javascript:pwn()' } },
        {
          type: 'box',
          layout: 'vertical',
          contents: [],
          width: BREAKOUT,
          height: BREAKOUT,
          maxWidth: BREAKOUT,
          maxHeight: BREAKOUT,
          background: { type: 'linearGradient', angle: "0deg);background:url('https://evil.example", startColor: '#000000', endColor: '#ffffff' },
        },
      ],
    },
  };
  for (const profile of ['ios', 'simulator']) {
    for (const annotate of [false, true]) {
      assertInert(renderDocument(evil, { profile, annotate }), `profile=${profile} annotate=${annotate}`);
    }
  }
});

test('a hostile image URL is percent-encoded, not dropped into markup', () => {
  const html = renderToString({ type: 'bubble', hero: { type: 'image', url: 'https://x.example/a.png?q="><script>pwn()</script>' } });
  assert.match(html, /src="https:\/\/x\.example\/a\.png\?q=%22%3E%3Cscript%3Epwn\(\)%3C\/script%3E"/);
  assertInert(html, 'encoded url');
});

test('escaped text still shows as text', () => {
  const html = renderToString({
    type: 'bubble',
    body: {
      type: 'box',
      layout: 'vertical',
      contents: [
        { type: 'text', text: '<img src=x onerror=pwn()>' },
        { type: 'button', action: { type: 'uri', label: '<script>pwn()</script>', uri: 'https://example.com' } },
      ],
    },
  });
  assert.match(html, /<p>&lt;img src=x onerror=pwn\(\)&gt;<\/p>/);
  assert.match(html, /<div class="label">&lt;script&gt;pwn\(\)&lt;\/script&gt;<\/div>/);
});

test('no property of any component can inject markup or CSS', () => {
  const wrap: Record<string, (node: Record<string, unknown>) => unknown> = {
    span: (node) => ({ type: 'text', contents: [node] }),
    icon: (node) => ({ type: 'box', layout: 'baseline', contents: [node] }),
  };
  let rendered = 0;
  for (const [type, rules] of Object.entries(COMPONENT_RULES)) {
    for (const property of Object.keys(rules)) {
      if (property === 'type') continue;
      for (const payload of PAYLOADS) {
        const base: Record<string, unknown> = { type, layout: 'vertical', contents: [], text: 't', url: 'https://x.example/a.png', action: { type: 'uri', label: 'l', uri: 'https://x.example' } };
        const node = { ...base, [property]: payload };
        const child = wrap[type]?.(node) ?? node;
        for (const parentLayout of ['vertical', 'horizontal']) {
          const container = type === 'video'
            ? { type: 'bubble', hero: { ...node, altContent: property === 'altContent' ? payload : { type: 'image', url: 'https://x.example/a.png' } } }
            : { type: 'bubble', body: { type: 'box', layout: parentLayout, spacing: payload, contents: [{ type: 'text', text: 'first' }, child] } };
          assertInert(renderToString(container, { annotate: true }), `${type}.${property} = ${payload}`);
          rendered++;
        }
      }
    }
  }
  assert.ok(rendered > 1000, `rendered ${rendered}`);
});

test('tag name and nonce options cannot inject markup', () => {
  const html = renderToString({ type: 'bubble' }, { tagName: 'x-a><script>pwn()</script>', nonce: BREAKOUT, profile: BREAKOUT });
  assert.match(html, /^<flex-message profile="ios">/);
  assertInert(html.replace(/nonce="[^"]*"/, ''), 'options');
});
