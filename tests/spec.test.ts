// Keeps validate() and the renderer in step with LINE's published schema.
// spec/flex-schemas.json is a digest of the Flex* schemas in LINE's OpenAPI
// document; `pnpm spec:check` tells when upstream has moved on from it, and
// after `pnpm spec:update` this test tells what the code does not know yet.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { iosProfile, validate } from '../src/index.ts';
import {
  ACTION_PROPERTIES,
  ACTIONS_NOT_IN_FLEX,
  BLOCK_STYLE_PROPERTIES,
  BUBBLE_PROPERTIES,
  COMPONENT_RULES,
  PICKER_MODES,
  POSTBACK_INPUT_OPTIONS,
  UNDOCUMENTED_COMPONENTS,
} from '../src/validate.ts';
import { extract, type SchemaDigest } from '../scripts/spec-snapshot.ts';

const snapshot = JSON.parse(await readFile(new URL('../spec/flex-schemas.json', import.meta.url), 'utf8')) as {
  schemas: Record<string, SchemaDigest>;
};
const schema = (name: string): SchemaDigest => {
  const found = snapshot.schemas[name];
  assert.ok(found, `schema ${name} is in the snapshot`);
  return found;
};
const sorted = (values: Iterable<string>) => [...values].sort();

test('every component type upstream maps to rules here; the only extras are the undocumented ones LINE still accepts', () => {
  const upstream = Object.keys(schema('FlexComponent').mapping ?? {});
  assert.deepEqual(sorted([...upstream, ...UNDOCUMENTED_COMPONENTS]), sorted(Object.keys(COMPONENT_RULES)));
});

test('every component has exactly the properties upstream lists', () => {
  for (const [type, name] of Object.entries(schema('FlexComponent').mapping ?? {})) {
    const upstream = sorted(['type', ...Object.keys(schema(name).properties)]);
    assert.deepEqual(sorted(Object.keys(COMPONENT_RULES[type] ?? {})), upstream, `${type} (${name})`);
  }
});

test('every enum value upstream is accepted here, and nothing else is', () => {
  for (const [type, name] of Object.entries(schema('FlexComponent').mapping ?? {})) {
    for (const [property, digest] of Object.entries(schema(name).properties)) {
      const rule = COMPONENT_RULES[type]?.[property];
      if (!digest.enum || !rule) continue;
      assert.equal(rule.kind, 'enum', `${type}.${property} is an enum upstream`);
      if (rule.kind === 'enum') assert.deepEqual(sorted(rule.values), sorted(digest.enum), `${type}.${property}`);
    }
  }
});

test('required properties upstream are required here', () => {
  const minimal: Record<string, Record<string, unknown>> = {
    box: { type: 'box', layout: 'vertical', contents: [] },
    button: { type: 'button', action: { type: 'uri', label: 'a', uri: 'https://example.com' } },
    image: { type: 'image', url: 'https://example.com/a.png' },
    icon: { type: 'icon', url: 'https://example.com/a.png' },
    video: { type: 'video', url: 'https://example.com/a.mp4', previewUrl: 'https://example.com/a.png', altContent: { type: 'image', url: 'https://example.com/a.png' } },
  };
  const wrap = (type: string, node: unknown) =>
    type === 'video'
      ? { type: 'bubble', hero: node }
      : { type: 'bubble', body: { type: 'box', layout: type === 'icon' ? 'baseline' : 'vertical', contents: [node] } };
  for (const [type, name] of Object.entries(schema('FlexComponent').mapping ?? {})) {
    for (const required of schema(name).required.filter((r) => r !== 'type')) {
      const node = { ...(minimal[type] ?? { type }) };
      assert.ok(required in node, `test data for ${type} has ${required}`);
      assert.deepEqual(validate(wrap(type, node)).filter((issue) => issue.severity === 'error'), [], `${type} is valid when complete`);
      delete node[required];
      const errors = validate(wrap(type, node)).filter((issue) => issue.severity === 'error');
      assert.ok(errors.length > 0, `${type} without ${required} is rejected`);
    }
  }
});

test('every action type upstream is either known here or one LINE refuses in a Flex message', () => {
  const upstream = Object.keys(schema('Action').mapping ?? {});
  assert.deepEqual(sorted([...Object.keys(ACTION_PROPERTIES), ...ACTIONS_NOT_IN_FLEX]), sorted(upstream));
});

