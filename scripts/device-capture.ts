// Sends the calibration messages to one phone, one at a time, and takes a
// screenshot of the phone after each: a message that has just arrived sits
// whole at the bottom of the chat, so nothing has to be swiped or tapped.
//
//   node scripts/device-capture.ts --device <id> --to-file <file> --expect-name <display name> \
//     --env-file .env --out calibration/shots/raw/<name> [--only c01,c02] [--settle 4000]
//
// THIS DELIVERS MESSAGES. Use a test channel, and a phone that is plugged in,
// unlocked, in developer mode, with the chat open and scrolled to the bottom.
//
// --device      as `xcrun devicectl list devices` names it (Xcode 26 or later)
// --to-file     a file holding the recipient's userId, so that it never appears
//               in a command line; --expect-name is checked against LINE's
//               profile of that id before anything is sent
// --line-version, --note   recorded in the manifest; Xcode cannot read them
//
// Screenshots show the whole screen, chat title included: keep the raw ones
// out of a public repository (calibration/shots/raw/ is ignored).

import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { parseArgs } from 'node:util';
import { calibration } from './calibration.ts';
import { decodePng } from './lib/png.ts';

const run = promisify(execFile);
const API = 'https://api.line.me';

const { values } = parseArgs({
  options: {
    device: { type: 'string' },
    'to-file': { type: 'string' },
    'expect-name': { type: 'string' },
    'env-file': { type: 'string' },
    out: { type: 'string' },
    only: { type: 'string' },
    settle: { type: 'string', default: '4000' },
    'line-version': { type: 'string' },
    note: { type: 'string' },
  },
});
if (!values.device || !values['to-file'] || !values['expect-name'] || !values.out) {
  console.error('usage: node scripts/device-capture.ts --device <id> --to-file <file> --expect-name <name> --out <dir> [--env-file .env] [--only c01,c02]');
  process.exit(2);
}
if (values['env-file']) process.loadEnvFile(values['env-file']);

async function accessToken(): Promise<string> {
  if (process.env.LINE_CHANNEL_ACCESS_TOKEN) return process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const { LINE_CHANNEL_ID: id, LINE_CHANNEL_SECRET: secret } = process.env;
  if (!id || !secret) throw new Error('set LINE_CHANNEL_ACCESS_TOKEN, or LINE_CHANNEL_ID and LINE_CHANNEL_SECRET (a test channel).');
  const response = await fetch(`${API}/oauth2/v3/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!response.ok) throw new Error(`could not issue a channel access token: HTTP ${response.status}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function devicectl(...args: string[]): Promise<string> {
  const { stdout } = await run('xcrun', ['devicectl', 'device', ...args, '--device', values.device!, '--timeout', '60'], { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

async function deviceJson(...args: string[]): Promise<Record<string, any>> {
  const file = join(values.out!, '.devicectl.json');
  await devicectl(...args, '--json-output', file);
  return (JSON.parse(await readFile(file, 'utf8')) as { result: Record<string, any> }).result;
}

const wanted = values.only?.split(',');
const messages = calibration.each.filter(({ name }) => !wanted || wanted.includes(name));
if (messages.length === 0) throw new Error(`nothing to send; names are ${calibration.each.map(({ name }) => name).join(', ')}`);

await mkdir(values.out, { recursive: true });
const to = (await readFile(values['to-file'], 'utf8')).trim();
const token = await accessToken();
const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

// The recipient must be who the caller thinks it is.
const profile = await fetch(`${API}/v2/bot/profile/${to}`, { headers });
const displayName = profile.ok ? ((await profile.json()) as { displayName?: string }).displayName : undefined;
if (displayName !== values['expect-name']) {
  throw new Error(`the recipient's display name is ${JSON.stringify(displayName)} (HTTP ${profile.status}), not ${JSON.stringify(values['expect-name'])}: nothing sent`);
}

const details = await deviceJson('info', 'details');
const appearance = await devicectl('info', 'appearance');
const setting = (label: string) => appearance.match(new RegExp(`${label}: (.+)`))?.[1]?.trim();

const manifestFile = join(values.out, 'manifest.json');
let manifest: Record<string, any> = {};
try {
  manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
} catch {
  // First run into this directory.
}
manifest = {
  ...manifest,
  date: new Date().toISOString().slice(0, 10),
  device: {
    model: details.hardwareProperties?.marketingName,
    productType: details.hardwareProperties?.productType,
    os: `iOS ${details.deviceProperties?.osVersionNumber} (${details.deviceProperties?.osBuildUpdate})`,
    appearance: setting('Current User Interface Style'),
    textSize: setting('Current Text Size'),
  },
  line: { version: values['line-version'] ?? manifest.line?.version ?? null },
  note: values.note ?? manifest.note ?? null,
  shots: manifest.shots ?? {},
};

for (const { name, message } of messages) {
  const response = await fetch(`${API}/v2/bot/message/push`, { method: 'POST', headers, body: JSON.stringify({ to, messages: [message] }) });
  if (!response.ok) throw new Error(`push ${name}: HTTP ${response.status} ${await response.text()}`);
  await new Promise((resolve) => setTimeout(resolve, Number(values.settle)));
  const file = join(values.out, `${name}.png`);
  await devicectl('capture', 'screenshot', '--destination', file);
  const { width, height } = decodePng(await readFile(file));
  await writeFile(join(values.out, `${name}.json`), `${JSON.stringify(message, null, 2)}\n`);
  manifest.shots[name] = { altText: message.altText, file: `${name}.png`, width, height };
  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${name}: sent and captured (${width}x${height})`);
}
