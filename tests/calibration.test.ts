import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { calibration } from '../scripts/calibration.ts';
import { renderToString, validate } from '../src/index.ts';

const read = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../calibration/${name}.json`, import.meta.url), 'utf8'));

test('the committed calibration messages are what the generator produces', async () => {
  // JSON round trip drops the `undefined` members the generator may leave.
  assert.deepEqual(await read('carousel'), JSON.parse(JSON.stringify(calibration.carousel)), 'run `node scripts/calibration.ts`');
  assert.deepEqual(await read('singles'), JSON.parse(JSON.stringify(calibration.singles)), 'run `node scripts/calibration.ts`');
});

test('the calibration messages are valid and render', () => {
  for (const message of [calibration.carousel, ...calibration.singles]) {
    assert.deepEqual(validate(message), [], message.altText);
    assert.match(renderToString(message), /class="card/);
  }
});
