// Runs a local Chrome headlessly. No browser-automation dependency: a page is
// loaded once, and either screenshotted or has its final DOM dumped.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findChrome(): string {
  const found = CANDIDATES.find((path) => path && existsSync(path));
  if (!found) throw new Error('Chrome not found. Set CHROME_PATH to a Chrome or Chromium binary.');
  return found;
}

interface PageOptions {
  width?: number;
  height?: number;
  /** Device pixel ratio. */
  scale?: number;
  /** Virtual time allowed for the page to settle, in ms. */
  budget?: number;
}

async function chrome(url: string, extra: string[], options: PageOptions): Promise<string> {
  const profile = await mkdtemp(join(tmpdir(), 'flex-chrome-'));
  try {
    const { stdout } = await run(
      findChrome(),
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        `--user-data-dir=${profile}`,
        // CI runners often cannot use Chrome's sandbox; never needed locally.
        ...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
        `--window-size=${options.width ?? 375},${options.height ?? 800}`,
        `--force-device-scale-factor=${options.scale ?? 1}`,
        `--virtual-time-budget=${options.budget ?? 3000}`,
        ...extra,
        url,
      ],
      { maxBuffer: 256 * 1024 * 1024, timeout: 120_000 },
    );
    return stdout;
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

export async function screenshot(url: string, file: string, options: PageOptions = {}): Promise<void> {
  await chrome(url, [`--screenshot=${file}`], options);
}

/** The page's serialised DOM after it has settled. */
export async function dumpDom(url: string, options: PageOptions = {}): Promise<string> {
  return chrome(url, ['--dump-dom'], options);
}
