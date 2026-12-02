// Records what LINE itself says about each case in tests/line-cases.ts, using
// the "validate message objects of a push message" endpoint (nothing is
// delivered). The result, spec/line-verdicts.json, is what
// tests/line-verdicts.test.ts holds validate() to.
//
//   node scripts/line-verdicts.ts --env-file .env            record every case
//   node scripts/line-verdicts.ts --env-file .env --only-new record cases not in the file yet
//
// Credentials as for scripts/validate-with-line.ts: a test channel.

import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { cases } from '../tests/line-cases.ts';

const API = 'https://api.line.me';
const FILE = join(import.meta.dirname, '..', 'spec', 'line-verdicts.json');

export interface Verdict {
  status: number;
  /** LINE's explanation when it rejects: its message, and per-property details. */
  message?: string;
  details?: { property?: string; message?: string }[];
  recorded: string;
}

const { values } = parseArgs({ options: { 'env-file': { type: 'string' }, 'only-new': { type: 'boolean' } } });
if (values['env-file']) process.loadEnvFile(values['env-file']);

let token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
if (!token) {
  const { LINE_CHANNEL_ID: id, LINE_CHANNEL_SECRET: secret } = process.env;
  if (!id || !secret) {
    console.error('set LINE_CHANNEL_ACCESS_TOKEN, or LINE_CHANNEL_ID and LINE_CHANNEL_SECRET (a test channel).');
    process.exit(2);
  }
  const response = await fetch(`${API}/oauth2/v3/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!response.ok) throw new Error(`could not issue a channel access token: HTTP ${response.status}`);
  token = ((await response.json()) as { access_token: string }).access_token;
}

const previous: Record<string, Verdict> = existsSync(FILE) ? JSON.parse(await readFile(FILE, 'utf8')).verdicts : {};
const verdicts: Record<string, Verdict> = {};
const today = new Date().toISOString().slice(0, 10);
for (const [name, contents] of Object.entries(cases)) {
  if (values['only-new'] && previous[name]) {
    verdicts[name] = previous[name];
    continue;
  }
  const response = await fetch(`${API}/v2/bot/message/validate/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    // A case is a bubble or carousel, or a whole message where the rule is about the message.
    body: JSON.stringify({ messages: [contents.type === 'flex' ? contents : { type: 'flex', altText: 'case', contents }] }),
  });
  if (response.status !== 200 && response.status !== 400) throw new Error(`${name}: unexpected HTTP ${response.status} ${await response.text()}`);
  const answer = (await response.json()) as { message?: string; details?: Verdict['details'] };
  verdicts[name] = { status: response.status, ...(response.status === 200 ? {} : { message: answer.message, details: answer.details }), recorded: today };
  console.log(`${response.status}  ${name}${response.status === 200 ? '' : `  — ${answer.details?.map((d) => `${d.property}: ${d.message}`).join('; ') ?? answer.message}`}`);
  await new Promise((resolve) => setTimeout(resolve, 120));
}
await writeFile(FILE, `${JSON.stringify({ endpoint: `${API}/v2/bot/message/validate/push`, verdicts }, null, 2)}\n`);
console.log(`\nwrote ${Object.keys(verdicts).length} verdicts to spec/line-verdicts.json`);
