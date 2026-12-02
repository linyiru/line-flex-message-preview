import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { validate, type Issue } from '../src/index.ts';

const body = (...contents: unknown[]) => ({ type: 'bubble', body: { type: 'box', layout: 'vertical', contents } });
const codes = (issues: Issue[]) => issues.map((issue) => `${issue.severity}:${issue.code}@${issue.path}`);

test('every fixture is free of errors', async () => {
  const dir = new URL('./fixtures/', import.meta.url);
  const files = (await readdir(dir)).filter((file) => file.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const errors = validate(await readFile(new URL(file, dir), 'utf8')).filter((issue) => issue.severity === 'error');
    assert.deepEqual(errors, [], file);
  }
});

test('a flex message needs altText; paths are relative to the input', () => {
  assert.deepEqual(codes(validate({ type: 'flex', contents: body() })), ['error:missing-property@']);
  assert.deepEqual(codes(validate({ type: 'flex', altText: 'a', contents: body({ type: 'text' }) })), ['error:missing-property@/contents/body/contents/0']);
});

test('altText must hold something visible, in at most 1500 UTF-16 code units', () => {
  const message = (altText: unknown) => ({ type: 'flex', altText, contents: body({ type: 'text', text: 'a' }) });
  assert.deepEqual(validate(message('😀'.repeat(750))), []);
  assert.deepEqual(codes(validate(message('😀'.repeat(751)))), ['error:invalid-value@/altText']);
  assert.deepEqual(codes(validate(message(''))), ['error:invalid-value@/altText']);
  assert.deepEqual(codes(validate(message(' \n\u3000\u200b'))), ['error:invalid-value@/altText']);
  assert.deepEqual(codes(validate(message(null))), ['error:missing-property@']);
  assert.deepEqual(codes(validate(message(5))), ['warning:invalid-value@/altText'], 'LINE takes a number');
  assert.deepEqual(codes(validate(message({}))), ['error:invalid-value@/altText']);
});

test('a JSON string is parsed first', () => {
  assert.deepEqual(validate(JSON.stringify(body({ type: 'text', text: 'a' }))), []);
  assert.deepEqual(codes(validate('{ nope')), ['error:invalid-json@']);
});

test('the container must be a bubble or a carousel', () => {
  assert.deepEqual(codes(validate({ type: 'box' })), ['error:invalid-type@']);
  assert.deepEqual(codes(validate(null)), ['error:invalid-type@']);
  assert.deepEqual(codes(validate({ type: 'carousel', contents: [] })), ['error:missing-property@']);
  assert.deepEqual(codes(validate({ type: 'carousel', contents: [{ type: 'box' }] })), ['error:invalid-type@/contents/0']);
});

test('unknown properties are errors, as LINE answers "unknown field"', () => {
  assert.deepEqual(codes(validate(body({ type: 'box', layout: 'vertical', contents: [], gravity: 'top' }))), ['error:unknown-property@/body/contents/0/gravity']);
  assert.deepEqual(codes(validate({ ...body(), colour: 'red' })), ['error:unknown-property@/colour']);
});

test('required properties', () => {
  assert.deepEqual(codes(validate(body({ type: 'button' }))), ['error:missing-property@/body/contents/0']);
  assert.deepEqual(codes(validate(body({ type: 'image' }))), ['error:missing-property@/body/contents/0']);
  assert.deepEqual(codes(validate(body({ type: 'box' }))), ['error:missing-property@/body/contents/0', 'error:missing-property@/body/contents/0']);
  assert.deepEqual(codes(validate(body({ type: 'text', text: '' }))), ['error:invalid-value@/body/contents/0/text']);
  assert.deepEqual(validate(body({ type: 'text', contents: [{ type: 'span', text: 'a' }] })), []);
});

