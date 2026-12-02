// validate() against what LINE itself answered. spec/line-verdicts.json holds
// LINE's verdict for every case in tests/line-cases.ts, recorded through its
// validate endpoint (scripts/line-verdicts.ts); this test runs offline.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { renderToString, validate } from '../src/index.ts';
import { cases } from './line-cases.ts';

interface Verdict {
  status: number;
  details?: { property?: string; message?: string }[];
}
const { verdicts } = JSON.parse(await readFile(new URL('../spec/line-verdicts.json', import.meta.url), 'utf8')) as {
  verdicts: Record<string, Verdict>;
};

test('every case has a recorded verdict, and every verdict a case', () => {
  assert.deepEqual(Object.keys(verdicts).sort(), Object.keys(cases).sort(), 'run `node scripts/line-verdicts.ts --only-new --env-file <file>` after adding cases');
});

for (const [name, contents] of Object.entries(cases)) {
  const verdict = verdicts[name];
  if (!verdict) continue;
  test(`${verdict.status === 200 ? 'accepted' : 'rejected'}: ${name}`, () => {
    const errors = validate(contents).filter((issue) => issue.severity === 'error');
    if (verdict.status === 200) {
      assert.deepEqual(errors, [], 'LINE accepts this');
    } else {
      const why = verdict.details?.map((d) => `${d.property}: ${d.message}`).join('; ');
      assert.ok(errors.length > 0, `LINE rejects this (${why})`);
    }
    // Whatever the verdict, rendering must not throw.
    assert.doesNotThrow(() => renderToString(contents));
  });
}
