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