test('value shapes', () => {
  const bad = (node: Record<string, unknown>, property: string) => {
    assert.deepEqual(codes(validate(body(node))), [`error:invalid-value@/body/contents/0/${property}`], JSON.stringify(node));
  };
  const text = { type: 'text', text: 'a' };
  bad({ ...text, size: '12' }, 'size');
  bad({ ...text, size: '50%' }, 'size');
  bad({ ...text, color: 'red' }, 'color');
  bad({ ...text, color: '#fff' }, 'color');
  bad({ ...text, margin: '-4px' }, 'margin');
  bad({ ...text, flex: -1 }, 'flex');
  bad({ ...text, flex: 1.5 }, 'flex');
  bad({ ...text, wrap: 'true' }, 'wrap');
  bad({ ...text, align: 'left' }, 'align');
  bad({ type: 'image', url: 'http://example.com/a.png' }, 'url');
  bad({ type: 'image', url: 'https://example.com/a.png', aspectRatio: '1:4' }, 'aspectRatio');
  bad({ type: 'image', url: 'https://example.com/a.png', aspectRatio: '16/9' }, 'aspectRatio');
  bad({ type: 'box', layout: 'diagonal', contents: [] }, 'layout');
  for (const ok of [
    { ...text, size: '12.5px', color: '#FFFFFFD9', margin: 'xxl', flex: 0, offsetTop: '-4px', offsetStart: '10%' },
    { type: 'image', url: 'https://example.com/a.png', size: '50%', aspectRatio: '1:3' },
    { type: 'box', layout: 'baseline', contents: [], paddingAll: '5%', borderWidth: 'semi-bold', width: '40%' },
  ]) {
    assert.deepEqual(validate(body(ok)), [], JSON.stringify(ok));
  }
});

test('placement rules', () => {
  const icon = { type: 'icon', url: 'https://example.com/i.png' };
  assert.deepEqual(codes(validate(body(icon))), ['error:misplaced-component@/body/contents/0']);
  assert.deepEqual(validate(body({ type: 'box', layout: 'baseline', contents: [icon] })), []);
  assert.deepEqual(codes(validate(body({ type: 'span', text: 'a' }))), ['error:misplaced-component@/body/contents/0']);
  assert.deepEqual(codes(validate(body({ type: 'text', contents: [{ type: 'text', text: 'a' }] }))), ['error:misplaced-component@/body/contents/0/contents/0']);
  assert.deepEqual(codes(validate({ type: 'bubble', body: { type: 'text', text: 'a' } })), ['error:invalid-type@/body']);
  assert.deepEqual(codes(validate(body({ type: 'carousel' }))), ['error:unknown-component@/body/contents/0']);
  assert.deepEqual(codes(validate({ type: 'bubble' })), ['error:missing-property@']);
  assert.deepEqual(codes(validate({ type: 'bubble', hero: { type: 'text', text: 'a' } })), ['error:invalid-type@/hero']);
});

test('a baseline box holds only icons, texts, fillers and spacers', () => {
  const baseline = (child: unknown) => body({ type: 'box', layout: 'baseline', contents: [child] });
  for (const child of [{ type: 'image', url: 'https://example.com/a.png' }, { type: 'separator' }, { type: 'box', layout: 'vertical', contents: [] }]) {
    assert.deepEqual(codes(validate(baseline(child))), ['error:misplaced-component@/body/contents/0/contents/0'], JSON.stringify(child));
  }
  assert.deepEqual(validate(baseline({ type: 'text', text: 'a' })), []);
});

test('carousel limits', () => {
  const bubble = (size?: string) => ({ ...body({ type: 'text', text: 'a' }), ...(size ? { size } : {}) });
  assert.deepEqual(validate({ type: 'carousel', contents: Array.from({ length: 12 }, () => bubble()) }), []);
  assert.deepEqual(codes(validate({ type: 'carousel', contents: Array.from({ length: 13 }, () => bubble()) })), ['error:invalid-value@/contents']);
  assert.deepEqual(codes(validate({ type: 'carousel', contents: [bubble('kilo'), bubble()] })), ['error:invalid-value@/contents']);
  assert.deepEqual(validate({ type: 'carousel', contents: [bubble('mega'), bubble()] }), []);
});

test('video: only as a hero, of a kilo, mega or giga bubble, and not in a carousel', () => {
  const video = { type: 'video', url: 'https://example.com/a.mp4', previewUrl: 'https://example.com/a.png', altContent: { type: 'image', url: 'https://example.com/a.png' } };
  const errors = (input: unknown) => codes(validate(input).filter((issue) => issue.severity === 'error'));
  assert.deepEqual(errors({ type: 'bubble', hero: video }), []);
  assert.deepEqual(errors({ type: 'bubble', size: 'nano', hero: video }), ['error:misplaced-component@/hero']);
  assert.deepEqual(errors({ type: 'carousel', contents: [{ type: 'bubble', hero: video }] }), ['error:misplaced-component@/contents/0/hero']);
  assert.deepEqual(errors(body(video)), ['error:misplaced-component@/body/contents/0']);
});

