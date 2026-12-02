// The package as a consumer gets it: packs it, installs the tarball into an
// empty project, then type-checks and runs code that uses every entry point.
//
//   pnpm build && node tests/package.ts

import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const work = await mkdtemp(join(tmpdir(), 'flex-package-'));
const run = (command: string, args: string[], cwd: string) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

try {
  run('npm', ['pack', '--pack-destination', work, '--silent'], root);
  const tarball = (await readdir(work)).find((name) => name.endsWith('.tgz'));
  if (!tarball) throw new Error('npm pack produced no tarball');

  const app = join(work, 'app');
  await writeFile(join(work, 'package.json'), '{}');
  run('mkdir', ['app'], work);
  await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  run('npm', ['install', '--silent', '--no-audit', '--no-fund', '--ignore-scripts', join(work, tarball)], app);

  const installed = (await readdir(join(app, 'node_modules'))).filter((name) => !name.startsWith('.'));
  if (installed.length !== 1) throw new Error(`expected no dependencies besides the package itself; found ${installed.join(', ')}`);

  await writeFile(
    join(app, 'check.ts'),
    `import { renderToString, renderDocument, validate, iosProfile, stylesheetFor, type FlexBubble, type Issue, type Profile } from 'line-flex-message-preview';
import { FlexMessageElement, defineFlexMessageElement, type FlexMessageActionDetail } from 'line-flex-message-preview/element';
import 'line-flex-message-preview/define';

const bubble: FlexBubble = { type: 'bubble', body: { type: 'box', layout: 'vertical', contents: [{ type: 'text', text: 'hello', size: 'xl', margin: '4px' }] } };
const issues: Issue[] = validate(bubble);
const profile: Profile = iosProfile;
const html: string = renderToString(bubble, { profile, annotate: true });
defineFlexMessageElement();
const element: FlexMessageElement | null = typeof document === 'undefined' ? null : document.querySelector('flex-message');
element?.addEventListener('flex-message-action', (event) => {
  const detail: FlexMessageActionDetail = event.detail;
  console.log(detail.path, detail.action.type);
});
// @ts-expect-error a bubble has no such layout
const wrong: FlexBubble = { type: 'bubble', body: { type: 'box', layout: 'diagonal', contents: [] } };

if (issues.length !== 0) throw new Error('unexpected issues');
if (!html.startsWith('<flex-message profile="ios"><template shadowrootmode="open">') || !html.includes('>hello</p>')) throw new Error('unexpected html');
if (!renderDocument(bubble).startsWith('<!doctype html>')) throw new Error('unexpected document');
if (!stylesheetFor(profile).includes('.bubble')) throw new Error('unexpected stylesheet');
if (validate({ ...bubble, colour: 'red' })[0]?.code !== 'unknown-property') throw new Error('validate did not flag an unknown property');
void wrong;
console.log('package ok');
`,
  );
  await writeFile(
    join(app, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', lib: ['ES2022', 'DOM', 'DOM.Iterable'], strict: true, skipLibCheck: false, noEmit: true, types: [] }, include: ['check.ts'] }),
  );
  // Declarations resolve and are themselves error-free (skipLibCheck is off).
  run(join(root, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.json'], app);
  // Every entry imports in Node, where there is no DOM.
  process.stdout.write(run('node', ['check.ts'], app));
  const bundle = run('node', ['-e', "import('line-flex-message-preview/bundle').then(() => console.log('bundle imports without a DOM'))"], app);
  process.stdout.write(bundle);
} finally {
  await rm(work, { recursive: true, force: true });
}
