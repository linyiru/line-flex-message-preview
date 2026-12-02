// Shared plumbing for the browser tests: a throwaway HTTP server for generated
// pages, one headless Chrome run per test, and the third-party reference data.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { dumpDom } from '../../scripts/lib/chrome.ts';

export const root = join(import.meta.dirname, '..', '..');

const REFERENCE_REPO = 'https://github.com/lis186/line-flex-message-skill.git';
const REFERENCE_COMMIT = 'db1df4863a6df233e7121252a9c2aba2bfb01942';

/**
 * lis186/line-flex-message-skill (MIT) at a pinned commit, fetched into
 * .cache/ on first use and never committed. It supplies a renderer that
 * reproduces the Flex Message Simulator's HTML, the probe corpus that renderer
 * was verified with, and measurements taken from LINE on an iPhone.
 */
export async function ensureReference(): Promise<string> {
  const dir = join(root, '.cache', 'parity', `reference-${REFERENCE_COMMIT.slice(0, 12)}`);
  if (!existsSync(join(dir, 'package.json'))) {
    await mkdir(dir, { recursive: true });
    const git = (...argv: string[]) => execFileSync('git', ['-C', dir, ...argv], { stdio: 'inherit' });
    git('init', '-q');
    git('fetch', '-q', '--depth', '1', REFERENCE_REPO, REFERENCE_COMMIT);
    git('checkout', '-q', 'FETCH_HEAD');
  }
  return dir;
}

export async function readJson(file: string): Promise<any> {
  return JSON.parse(await readFile(file, 'utf8'));
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

/**
 * Serves `pages` (path → body), plus the built package under /dist/, loads
 * /harness.html in headless Chrome, and returns the JSON the harness wrote
 * into `<pre id="result">`.
 */
export async function runHarness<T>(pages: Map<string, string>, options: { width?: number; height?: number } = {}): Promise<T> {
  const dist = join(root, 'dist');
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://x').pathname;
    const type = TYPES[extname(path)] ?? 'application/octet-stream';
    const headers = { 'content-type': type, 'cache-control': 'no-store' };
    const page = pages.get(path);
    if (page !== undefined) {
      response.writeHead(200, headers).end(page);
      return;
    }
    if (path.startsWith('/dist/')) {
      const file = normalize(join(dist, path.slice('/dist/'.length)));
      if (file.startsWith(dist) && existsSync(file)) {
        response.writeHead(200, headers).end(await readFile(file));
        return;
      }
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  let dom: string;
  try {
    dom = await dumpDom(`http://127.0.0.1:${port}/harness.html`, {
      width: options.width ?? 1200,
      height: options.height ?? 900,
      budget: 120_000,
    });
  } finally {
    server.close();
  }
  const match = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom);
  if (!match || !match[1]) throw new Error('The harness page produced no result.');
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return JSON.parse(decode(match[1])) as T;
}