test('boxes nest at most 20 levels deep', () => {
  const nest = (depth: number): unknown => ({ type: 'box', layout: 'vertical', contents: depth > 1 ? [nest(depth - 1)] : [] });
  assert.deepEqual(validate({ type: 'bubble', body: nest(20) }), []);
  assert.deepEqual(validate({ type: 'bubble', body: nest(21) }).map((issue) => issue.code), ['too-deep']);
});

test('what LINE accepts but the preview does not draw is a warning', () => {
  const issues = validate(body({ type: 'text', text: 'a', adjustMode: 'shrink-to-fit', scaling: true }, { type: 'filler' }));
  assert.deepEqual(codes(issues), [
    'warning:not-rendered@/body/contents/0/adjustMode',
    'warning:not-rendered@/body/contents/0/scaling',
    'warning:deprecated@/body/contents/1',
  ]);
});

const A = '/body/contents/0/action';
const button = (action: unknown) => body({ type: 'button', action });
const tapped = (action: unknown) => body({ type: 'text', text: 'a', action });

test('an action is one of the five types LINE takes in a Flex message, with only its own properties', () => {
  assert.deepEqual(validate(tapped({ type: 'uri', uri: 'https://example.com/' })), []);
  assert.deepEqual(validate(tapped(null)), [], 'null is no action');
  assert.deepEqual(codes(validate(button(null))), [`error:invalid-value@${A}`], 'which a button needs');
  assert.deepEqual(codes(validate(tapped('uri'))), [`error:invalid-value@${A}`]);
  assert.deepEqual(codes(validate(tapped({ type: 'teleport' }))), [`error:invalid-value@${A}`]);
  assert.match(validate(tapped({ type: 'camera' }))[0]?.message ?? '', /camera action cannot be used in a Flex message/);
  assert.deepEqual(codes(validate(tapped({ type: 'constructor' }))), [`error:invalid-value@${A}`]);
  assert.deepEqual(codes(validate(tapped({ type: 'message', text: 'a', data: 'a' }))), [`error:unknown-property@${A}/data`]);
});

test('a label is needed on a button and a video, and is at most 40 characters', () => {
  assert.deepEqual(codes(validate(button({ type: 'uri', uri: 'https://example.com/' }))), [`error:missing-property@${A}`]);
  assert.deepEqual(codes(validate(button({ type: 'uri', uri: 'https://example.com/', label: '' }))), [`error:invalid-value@${A}/label`]);
  assert.deepEqual(validate(button({ type: 'uri', uri: 'https://example.com/', label: '😀'.repeat(40) })), [], 'an emoji is one character');
  assert.deepEqual(codes(validate(button({ type: 'uri', uri: 'https://example.com/', label: 'x'.repeat(41) }))), [`error:invalid-value@${A}/label`]);
  assert.deepEqual(codes(validate(button({ type: 'uri', uri: 'https://example.com/', label: 5 }))), [`warning:invalid-value@${A}/label`]);
  const video = (action: unknown) => ({ type: 'bubble', hero: { type: 'video', url: 'https://example.com/a.mp4', previewUrl: 'https://example.com/a.png', altContent: { type: 'image', url: 'https://example.com/a.png' }, action } });
  const errors = (input: unknown) => codes(validate(input).filter((issue) => issue.severity === 'error'));
  assert.deepEqual(errors(video({ type: 'uri', label: 'a', uri: 'https://example.com/' })), []);
  assert.deepEqual(errors(video({ type: 'uri', uri: 'https://example.com/' })), ['error:missing-property@/hero/action']);
  assert.deepEqual(errors(video({ type: 'message', label: 'a', text: 'a' })), ['error:invalid-value@/hero/action']);
});

test('the uri of an action: five schemes, ASCII, and nothing a URI cannot hold', () => {
  const uri = (value: unknown, extra: object = {}) => codes(validate(tapped({ type: 'uri', uri: value, ...extra })));
  for (const ok of ['https://example.com/?a=1&b=2#c', 'HTTP://example.com', 'line://nv/camera', 'tel:+886-900-000-000', 'mailto:a@example.com?subject=a%20b', 'https://example.com/%E6%B8%AC']) {
    assert.deepEqual(uri(ok), [], ok);
  }
  for (const bad of ['javascript:alert(1)', 'sms:0900', 'example.com', 'https://', 'tel:', 'https://example.com/a b', 'https://example.com/測', 'https://example.com/{a}', 'https://example.com/100%', 'https://example.com/#a#b', 'https://[::1]/', ' https://example.com/', 5]) {
    assert.deepEqual(uri(bad), [`error:invalid-value@${A}/uri`], String(bad));
  }
  assert.deepEqual(uri(undefined), [`error:missing-property@${A}`]);
  assert.deepEqual(uri('https://example.com/', { altUri: { desktop: 'https://example.com/測' } }), [], 'desktop may go beyond ASCII');
  assert.deepEqual(uri('https://example.com/', { altUri: { desktop: 'line://nv/camera' } }), [`error:invalid-value@${A}/altUri/desktop`]);
  assert.deepEqual(uri('https://example.com/', { altUri: { mobile: 'https://example.com/' } }), [`error:unknown-property@${A}/altUri/mobile`]);
});

