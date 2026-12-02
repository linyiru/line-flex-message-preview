// Offline structural validation of Flex Message JSON.
//
// This is a fast first check, not a replacement for LINE's own verdict: the
// authoritative answer is LINE's "validate message objects" endpoint (see
// scripts/validate-with-line.ts). Severities:
//
//   error    LINE rejects this (it answers 400), or it cannot be rendered.
//            That includes unknown properties: LINE's parser refuses them
//            with "unknown field".
//   warning  Something the preview cannot show faithfully, so the preview
//            may differ from the phone; a deprecated component; or a number
//            or boolean where LINE's documentation asks for a string and
//            LINE takes it all the same.

import { isActionUri, isNonNegativeInteger, isObject, lookup, parseAngle, parseAspectRatio, parseColor, parseHttpsUrl, parseLength } from './values.ts';

export type IssueSeverity = 'error' | 'warning';

export interface Issue {
  /** JSON Pointer into the validated input. `""` is the input itself. */
  path: string;
  severity: IssueSeverity;
  /** Stable machine-readable identifier. */
  code:
    | 'invalid-json'
    | 'invalid-type'
    | 'missing-property'
    | 'unknown-property'
    | 'unknown-component'
    | 'invalid-value'
    | 'misplaced-component'
    | 'too-deep'
    | 'deprecated'
    | 'not-rendered';
  message: string;
}

type Json = Record<string, unknown>;

