// Asks LINE itself whether messages are valid, using its "validate message
// objects of a push message" endpoint. Nothing is delivered to anyone.
//
//   node scripts/validate-with-line.ts [--env-file .env] <message.json>...
//
// Credentials, from the environment or --env-file, of a TEST channel with no
// real friends (the token could message them):
//   LINE_CHANNEL_ACCESS_TOKEN            a channel access token, or
//   LINE_CHANNEL_ID + LINE_CHANNEL_SECRET  to issue a 15-minute stateless one.
//
// Each file's verdict is also compared with validate(), so that a
// disagreement between this package and LINE shows up as a failure.
// Exit: 0 all accepted and in agreement, 1 otherwise, 2 no credentials.

import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { validate } from '../src/index.ts';

const API = 'https://api.line.me';

const { values, positionals: files } = parseArgs({ allowPositionals: true, options: { 'env-file': { type: 'string' } } });
if (values['env-file']) process.loadEnvFile(values['env-file']);
if (files.length === 0) {
  console.error('usage: node scripts/validate-with-line.ts [--env-file .env] <message.json>...');
  process.exit(2);
}

async function accessToken(): Promise<string | undefined> {
  if (process.env.LINE_CHANNEL_ACCESS_TOKEN) return process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const { LINE_CHANNEL_ID: id, LINE_CHANNEL_SECRET: secret } = process.env;
  if (!id || !secret) return undefined;
  const response = await fetch(`${API}/oauth2/v3/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!response.ok) throw new Error(`could not issue a channel access token: HTTP ${response.status}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

const token = await accessToken();
if (!token) {
  console.error('skipped: set LINE_CHANNEL_ACCESS_TOKEN, or LINE_CHANNEL_ID and LINE_CHANNEL_SECRET (a test channel).');
  process.exit(2);
}

let failures = 0;
for (const file of files) {
  const input: any = JSON.parse(await readFile(file, 'utf8'));
  // A bare container is wrapped, so fixtures of either form can be checked.
  const message = input?.type === 'flex' ? input : { type: 'flex', altText: 'validation', contents: input };
  const response = await fetch(`${API}/v2/bot/message/validate/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages: [message] }),
  });
  const body = await response.text();
  const errors = validate(message).filter((issue) => issue.severity === 'error');
  const accepted = response.status === 200;
  const agree = accepted === (errors.length === 0);
  if (!accepted || !agree) failures++;
  console.log(`${accepted ? 'accepted' : `rejected (HTTP ${response.status})`}  ${file}${agree ? '' : '  ← validate() disagrees'}`);
  if (!accepted) console.log(`  LINE: ${body}`);
  if (!agree) console.log(`  validate(): ${errors.length === 0 ? 'no errors' : errors.map((e) => `${e.path} ${e.message}`).join('; ')}`);
}
process.exit(failures > 0 ? 1 : 0);