test('message, postback and clipboard: what is required, and limits in characters or in UTF-16 code units', () => {
  const of = (action: unknown) => codes(validate(tapped(action)));
  assert.deepEqual(of({ type: 'message' }), [`error:missing-property@${A}`]);
  assert.deepEqual(of({ type: 'message', text: '😀'.repeat(300) }), [], 'text is counted in characters');
  assert.deepEqual(of({ type: 'message', text: 'x'.repeat(301) }), [`error:invalid-value@${A}/text`]);
  assert.deepEqual(of({ type: 'postback', data: '😀'.repeat(150) }), []);
  assert.deepEqual(of({ type: 'postback', data: '😀'.repeat(151) }), [`error:invalid-value@${A}/data`], 'data is counted in code units');
  assert.deepEqual(of({ type: 'postback', data: 5 }), [`warning:invalid-value@${A}/data`]);
  assert.deepEqual(of({ type: 'postback', data: 'a', text: 'a', displayText: 'a' }), [`error:invalid-value@${A}`]);
  assert.deepEqual(of({ type: 'postback', data: 'a', inputOption: 'fly' }), [`error:invalid-value@${A}/inputOption`]);
  assert.deepEqual(of({ type: 'postback', data: 'a', fillInText: '' }), [`error:invalid-value@${A}/fillInText`]);
  assert.deepEqual(of({ type: 'clipboard', clipboardText: '😀'.repeat(500) }), []);
  assert.deepEqual(of({ type: 'clipboard', clipboardText: '😀'.repeat(501) }), [`error:invalid-value@${A}/clipboardText`]);
});

test('datetimepicker: a mode, values in its format, and min, initial and max in order', () => {
  const of = (extra: object) => codes(validate(tapped({ type: 'datetimepicker', data: 'a', mode: 'date', ...extra })));
  assert.deepEqual(of({}), []);
  assert.deepEqual(of({ mode: undefined }), [`error:missing-property@${A}`]);
  assert.deepEqual(of({ mode: 'year' }), [`error:invalid-value@${A}/mode`]);
  assert.deepEqual(of({ initial: '2028-02-29', min: '1900-01-01', max: '2100-12-31' }), []);
  for (const bad of ['2026-02-29', '2026/12/02', '1899-12-31', '2101-01-01', '10:00', 5]) assert.deepEqual(of({ initial: bad }), [`error:invalid-value@${A}/initial`], String(bad));
  assert.deepEqual(of({ initial: '', min: null }), [], 'an empty string is read as not given');
  assert.deepEqual(of({ min: '2026-01-02', max: '2026-01-01' }), [`error:invalid-value@${A}`]);
  assert.deepEqual(of({ initial: '2026-01-03', max: '2026-01-02' }), [`error:invalid-value@${A}`]);
  assert.deepEqual(of({ mode: 'time', initial: '24:00' }), [], '24:00 is taken');
  assert.deepEqual(of({ mode: 'time', initial: '23:00', max: '24:00' }), [`error:invalid-value@${A}`], 'and is 00:00 in a time');
  assert.deepEqual(of({ mode: 'time', initial: '24:01' }), [`error:invalid-value@${A}/initial`]);
  assert.deepEqual(of({ mode: 'datetime', min: '2026-12-02T24:00', max: '2026-12-03t00:00' }), [], 'and the next day in a datetime');
  assert.deepEqual(of({ mode: 'datetime', min: '2026-12-03T00:01', max: '2026-12-02T24:00' }), [`error:invalid-value@${A}`]);
  assert.deepEqual(of({ mode: 'datetime', initial: '2100-12-31T24:00' }), [`error:invalid-value@${A}/initial`]);
  assert.deepEqual(of({ mode: 'datetime', initial: '2026-12-02 10:00' }), [`error:invalid-value@${A}/initial`]);
});