test('every action has exactly the properties upstream lists, and the same enums', () => {
  const shared = Object.keys(schema('Action').properties);
  for (const [type, properties] of Object.entries(ACTION_PROPERTIES)) {
    const name = schema('Action').mapping?.[type];
    assert.ok(name, `${type} is an action upstream`);
    assert.deepEqual(sorted(properties), sorted([...shared, ...Object.keys(schema(name).properties)]), `${type} (${name})`);
  }
  assert.deepEqual(Object.keys(schema('AltUri').properties), ['desktop']);
  assert.deepEqual(sorted(POSTBACK_INPUT_OPTIONS), sorted(schema('PostbackAction').properties.inputOption?.enum ?? []));
  assert.deepEqual(sorted(PICKER_MODES), sorted(schema('DatetimePickerAction').properties.mode?.enum ?? []));
});

test('bubble, block style and carousel match upstream', () => {
  assert.deepEqual(sorted(BUBBLE_PROPERTIES), sorted(['type', ...Object.keys(schema('FlexBubble').properties)]));
  assert.deepEqual(sorted(BLOCK_STYLE_PROPERTIES), sorted(Object.keys(schema('FlexBlockStyle').properties)));
  assert.deepEqual(sorted(Object.keys(schema('FlexBubbleStyles').properties)), ['body', 'footer', 'header', 'hero']);
  assert.deepEqual(sorted(Object.keys(schema('FlexCarousel').properties)), ['contents']);
  assert.deepEqual(sorted(Object.keys(schema('FlexBoxLinearGradient').properties)), ['angle', 'centerColor', 'centerPosition', 'endColor', 'startColor']);
  assert.deepEqual(sorted(Object.keys(schema('FlexContainer').mapping ?? {})), ['bubble', 'carousel']);
});

test('every keyword upstream has a measured value in the profile', () => {
  const keywords = (name: string) => schema(name).properties['(value)']?.enum ?? assert.fail(`${name} lists its keywords`);
  const has = (table: object, name: string, skip: string[] = []) => {
    for (const keyword of keywords(name)) {
      if (!skip.includes(keyword)) assert.ok(Object.hasOwn(table, keyword), `${name} keyword ${keyword}`);
    }
  };
  for (const name of ['FlexBoxSpacing', 'FlexMargin', 'FlexBoxPadding', 'FlexOffset']) has(iosProfile.spacing, name);
  has(iosProfile.cornerRadius, 'FlexBoxCornerRadius');
  has(iosProfile.borderWidth, 'FlexBoxBorderWidth');
  for (const name of ['FlexTextFontSize', 'FlexSpanSize', 'FlexIconSize']) has(iosProfile.textSize, name);
  has(iosProfile.imageSize, 'FlexImageSize', ['full']);
  assert.deepEqual(sorted(Object.keys(iosProfile.bubble)), sorted(schema('FlexBubble').properties.size?.enum ?? []));
});

test('the schema reader handles the shapes the upstream file uses', () => {
  const yaml = [
    'components:',
    '  schemas:',
    '    Other:',
    '      type: object',
    '    FlexThing:',
    '      type: object',
    '      required:',
    '        - a',
    '      allOf:',
    '        - "$ref": "#/components/schemas/FlexBase"',
    '        - type: object',
    '          properties:',
    '            a:',
    '              type: string',
    '              description: |+',
    '                free text: with a colon',
    '                  - and a dash',
    '',
    '              enum:',
    '                - x',
    '                - "y"',
    '            b:',
    '              "$ref": "#/components/schemas/Action"',
    '            c:',
    '              type: array',
    '              items:',
    '                "$ref": "#/components/schemas/FlexThing"',
    '    FlexKeyword:',
    '      type: string',
    '      enum:',
    '        - none',
    '',
    '    # a comment',
    '    Zed:',
    '      type: object',
  ].join('\n');
  assert.deepEqual(extract(yaml), {
    FlexThing: {
      required: ['a'],
      properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { ref: 'Action' }, c: { type: 'array', items: 'FlexThing' } },
    },
    FlexKeyword: { required: [], properties: { '(value)': { type: 'string', enum: ['none'] } } },
  });
});