const KEYWORDS = ['none', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl'] as const;
const SIZES = ['xxs', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl', '3xl', '4xl', '5xl'] as const;

type Rule =
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'length'; keywords?: readonly string[]; percent?: boolean }
  | { kind: 'color' }
  | { kind: 'url' }
  | { kind: 'ratio' }
  | { kind: 'integer' }
  | { kind: 'boolean' }
  | { kind: 'string' }
  /** Checked by dedicated code (children, actions, gradients). */
  | { kind: 'structure' };

const enumOf = (...values: string[]): Rule => ({ kind: 'enum', values });
const length = (keywords?: readonly string[], percent = false): Rule => ({ kind: 'length', keywords, percent });
const color: Rule = { kind: 'color' };
const integer: Rule = { kind: 'integer' };
const boolean: Rule = { kind: 'boolean' };
const string: Rule = { kind: 'string' };
const structure: Rule = { kind: 'structure' };

const positioned: Record<string, Rule> = {
  position: enumOf('relative', 'absolute'),
  offsetTop: length(KEYWORDS, true),
  offsetBottom: length(KEYWORDS, true),
  offsetStart: length(KEYWORDS, true),
  offsetEnd: length(KEYWORDS, true),
};

const textStyle: Record<string, Rule> = {
  size: length(SIZES),
  color,
  weight: enumOf('regular', 'bold'),
  style: enumOf('normal', 'italic'),
  decoration: enumOf('none', 'underline', 'line-through'),
};

/** Every property each component accepts, and the shape of its value. */
export const COMPONENT_RULES: Readonly<Record<string, Readonly<Record<string, Rule>>>> = {
  box: {
    type: string,
    layout: enumOf('horizontal', 'vertical', 'baseline'),
    contents: structure,
    backgroundColor: color,
    borderColor: color,
    borderWidth: length(['none', 'light', 'normal', 'medium', 'semi-bold', 'bold']),
    cornerRadius: length(KEYWORDS),
    width: length(undefined, true),
    maxWidth: length(undefined, true),
    height: length(undefined, true),
    maxHeight: length(undefined, true),
    flex: integer,
    spacing: length(KEYWORDS),
    margin: length(KEYWORDS),
    paddingAll: length(KEYWORDS, true),
    paddingTop: length(KEYWORDS, true),
    paddingBottom: length(KEYWORDS, true),
    paddingStart: length(KEYWORDS, true),
    paddingEnd: length(KEYWORDS, true),
    action: structure,
    justifyContent: enumOf('flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'),
    alignItems: enumOf('flex-start', 'center', 'flex-end'),
    background: structure,
    ...positioned,
  },
  button: {
    type: string,
    action: structure,
    flex: integer,
    margin: length(KEYWORDS),
    height: enumOf('sm', 'md'),
    style: enumOf('primary', 'secondary', 'link'),
    color,
    gravity: enumOf('top', 'bottom', 'center'),
    adjustMode: enumOf('shrink-to-fit'),
    scaling: boolean,
    ...positioned,
  },
  image: {
    type: string,
    url: { kind: 'url' },
    flex: integer,
    margin: length(KEYWORDS),
    align: enumOf('start', 'end', 'center'),
    gravity: enumOf('top', 'bottom', 'center'),
    size: length([...SIZES, 'full'], true),
    aspectRatio: { kind: 'ratio' },
    aspectMode: enumOf('fit', 'cover'),
    backgroundColor: color,
    action: structure,
    animated: boolean,
    ...positioned,
  },
  video: {
    type: string,
    url: { kind: 'url' },
    previewUrl: { kind: 'url' },
    altContent: structure,
    aspectRatio: { kind: 'ratio' },
    action: structure,
  },
  icon: {
    type: string,
    url: { kind: 'url' },
    margin: length(KEYWORDS),
    size: length(SIZES),
    aspectRatio: { kind: 'ratio' },
    scaling: boolean,
    ...positioned,
  },
  text: {
    type: string,
    text: string,
    contents: structure,
    adjustMode: enumOf('shrink-to-fit'),
    flex: integer,
    margin: length(KEYWORDS),
    align: enumOf('start', 'end', 'center'),
    gravity: enumOf('top', 'bottom', 'center'),
    wrap: boolean,
    lineSpacing: length(),
    action: structure,
    maxLines: integer,
    scaling: boolean,
    ...textStyle,
    ...positioned,
  },
  span: { type: string, text: string, ...textStyle },
  separator: { type: string, margin: length(KEYWORDS), color },
  filler: { type: string, flex: integer },
  // Gone from LINE's documentation and OpenAPI document, but still accepted.
  spacer: { type: string, size: enumOf('xs', 'sm', 'md', 'lg', 'xl', 'xxl') },
};

/** Component types LINE accepts that its OpenAPI document does not list. */
export const UNDOCUMENTED_COMPONENTS: readonly string[] = ['spacer'];

/** What a baseline box may contain; LINE rejects anything else as "invalid box content type". */
const BASELINE_CONTENTS: readonly string[] = ['icon', 'text', 'filler', 'spacer'];
/** LINE allows at most this many bubbles in a carousel. */
const MAX_CAROUSEL_BUBBLES = 12;

export const BUBBLE_PROPERTIES = ['type', 'size', 'direction', 'header', 'hero', 'body', 'footer', 'styles', 'action'] as const;
export const BLOCK_STYLE_PROPERTIES = ['backgroundColor', 'separator', 'separatorColor'] as const;
const BUBBLE_SIZES = ['nano', 'micro', 'deca', 'hecto', 'kilo', 'mega', 'giga'];
const BLOCKS = ['header', 'hero', 'body', 'footer'] as const;

/** Properties LINE accepts that this renderer does not draw. */
const NOT_RENDERED: Readonly<Record<string, readonly string[]>> = {
  text: ['adjustMode', 'scaling'],
  button: ['adjustMode', 'scaling'],
  icon: ['scaling'],
  image: ['animated'],
};

/** The action types LINE accepts in a Flex message, and every property each one takes. */
export const ACTION_PROPERTIES: Readonly<Record<string, readonly string[]>> = {
  uri: ['type', 'label', 'uri', 'altUri'],
  message: ['type', 'label', 'text'],
  postback: ['type', 'label', 'data', 'displayText', 'text', 'inputOption', 'fillInText'],
  datetimepicker: ['type', 'label', 'data', 'mode', 'initial', 'max', 'min'],
  clipboard: ['type', 'label', 'clipboardText'],
};
/** Action types of the Messaging API that LINE refuses in a Flex message. */
export const ACTIONS_NOT_IN_FLEX: readonly string[] = ['camera', 'cameraRoll', 'location', 'richmenuswitch'];
const URI_SCHEMES: readonly string[] = ['http', 'https', 'line', 'tel', 'mailto'];
const DESKTOP_URI_SCHEMES: readonly string[] = ['http', 'https', 'tel', 'mailto'];
export const POSTBACK_INPUT_OPTIONS: readonly string[] = ['closeRichMenu', 'openRichMenu', 'openKeyboard', 'openVoice'];
export const PICKER_MODES: readonly string[] = ['date', 'time', 'datetime'];
const PICKER_FORMATS: Readonly<Record<string, string>> = { date: 'YYYY-MM-DD', time: 'HH:mm', datetime: 'YYYY-MM-DDTHH:mm' };
/** Limits LINE counts in characters, where an emoji is one. */
const MAX_LABEL = 40;
const MAX_ACTION_TEXT = 300;
/** Limits LINE counts in UTF-16 code units, where most emoji are two. */
const MAX_ACTION_DATA = 300;
const MAX_CLIPBOARD_TEXT = 1000;
const MAX_ALT_TEXT = 1500;

const DAY = 24 * 60;
const FIRST_DAY = Date.UTC(1900, 0, 1) / 86_400_000;
const LAST_DAY = Date.UTC(2100, 11, 31) / 86_400_000;

/** Days since 1970 of a `YYYY-MM-DD` date that exists; LINE takes 1900-01-01 to 2100-12-31. */
function parseDay(value: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  const days = date.getTime() / 86_400_000;
  return days >= FIRST_DAY && days <= LAST_DAY ? days : undefined;
}

/** Minutes into the day of an `HH:mm` time. LINE also takes 24:00; this returns it as a whole day. */
function parseMinutes(value: string): number | undefined {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  if (hours === 24 && minutes === 0) return DAY;
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : undefined;
}

/**
 * A datetimepicker value as a number that orders the way LINE orders them, or
 * undefined where LINE rejects the format. 24:00 is 00:00 in a time, and the
 * start of the next day in a datetime.
 */
function parsePickerValue(value: string, mode: string): number | undefined {
  if (mode === 'date') return parseDay(value);
  if (mode === 'time') {
    const minutes = parseMinutes(value);
    return minutes === undefined ? undefined : minutes % DAY;
  }
  const match = /^(.{10})[Tt](.{5})$/.exec(value);
  const day = match?.[1] ? parseDay(match[1]) : undefined;
  const minutes = match?.[2] ? parseMinutes(match[2]) : undefined;
  if (day === undefined || minutes === undefined) return undefined;
  const moment = day * DAY + minutes;
  return moment < (LAST_DAY + 1) * DAY ? moment : undefined;
}

/** LINE allows boxes nested up to this many levels; the outermost box is level 1. */
const MAX_BOX_DEPTH = 20;

function pointer(path: string, key: string | number): string {
  return `${path}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

function describe(value: unknown): string {
  const text = typeof value === 'string' ? JSON.stringify(value) : String(JSON.stringify(value));
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

class Validator {
  readonly issues: Issue[] = [];

  add(severity: IssueSeverity, code: Issue['code'], path: string, message: string): void {
    this.issues.push({ path, severity, code, message });
  }

  value(rule: Rule, value: unknown, path: string, name: string): void {
    const bad = (expected: string) => this.add('error', 'invalid-value', path, `${name} must be ${expected}; got ${describe(value)}.`);
    switch (rule.kind) {
      case 'enum':
        if (typeof value !== 'string' || !rule.values.includes(value)) bad(`one of ${rule.values.join(', ')}`);
        return;
      case 'length': {
        if (typeof value === 'string' && rule.keywords?.includes(value)) return;
        const parsed = parseLength(value, { percent: rule.percent });
        const allowNegative = name.startsWith('offset');
        if (!parsed || (parsed.n < 0 && !allowNegative)) {
          const units = rule.percent ? 'a px or % value' : 'a px value';
          bad(rule.keywords ? `${units} or one of ${rule.keywords.join(', ')}` : units);
        }
        return;
      }
      case 'color':
        if (!parseColor(value)) bad('a #RRGGBB or #RRGGBBAA colour');
        return;
      case 'url':
        if (!parseHttpsUrl(value)) bad('an https URL of at most 2000 characters');
        return;
      case 'ratio': {
        const ratio = parseAspectRatio(value);
        if (!ratio) bad('a "{width}:{height}" ratio');
        else if (ratio[1] > ratio[0] * 3) bad('a ratio whose height is at most three times its width');
        return;
      }
      case 'integer':
        if (!isNonNegativeInteger(value)) bad('a non-negative integer');
        return;
      case 'boolean':
        if (typeof value !== 'boolean') bad('true or false');
        return;
      case 'string':
        if (typeof value !== 'string') bad('a string');
        return;
      case 'structure':
        return;
    }
  }

  /**
   * A string of an action or of the message. `units` counts UTF-16 code units
   * rather than characters. Returns whether a usable value is there.
   */
  string(owner: Json, key: string, path: string, opts: { required?: boolean; max?: number; units?: boolean; coerced?: boolean } = {}): boolean {
    const value = owner[key];
    const at = pointer(path, key);
    if (value === undefined || value === null) {
      if (opts.required) this.add('error', 'missing-property', path, `A ${String(owner.type)} action requires ${key}.`);
      return false;
    }
    if (opts.coerced && (typeof value === 'number' || typeof value === 'boolean')) {
      const shown = key === 'label' ? ', which this preview does not show' : '';
      this.add('warning', 'invalid-value', at, `${key} should be a string; LINE also takes a number or a boolean here${shown}.`);
      return true;
    }
    if (typeof value !== 'string') {
      this.add('error', 'invalid-value', at, `${key} must be a string; got ${describe(value)}.`);
      return false;
    }
    if (value === '') {
      this.add('error', 'invalid-value', at, `${key} must not be empty.`);
      return false;
    }
    if (opts.max !== undefined && (opts.units ? value.length : [...value].length) > opts.max) {
      const unit = opts.units ? 'UTF-16 code units (most emoji count as two)' : 'characters';
      this.add('error', 'invalid-value', at, `${key} must be at most ${opts.max} ${unit}.`);
    }
    return true;
  }

  /** `on` is the component the action belongs to, where that changes what LINE asks of it. */
  action(value: unknown, path: string, on?: 'button' | 'video'): void {
    // LINE reads null as no action, which a button may not be without.
    if (value === null && on !== 'button') return;
    if (!isObject(value)) {
      this.add('error', 'invalid-value', path, 'action must be an action object with a type.');
      return;
    }
    const type = value.type;
    const properties = lookup(ACTION_PROPERTIES, type);
    if (!properties || typeof type !== 'string') {
      const why = typeof type === 'string' && ACTIONS_NOT_IN_FLEX.includes(type) ? `A ${type} action cannot be used in a Flex message` : `Unknown action type ${describe(type)}`;
      this.add('error', 'invalid-value', path, `${why}; the types are ${Object.keys(ACTION_PROPERTIES).join(', ')}.`);
      return;
    }
    for (const key of Object.keys(value)) {
      if (!properties.includes(key)) this.add('error', 'unknown-property', pointer(path, key), `A ${type} action has no property ${describe(key)}.`);
    }
    if (on === 'video' && type !== 'uri') this.add('error', 'invalid-value', path, 'The action of a video must be a uri action.');
    if ((value.label === undefined || value.label === null) && on) {
      this.add('error', 'missing-property', path, `The action of a ${on} requires a label.`);
    } else {
      this.string(value, 'label', path, { max: MAX_LABEL, coerced: true });
    }

    switch (type) {
      case 'uri':
        if (this.string(value, 'uri', path, { required: true }) && !isActionUri(value.uri, { schemes: URI_SCHEMES, ascii: true })) {
          this.add('error', 'invalid-value', pointer(path, 'uri'), `uri must be an ${URI_SCHEMES.join(', ')} URI in ASCII, with anything else percent-encoded; got ${describe(value.uri)}.`);
        }
        this.altUri(value.altUri, pointer(path, 'altUri'));
        return;
      case 'message':
        this.string(value, 'text', path, { required: true, max: MAX_ACTION_TEXT });
        return;
      case 'postback':
        this.string(value, 'data', path, { required: true, max: MAX_ACTION_DATA, units: true, coerced: true });
        this.string(value, 'displayText', path, { max: MAX_ACTION_TEXT });
        this.string(value, 'text', path, { max: MAX_ACTION_TEXT });
        this.string(value, 'fillInText', path, { max: MAX_ACTION_TEXT });
        if (value.text !== undefined && value.displayText !== undefined) {
          this.add('error', 'invalid-value', path, 'A postback action cannot have both text and displayText.');
        }
        if (value.inputOption !== undefined) this.value(enumOf(...POSTBACK_INPUT_OPTIONS), value.inputOption, pointer(path, 'inputOption'), 'inputOption');
        return;
      case 'datetimepicker':
        this.string(value, 'data', path, { required: true, max: MAX_ACTION_DATA, units: true, coerced: true });
        this.picker(value, path);
        return;
      case 'clipboard':
        this.string(value, 'clipboardText', path, { required: true, max: MAX_CLIPBOARD_TEXT, units: true });
        return;
    }
  }

  altUri(value: unknown, path: string): void {
    if (value === undefined || value === null) return;
    if (!isObject(value)) {
      this.add('error', 'invalid-value', path, 'altUri must be an object with a desktop URI.');
      return;
    }
    for (const key of Object.keys(value)) {
      if (key !== 'desktop') this.add('error', 'unknown-property', pointer(path, key), `altUri has no property ${describe(key)}.`);
    }
    const desktop = value.desktop;
    if (desktop !== undefined && desktop !== null && !isActionUri(desktop, { schemes: DESKTOP_URI_SCHEMES, ascii: false })) {
      this.add('error', 'invalid-value', pointer(path, 'desktop'), `desktop must be an ${DESKTOP_URI_SCHEMES.join(', ')} URI; got ${describe(desktop)}.`);
    }
  }

  /** The mode of a datetimepicker, and its initial, min and max: their format, and their order. */
  picker(action: Json, path: string): void {
    const mode = action.mode;
    if (mode === undefined || mode === null) {
      this.add('error', 'missing-property', path, 'A datetimepicker action requires mode.');
      return;
    }
    if (typeof mode !== 'string' || !PICKER_MODES.includes(mode)) {
      this.value(enumOf(...PICKER_MODES), mode, pointer(path, 'mode'), 'mode');
      return;
    }
    const moments: Record<string, number | undefined> = {};
    for (const key of ['min', 'initial', 'max']) {
      const value = action[key];
      // LINE reads an empty string, like null, as not given.
      if (value === undefined || value === null || value === '') continue;
      const moment = typeof value === 'string' ? parsePickerValue(value, mode) : undefined;
      if (moment === undefined) {
        const range = mode === 'time' ? '' : ', from 1900-01-01 to 2100-12-31';
        this.add('error', 'invalid-value', pointer(path, key), `${key} must be ${PICKER_FORMATS[mode]} for mode ${mode}${range}; got ${describe(value)}.`);
        return;
      }
      moments[key] = moment;
    }
    const { min = -Infinity, initial, max = Infinity } = moments;
    if (min > max || (initial !== undefined && (initial < min || initial > max))) {
      this.add('error', 'invalid-value', path, 'min, initial and max must be in that order.');
    }
  }

  gradient(value: unknown, path: string): void {
    if (!isObject(value) || value.type !== 'linearGradient') {
      this.add('error', 'invalid-value', path, 'background must be an object of type linearGradient.');
      return;
    }
    const angle = parseAngle(value.angle);
    if (angle === undefined || angle < 0 || angle >= 360) {
      this.add('error', 'invalid-value', pointer(path, 'angle'), 'angle must be from "0deg" up to, but not including, "360deg".');
    }
    for (const key of ['startColor', 'endColor']) {
      if (!parseColor(value[key])) this.add('error', 'invalid-value', pointer(path, key), `${key} must be a #RRGGBB or #RRGGBBAA colour.`);
    }
    if (value.centerColor !== undefined && !parseColor(value.centerColor)) {
      this.add('error', 'invalid-value', pointer(path, 'centerColor'), 'centerColor must be a #RRGGBB or #RRGGBBAA colour.');
    }
    if (value.centerPosition !== undefined && parseLength(value.centerPosition, { percent: true })?.unit !== '%') {
      this.add('error', 'invalid-value', pointer(path, 'centerPosition'), 'centerPosition must be a percentage.');
    }
  }

  component(node: unknown, path: string, where: { parentLayout?: string; inText?: boolean; hero?: boolean; inside?: boolean; depth: number }): void {
    if (!isObject(node)) {
      this.add('error', 'invalid-type', path, 'A component must be an object.');
      return;
    }
    const type = node.type;
    const rules = typeof type === 'string' && Object.hasOwn(COMPONENT_RULES, type) ? COMPONENT_RULES[type] : undefined;
    if (!rules || typeof type !== 'string') {
      this.add('error', 'unknown-component', path, `Unknown component type ${describe(type)}.`);
      return;
    }

    if (type === 'span' && !where.inText) this.add('error', 'misplaced-component', path, 'A span can only be used in the contents of a text.');
    if (type !== 'span' && where.inText) this.add('error', 'misplaced-component', path, `The contents of a text can only hold spans; got ${type}.`);
    if (type === 'icon' && where.parentLayout !== 'baseline') {
      this.add('error', 'misplaced-component', path, 'An icon can only be used in a baseline box.');
    }
    if (type === 'video' && !where.hero) {
      this.add('error', 'misplaced-component', path, 'A video can only be the hero of a bubble.');
    }
    if (where.parentLayout === 'baseline' && !BASELINE_CONTENTS.includes(type)) {
      this.add('error', 'misplaced-component', path, `A baseline box can only hold ${BASELINE_CONTENTS.slice(0, 3).join(', ')}; got ${type}.`);
    }
    if (type === 'spacer' && where.inside) {
      this.add('error', 'misplaced-component', path, 'A spacer must be the first or the last component of its box.');
    }
    if (type === 'filler' || type === 'spacer') {
      this.add('warning', 'deprecated', path, `${type} is deprecated; use padding, margin or justifyContent instead.`);
    }

    for (const [key, value] of Object.entries(node)) {
      const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
      if (!rule) {
        this.add('error', 'unknown-property', pointer(path, key), `${type} has no property ${describe(key)}.`);
        continue;
      }
      if (value === undefined) continue;
      this.value(rule, value, pointer(path, key), key);
      if (key === 'action') this.action(value, pointer(path, key), type === 'button' || type === 'video' ? type : undefined);
      if (key === 'background') this.gradient(value, pointer(path, key));
    }
    for (const key of NOT_RENDERED[type] ?? []) {
      if (node[key] !== undefined && node[key] !== false) {
        this.add('warning', 'not-rendered', pointer(path, key), `${key} is accepted by LINE but not drawn by this preview.`);
      }
    }

    const require = (key: string) => {
      if (node[key] === undefined) this.add('error', 'missing-property', path, `${type} requires ${key}.`);
    };
    switch (type) {
      case 'box': {
        require('layout');
        const depth = where.depth + 1;
        if (depth === MAX_BOX_DEPTH + 1) this.add('error', 'too-deep', path, `Boxes can be nested at most ${MAX_BOX_DEPTH} levels deep.`);
        if (!Array.isArray(node.contents)) {
          this.add('error', node.contents === undefined ? 'missing-property' : 'invalid-type', path, 'box requires contents, an array of components.');
          return;
        }
        node.contents.forEach((child, i, all) => {
          const inside = i > 0 && i < all.length - 1;
          this.component(child, pointer(pointer(path, 'contents'), i), { parentLayout: String(node.layout), inside, depth });
        });
        return;
      }
      case 'text': {
        const hasSpans = Array.isArray(node.contents) && node.contents.length > 0;
        if (node.contents !== undefined && !Array.isArray(node.contents)) {
          this.add('error', 'invalid-type', pointer(path, 'contents'), 'contents must be an array of spans.');
        }
        if (Array.isArray(node.contents)) {
          node.contents.forEach((child, i) => this.component(child, pointer(pointer(path, 'contents'), i), { inText: true, depth: where.depth }));
        }
        if (!hasSpans && node.text === undefined) this.add('error', 'missing-property', path, 'text requires text or contents.');
        if (!hasSpans && node.text === '') this.add('error', 'invalid-value', pointer(path, 'text'), 'text must not be empty.');
        return;
      }
      case 'button':
        require('action');
        return;
      case 'span':
        if (node.text === undefined) this.add('error', 'missing-property', path, 'span requires text.');
        else if (node.text === '') this.add('error', 'invalid-value', pointer(path, 'text'), 'text must not be empty.');
        return;
      case 'image':
      case 'icon':
        require('url');
        return;
      case 'video':
        require('url');
        require('previewUrl');
        if (!isObject(node.altContent) || (node.altContent.type !== 'box' && node.altContent.type !== 'image')) {
          this.add('error', node.altContent === undefined ? 'missing-property' : 'invalid-value', path, 'video requires altContent, a box or an image.');
        } else {
          this.component(node.altContent, pointer(path, 'altContent'), { depth: where.depth });
        }
        this.add('warning', 'not-rendered', path, 'Video is not played in this preview; its altContent is shown instead.');
        return;
    }
  }

  bubble(node: unknown, path: string, inCarousel = false): void {
    if (!isObject(node) || node.type !== 'bubble') {
      this.add('error', 'invalid-type', path, 'Expected an object of type bubble.');
      return;
    }
    for (const key of Object.keys(node)) {
      if (!(BUBBLE_PROPERTIES as readonly string[]).includes(key)) {
        this.add('error', 'unknown-property', pointer(path, key), `bubble has no property ${describe(key)}.`);
      }
    }
    if (node.size !== undefined) this.value(enumOf(...BUBBLE_SIZES), node.size, pointer(path, 'size'), 'size');
    if (node.direction !== undefined) this.value(enumOf('ltr', 'rtl'), node.direction, pointer(path, 'direction'), 'direction');
    if (node.action !== undefined) this.action(node.action, pointer(path, 'action'));

    if (BLOCKS.every((name) => node[name] === undefined)) {
      this.add('error', 'missing-property', path, 'A bubble requires at least one of header, hero, body and footer.');
    }
    for (const name of BLOCKS) {
      const block = node[name];
      if (block === undefined) continue;
      const blockPath = pointer(path, name);
      if (name !== 'hero' && (!isObject(block) || block.type !== 'box')) {
        this.add('error', 'invalid-type', blockPath, `${name} must be a box.`);
        continue;
      }
      if (name === 'hero' && (!isObject(block) || !['box', 'image', 'video'].includes(String(block.type)))) {
        this.add('error', 'invalid-type', blockPath, 'hero must be a box, an image or a video.');
        continue;
      }
      if (name === 'hero' && isObject(block) && block.type === 'video') {
        // Both are LINE's rules, learnt from its validate endpoint.
        if (inCarousel) this.add('error', 'misplaced-component', blockPath, 'A video cannot be used in a carousel.');
        if (!['kilo', 'mega', 'giga'].includes(String(node.size ?? 'mega'))) {
          this.add('error', 'misplaced-component', blockPath, 'A video needs a bubble of size kilo, mega or giga.');
        }
      }
      this.component(block, blockPath, { hero: name === 'hero', depth: 0 });
    }

    if (node.styles !== undefined) {
      const stylesPath = pointer(path, 'styles');
      if (!isObject(node.styles)) {
        this.add('error', 'invalid-type', stylesPath, 'styles must be an object.');
        return;
      }
      for (const [name, style] of Object.entries(node.styles)) {
        const stylePath = pointer(stylesPath, name);
        if (!(BLOCKS as readonly string[]).includes(name)) {
          this.add('error', 'unknown-property', stylePath, `styles has no block ${describe(name)}.`);
          continue;
        }
        if (!isObject(style)) {
          this.add('error', 'invalid-type', stylePath, 'A block style must be an object.');
          continue;
        }
        this.blockStyle(style, stylePath);
      }
    }
  }

  blockStyle(style: Json, path: string): void {
    for (const [key, value] of Object.entries(style)) {
      const keyPath = pointer(path, key);
      if (key === 'backgroundColor' || key === 'separatorColor') this.value(color, value, keyPath, key);
      else if (key === 'separator') this.value(boolean, value, keyPath, key);
      else this.add('error', 'unknown-property', keyPath, `A block style has no property ${describe(key)}.`);
    }
  }

  container(node: unknown, path: string): void {
    if (!isObject(node)) {
      this.add('error', 'invalid-type', path, 'Expected a bubble or a carousel.');
      return;
    }
    if (node.type === 'bubble') {
      this.bubble(node, path);
    } else if (node.type === 'carousel') {
      if (!Array.isArray(node.contents) || node.contents.length === 0) {
        this.add('error', 'missing-property', path, 'carousel requires contents, a non-empty array of bubbles.');
        return;
      }
      const contentsPath = pointer(path, 'contents');
      if (node.contents.length > MAX_CAROUSEL_BUBBLES) {
        this.add('error', 'invalid-value', contentsPath, `A carousel can hold at most ${MAX_CAROUSEL_BUBBLES} bubbles; got ${node.contents.length}.`);
      }
      const sizes = new Set(node.contents.map((item) => (isObject(item) ? (item.size ?? 'mega') : undefined)));
      if (sizes.size > 1) this.add('error', 'invalid-value', contentsPath, 'The bubbles of a carousel must all have the same size.');
      node.contents.forEach((item, i) => this.bubble(item, pointer(contentsPath, i), true));
    } else {
      this.add('error', 'invalid-type', path, `Expected type bubble or carousel; got ${describe(node.type)}.`);
    }
  }
}

/**
 * Checks a Flex message (`{ type: "flex", altText, contents }`) or a bare
 * bubble / carousel. A string is parsed as JSON first. Returns every problem
 * found; an empty array means nothing was found, not that LINE will accept it.
 */
export function validate(input: unknown): Issue[] {
  const validator = new Validator();
  let value = input;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (error) {
      validator.add('error', 'invalid-json', '', `Not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
      return validator.issues;
    }
  }
  if (isObject(value) && value.type === 'flex') {
    // LINE refuses an altText of nothing but whitespace, a zero-width space included.
    if (value.altText === undefined || value.altText === null) {
      validator.add('error', 'missing-property', '', 'A flex message requires altText, a non-empty string.');
    } else if (validator.string(value, 'altText', '', { max: MAX_ALT_TEXT, units: true, coerced: true }) && typeof value.altText === 'string' && !/[^\s\u200b]/.test(value.altText)) {
      validator.add('error', 'invalid-value', '/altText', 'altText must not be blank.');
    }
    validator.container(value.contents, '/contents');
  } else {
    validator.container(value, '');
  }
  return validator.issues;
}
