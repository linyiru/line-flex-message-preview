import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { calibration } from '../scripts/calibration.ts';
import { renderToString, validate } from '../src/index.ts';

const read = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../calibration/${name}.json`, import.meta.url), 'utf8'));

test('the committed calibration messages are what the generator produces', async () => {
  // JSON round trip drops the `undefined` members the generator may leave.
  assert.deepEqual(await read('carousel'), JSON.parse(JSON.stringify(calibration.carousel)), 'run `node scripts/calibration.ts`');
  assert.deepEqual(await read('singles'), JSON.parse(JSON.stringify(calibration.singles)), 'run `node scripts/calibration.ts`');
  assert.deepEqual(await read('extras'), JSON.parse(JSON.stringify(calibration.extras)), 'run `node scripts/calibration.ts`');
  assert.deepEqual(await read('images'), JSON.parse(JSON.stringify(calibration.images)), 'run `node scripts/calibration.ts`');
});

test('every picture a calibration message shows is in calibration/images/', async () => {
  const urls = new Set(JSON.stringify(calibration.images).match(/https:[^"]+\.png/g));
  assert.ok(urls.size > 0);
  for (const url of urls) {
    assert.ok(url.startsWith(calibration.pictures), url);
    await access(new URL(`../calibration/images/${url.slice(calibration.pictures.length)}`, import.meta.url));
  }
});

test('the calibration messages are valid and render', () => {
  for (const message of [calibration.carousel, ...calibration.singles]) {
    assert.deepEqual(validate(message), [], message.altText);
    assert.match(renderToString(message), /class="card/);
  }
  // The second round uses fillers and spacers, which are deprecated but accepted.
  for (const message of calibration.extras) {
    assert.deepEqual(validate(message).filter((issue) => issue.code !== 'deprecated'), [], message.altText);
    assert.match(renderToString(message), /class="card/);
  }
  for (const message of calibration.images) {
    assert.deepEqual(validate(message), [], message.altText);
    assert.match(renderToString(message), /class="card/);
  }
  assert.equal(new Set(calibration.each.map(({ name }) => name)).size, calibration.each.length, 'names are unique');
});
