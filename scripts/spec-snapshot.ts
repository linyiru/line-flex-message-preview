// Tracks LINE's published Flex Message schema.
//
// LINE publishes its API as OpenAPI (github.com/line/line-openapi, Apache-2.0).
// spec/flex-schemas.json is a digest of the Flex* schemas in messaging-api.yml
// and of the schemas of the actions: for each schema, its properties, their
// enums and what is required.
// tests/spec.test.ts checks that validate() knows every property in it.
//
//   node scripts/spec-snapshot.ts --check    exit 1 if upstream differs from the snapshot
//   node scripts/spec-snapshot.ts --update   rewrite the snapshot from upstream
//   node scripts/spec-snapshot.ts --check --file path/to/messaging-api.yml

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const SOURCE = 'https://raw.githubusercontent.com/line/line-openapi/main/messaging-api.yml';
const COMMITS = 'https://api.github.com/repos/line/line-openapi/commits?path=messaging-api.yml&per_page=1';
const SNAPSHOT = join(import.meta.dirname, '..', 'spec', 'flex-schemas.json');

export interface SchemaDigest {
  required: string[];
  properties: Record<string, { type?: string; ref?: string; enum?: string[]; items?: string }>;
  /** For the polymorphic bases: discriminator value → schema name. */
  mapping?: Record<string, string>;
}

type Node = { [key: string]: Node } | Node[] | string;

/**
 * A reader for the subset of YAML that the schema section uses: nested maps,
 * lists of scalars or maps, quoted scalars and block scalars (whose text is
 * skipped). Not a general YAML parser.
 */
function parseBlock(lines: string[]): Node {
  let i = 0;
  const indentOf = (line: string) => line.length - line.trimStart().length;
  const scalar = (raw: string) => raw.replace(/^["']|["']$/g, '');
  const skipBlank = () => {
    while (i < lines.length && (lines[i]!.trim() === '' || lines[i]!.trim().startsWith('#'))) i++;
  };

  function value(indent: number): Node {
    skipBlank();
    const line = lines[i];
    if (line === undefined || indentOf(line) < indent) return '';
    return line.trimStart().startsWith('- ') || line.trim() === '-' ? list(indentOf(line)) : map(indentOf(line));
  }

  function entry(text: string, indent: number, into: { [key: string]: Node }): void {
    const match = /^("[^"]*"|'[^']*'|[^:]+):(?:\s+(.*))?$/.exec(text);
    if (!match) throw new Error(`cannot read line: ${text}`);
    const key = scalar(match[1]!.trim());
    const rest = match[2]?.trim() ?? '';
    if (rest === '' ) {
      skipBlank();
      const next = lines[i];
      // A list may sit at the same indent as its key.
      const deeper = next !== undefined && (indentOf(next) > indent || (indentOf(next) === indent && next.trimStart().startsWith('- ')));
      into[key] = deeper ? value(indentOf(next!)) : '';
    } else if (/^[|>][+-]?$/.test(rest)) {
      while (i < lines.length && (lines[i]!.trim() === '' || indentOf(lines[i]!) > indent)) i++;
      into[key] = '';
    } else {
      into[key] = scalar(rest);
    }
  }

  function map(indent: number): Node {
    const out: { [key: string]: Node } = {};
    for (;;) {
      skipBlank();
      const line = lines[i];
      if (line === undefined || indentOf(line) !== indent || line.trimStart().startsWith('- ')) break;
      i++;
      entry(line.trim(), indent, out);
    }
    return out;
  }

  function list(indent: number): Node {
    const out: Node[] = [];
    for (;;) {
      skipBlank();
      const line = lines[i];
      if (line === undefined || indentOf(line) !== indent || !line.trimStart().startsWith('-')) break;
      const text = line.trim().slice(1).trim();
      i++;
      if (text === '') {
        out.push(value(indent + 1));
      } else if (/^("[^"]*"|'[^']*'|[^:"']+):(\s|$)/.test(text)) {
        // "- key: value" opens a map whose other keys are indented under it.
        const item: { [key: string]: Node } = {};
        const inner = indent + 2;
        entry(text, inner, item);
        for (;;) {
          skipBlank();
          const next = lines[i];
          if (next === undefined || indentOf(next) !== inner || next.trimStart().startsWith('- ')) break;
          i++;
          entry(next.trim(), inner, item);
        }
        out.push(item);
      } else {
        out.push(scalar(text));
      }
    }
    return out;
  }

  return value(0);
}

const refName = (ref: unknown): string | undefined => (typeof ref === 'string' ? ref.split('/').pop() : undefined);
const isMap = (node: Node | undefined): node is { [key: string]: Node } => typeof node === 'object' && node !== null && !Array.isArray(node);

function digest(schema: Node): SchemaDigest {
  const out: SchemaDigest = { required: [], properties: {} };
  const visit = (node: Node | undefined): void => {
    if (!isMap(node)) return;
    if (Array.isArray(node.required)) out.required.push(...node.required.filter((r): r is string => typeof r === 'string'));
    if (isMap(node.properties)) {
      for (const [name, property] of Object.entries(node.properties)) {
        if (!isMap(property)) continue;
        const entry: SchemaDigest['properties'][string] = {};
        if (typeof property.type === 'string') entry.type = property.type;
        const ref = refName(property.$ref);
        if (ref) entry.ref = ref;
        if (Array.isArray(property.enum)) entry.enum = property.enum.filter((e): e is string => typeof e === 'string');
        if (isMap(property.items)) entry.items = refName(property.items.$ref) ?? (typeof property.items.type === 'string' ? property.items.type : undefined);
        out.properties[name] = entry;
      }
    }
    if (isMap(node.discriminator) && isMap(node.discriminator.mapping)) {
      out.mapping = Object.fromEntries(Object.entries(node.discriminator.mapping).map(([key, ref]) => [key, refName(ref) ?? '']));
    }
    if (Array.isArray(node.allOf)) node.allOf.forEach(visit);
  };
  visit(schema);
  if (typeof (schema as { [key: string]: Node }).type === 'string' && Array.isArray((schema as { [key: string]: Node }).enum)) {
    out.properties['(value)'] = { type: 'string', enum: ((schema as { [key: string]: Node }).enum as Node[]).filter((e): e is string => typeof e === 'string') };
  }
  out.required = [...new Set(out.required)].sort();
  return out;
}

/** Extracts every `Flex*` schema, and those of the actions, from the text of messaging-api.yml. */
export function extract(yaml: string): Record<string, SchemaDigest> {
  const lines = yaml.split('\n');
  const start = lines.findIndex((line) => /^ {2}schemas:\s*$/.test(line));
  if (start < 0) throw new Error('components.schemas not found');
  const out: Record<string, SchemaDigest> = {};
  for (let i = start + 1; i < lines.length; i++) {
    const header = /^ {4}(Flex\w*|(?!\w*Imagemap)\w*Action|AltUri):\s*$/.exec(lines[i]!);
    if (!header) continue;
    let end = i + 1;
    while (end < lines.length && (lines[end]!.trim() === '' || /^ {5,}/.test(lines[end]!))) end++;
    out[header[1]!] = digest(parseBlock(lines.slice(i + 1, end)));
  }
  if (Object.keys(out).length === 0) throw new Error('no Flex schemas found');
  return out;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { check: { type: 'boolean' }, update: { type: 'boolean' }, file: { type: 'string' } } });
  let yaml: string;
  let commit: { sha?: string; date?: string } = {};
  if (values.file) {
    yaml = await readFile(values.file, 'utf8');
  } else {
    const response = await fetch(SOURCE);
    if (!response.ok) throw new Error(`could not download ${SOURCE}: HTTP ${response.status}`);
    yaml = await response.text();
    try {
      const latest = (await (await fetch(COMMITS, { headers: { accept: 'application/vnd.github+json' } })).json()) as { sha: string; commit: { committer: { date: string } } }[];
      commit = { sha: latest[0]?.sha, date: latest[0]?.commit.committer.date };
    } catch {
      // The commit is a convenience for the snapshot's header; the comparison does not need it.
    }
  }
  const schemas = extract(yaml);

  if (values.update) {
    const snapshot = { source: SOURCE, license: 'Apache-2.0', commit: commit.sha ?? null, commitDate: commit.date ?? null, schemas };
    await writeFile(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
    console.log(`wrote ${Object.keys(schemas).length} schemas to spec/flex-schemas.json${commit.sha ? ` (upstream ${commit.sha.slice(0, 12)})` : ''}`);
  } else {
    const snapshot = JSON.parse(await readFile(SNAPSHOT, 'utf8')) as { schemas: Record<string, SchemaDigest>; commit: string | null };
    const differences: string[] = [];
    for (const name of new Set([...Object.keys(schemas), ...Object.keys(snapshot.schemas)])) {
      const now = schemas[name];
      const then = snapshot.schemas[name];
      if (!then) differences.push(`+ schema ${name}`);
      else if (!now) differences.push(`- schema ${name}`);
      else {
        for (const property of new Set([...Object.keys(now.properties), ...Object.keys(then.properties)])) {
          const a = JSON.stringify(now.properties[property]);
          const b = JSON.stringify(then.properties[property]);
          if (a !== b) differences.push(`${b === undefined ? '+' : a === undefined ? '-' : '~'} ${name}.${property}: ${b ?? '(absent)'} → ${a ?? '(absent)'}`);
        }
        if (JSON.stringify(now.required) !== JSON.stringify(then.required)) differences.push(`~ ${name} required: ${then.required} → ${now.required}`);
        if (JSON.stringify(now.mapping) !== JSON.stringify(then.mapping)) differences.push(`~ ${name} mapping changed`);
      }
    }
    if (differences.length > 0) {
      console.log(`LINE's Flex schema differs from spec/flex-schemas.json (snapshot of ${snapshot.commit?.slice(0, 12) ?? 'unknown'}):`);
      for (const line of differences) console.log(`  ${line}`);
      console.log('\nRun `pnpm spec:update`, then make tests/spec.test.ts pass (types.ts, validate.ts, tree.ts).');
      process.exit(1);
    }
    console.log(`up to date: ${Object.keys(schemas).length} Flex schemas match upstream${commit.sha ? ` ${commit.sha.slice(0, 12)}` : ''}`);
  }
}
