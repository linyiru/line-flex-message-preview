// Flex JSON → a small element tree.
//
// Both outputs (live DOM and HTML string) are produced from this one tree, so
// they cannot drift apart. The builder is tolerant: a value it cannot parse is
// dropped and the default applies, and it never throws on malformed input.
// Use validate() to find out what was wrong.

import type { Profile, Sides } from './profile.ts';
import type { FlexAction } from './types.ts';
import {
  cssLength,
  isNonNegativeInteger,
  isObject,
  lookup,
  parseAngle,
  parseAspectRatio,
  parseColor,
  parseHttpsUrl,
  parseLength,
} from './values.ts';

export interface VNode {
  tag: string;
  classes: string[];
  /** CSS declarations in insertion order. Values are always generated, never raw input. */
  style: Map<string, string>;
  attrs: Record<string, string>;
  children: (VNode | string)[];
  /** The action a tap on this element would trigger, and where it is in the JSON. */
  action?: { action: FlexAction; path: string };
}

export interface TreeOptions {
  profile: Profile;
  /** Adds `data-path` (a JSON Pointer into the container) to every component. */
  annotate?: boolean;
  /**
   * Draws the chat around the message: its background and, beside a bubble,
   * the sender's picture. A number is the width of the phone's screen in px;
   * `true` makes the screen as wide as the element.
   */
  frame?: boolean | number;
}

/** The screen width a `frame` option or attribute asks for, if it names one. */
export function frameWidth(frame: unknown): number | undefined {
  const width = typeof frame === 'string' && frame.trim() !== '' ? Number(frame) : frame;
  return typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= 4096 ? width : undefined;
}

type Json = Record<string, unknown>;
type Layout = 'vertical' | 'horizontal' | 'baseline';

interface Parent {
  layout: Layout;
  /** True for the root component of a header, hero, body or footer block. */
  block: boolean;
  /** Resolved `spacing` of the parent box as a CSS length, if any. */
  spacing?: string;
  /** Whether that spacing was given as a keyword (`md`) rather than in px. */
  spacingKeyword?: boolean;
  /** Type of the sibling just before this component. */
  previous?: unknown;
  index: number;
  /** Default padding a block gives its root box. */
  padding?: Sides;
}

interface Ctx {
  profile: Profile;
  annotate: boolean;
  /** Inside a `position: absolute` component. */
  inAbsolute: boolean;
}

const ZWSP = '\u200b';

function h(tag: string, classes: string[], children: (VNode | string)[] = []): VNode {
  return { tag, classes, style: new Map(), attrs: {}, children };
}

function px(n: number): string {
  return `${n}px`;
}

/** A spacing keyword or a px / % length → CSS length. */
function spacingValue(value: unknown, profile: Profile, percent = false): string | undefined {
  const keyword = lookup(profile.spacing, value);
  if (keyword !== undefined) return px(keyword);
  const length = parseLength(value, { percent });
  return length && cssLength(length);
}

function fontSizeValue(value: unknown, profile: Profile): string | undefined {
  const keyword = lookup(profile.textSize, value);
  if (keyword !== undefined) return px(keyword);
  const length = parseLength(value);
  return length && length.n >= 0 ? cssLength(length) : undefined;
}

function isAbsolute(node: Json): boolean {
  return node.position === 'absolute';
}

function setAction(v: VNode, node: Json, path: string): void {
  if (isObject(node.action) && typeof node.action.type === 'string') {
    // As the message has it: reported, not validated, so its properties may not be what the type says.
    v.action = { action: node.action as unknown as FlexAction, path };
    v.classes.push('act');
  }
}

/** margin, flex, position, offsets and gravity: what most components share. */
function applyCommon(v: VNode, node: Json, parent: Parent, ctx: Ctx, opts: { flex?: 'none' | 'auto' } = {}): void {
  const { profile } = ctx;
  const absolute = isAbsolute(node);
  const vertical = parent.layout === 'vertical';

  // Space before this component: its own margin, else the parent's spacing.
  if (!absolute) {
    const own = node.margin === undefined ? undefined : spacingValue(node.margin, profile);
    // Keyword spacing skips fillers and spacers; px spacing does not. Both as
    // the Simulator's stylesheet has it. The Simulator also skips whatever
    // follows a spacer, which a phone does not.
    const gapless = node.type === 'filler' || node.type === 'spacer' || (parent.previous === 'spacer' && !profile.spacingAfterSpacer);
    const skip = parent.index === 0 || (gapless && parent.spacingKeyword === true);
    const inherited = skip ? undefined : parent.spacing;
    const margin = own ?? (node.margin === undefined ? inherited : undefined);
    if (margin !== undefined) v.style.set(vertical ? 'margin-block-start' : 'margin-inline-start', margin);
  }

  if (parent.block) {
    v.style.set('flex', '1 0 auto');
  } else if (opts.flex === 'none') {
    v.style.set('flex', 'none');
  } else if (isNonNegativeInteger(node.flex)) {
    if (node.flex === 0) v.style.set('flex', 'none');
    else v.style.set('flex', vertical ? `${node.flex} 0 auto` : `${node.flex} 0 0px`);
  }

  if (absolute) v.classes.push('abs');
  const offsets: [string, string][] = [
    ['offsetTop', 'top'],
    ['offsetBottom', 'bottom'],
    ['offsetStart', 'inset-inline-start'],
    ['offsetEnd', 'inset-inline-end'],
  ];
  for (const [key, property] of offsets) {
    const value = spacingValue(node[key], profile, true);
    if (value !== undefined) v.style.set(property, value);
  }

  if (node.gravity === 'center') v.style.set('justify-content', 'center');
  if (node.gravity === 'bottom') v.style.set('justify-content', 'flex-end');
}

function applyTextStyle(v: VNode, node: Json, profile: Profile): void {
  const size = fontSizeValue(node.size, profile);
  if (size !== undefined) v.style.set('font-size', size);
  if (node.weight === 'bold') v.style.set('font-weight', '700');
  if (node.weight === 'regular') v.style.set('font-weight', '400');
  if (node.style === 'italic') v.style.set('font-style', 'italic');
  if (node.style === 'normal') v.style.set('font-style', 'normal');
  if (node.decoration === 'underline') v.style.set('text-decoration', 'underline');
  if (node.decoration === 'line-through') v.style.set('text-decoration', 'line-through');
  if (node.decoration === 'none') v.style.set('text-decoration', 'none');
  const color = parseColor(node.color);
  if (color) v.style.set('color', color);
}

const JUSTIFY = new Set(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly']);
const ALIGN = new Set(['flex-start', 'center', 'flex-end']);

function box(node: Json, parent: Parent, path: string, ctx: Ctx): VNode {
  const { profile } = ctx;
  const layout: Layout = node.layout === 'horizontal' || node.layout === 'baseline' ? node.layout : 'vertical';
  const v = h('div', ['c', 'box', layout === 'vertical' ? 'v' : 'h']);
  if (layout === 'baseline') v.classes.push('bl');

  const width = parseLength(node.width, { percent: true });
  const height = parseLength(node.height, { percent: true });
  // A fixed size along the parent's main axis takes the box out of flex sizing.
  const fixedMain = !parent.block && (parent.layout === 'vertical' ? height !== undefined : width !== undefined);
  applyCommon(v, node, parent, ctx, fixedMain ? { flex: 'none' } : {});
  setAction(v, node, path);

  const absolute = isAbsolute(node);
  // A row fills its parent's width even when the parent does not stretch it.
  if (layout !== 'vertical' && parent.layout === 'vertical' && !absolute && !ctx.inAbsolute && !width) {
    v.classes.push('fill');
  }

  // Padding: the block's default, then paddingAll, then the individual sides.
  const sides: (string | undefined)[] = parent.padding ? parent.padding.map(px) : [undefined, undefined, undefined, undefined];
  const all = spacingValue(node.paddingAll, profile, true);
  if (all !== undefined) sides.fill(all);
  const sideKeys = ['paddingTop', 'paddingEnd', 'paddingBottom', 'paddingStart'];
  const sideProperties = ['padding-block-start', 'padding-inline-end', 'padding-block-end', 'padding-inline-start'];
  sideKeys.forEach((key, i) => {
    const value = spacingValue(node[key], profile, true);
    if (value !== undefined) sides[i] = value;
  });
  sides.forEach((value, i) => {
    if (value !== undefined) v.style.set(sideProperties[i] as string, value);
  });

  const backgroundColor = parseColor(node.backgroundColor);
  if (backgroundColor) v.style.set('background-color', backgroundColor);
  const gradient = linearGradient(node.background);
  if (gradient) v.style.set('background-image', gradient);

  const borderColor = parseColor(node.borderColor);
  if (borderColor) v.style.set('border-color', borderColor);
  const borderKeyword = lookup(profile.borderWidth, node.borderWidth);
  const borderWidth = borderKeyword !== undefined ? px(borderKeyword) : spacingLength(node.borderWidth);
  if (borderWidth !== undefined) v.style.set('border-width', borderWidth);

  const radiusKeyword = lookup(profile.cornerRadius, node.cornerRadius);
  const radius = radiusKeyword !== undefined ? px(radiusKeyword) : spacingLength(node.cornerRadius);
  if (radius !== undefined) v.style.set('border-radius', radius);

  if (width) v.style.set('width', cssLength(width));
  if (height) v.style.set('height', cssLength(height));
  const maxWidth = parseLength(node.maxWidth, { percent: true });
  if (maxWidth) v.style.set('max-width', cssLength(maxWidth));
  const maxHeight = parseLength(node.maxHeight, { percent: true });
  if (maxHeight) v.style.set('max-height', cssLength(maxHeight));

  if (typeof node.justifyContent === 'string' && JUSTIFY.has(node.justifyContent)) {
    v.style.set('justify-content', node.justifyContent);
  }
  if (typeof node.alignItems === 'string' && ALIGN.has(node.alignItems)) {
    v.style.set('align-items', node.alignItems);
  }

  const spacingKeyword = lookup(profile.spacing, node.spacing);
  const spacing = spacingKeyword !== undefined ? (spacingKeyword > 0 ? px(spacingKeyword) : undefined) : spacingLength(node.spacing);
  const childCtx: Ctx = absolute && !ctx.inAbsolute ? { ...ctx, inAbsolute: true } : ctx;
  const contents = Array.isArray(node.contents) ? node.contents : [];
  contents.forEach((child, index) => {
    const previous = index > 0 && isObject(contents[index - 1]) ? (contents[index - 1] as Json).type : undefined;
    const childParent: Parent = { layout, block: false, spacing, spacingKeyword: spacingKeyword !== undefined, index, previous };
    const rendered = component(child, childParent, `${path}/contents/${index}`, childCtx);
    if (rendered) v.children.push(rendered);
  });
  return v;
}

/** A non-negative px length. */
function spacingLength(value: unknown): string | undefined {
  const length = parseLength(value);
  return length && length.n >= 0 ? cssLength(length) : undefined;
}

function linearGradient(background: unknown): string | undefined {
  if (!isObject(background) || background.type !== 'linearGradient') return undefined;
  const angle = parseAngle(background.angle);
  const start = parseColor(background.startColor);
  const end = parseColor(background.endColor);
  if (angle === undefined || !start || !end) return undefined;
  const stops = [`${start} 0%`];
  if (background.centerColor !== undefined) {
    const center = parseColor(background.centerColor);
    const position = parseLength(background.centerPosition ?? '50%', { percent: true });
    if (!center || !position || position.unit !== '%') return undefined;
    stops.push(`${center} ${cssLength(position)}`);
  }
  stops.push(`${end} 100%`);
  return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
}

function span(node: unknown, profile: Profile): VNode | undefined {
  if (!isObject(node) || node.type !== 'span') return undefined;
  const v = h('span', ['span'], [typeof node.text === 'string' ? node.text : '']);
  applyTextStyle(v, node, profile);
  return v;
}

function text(node: Json, parent: Parent, path: string, ctx: Ctx): VNode {
  const { profile } = ctx;
  // One line at most and no line break in it: a phone cuts it off like text
  // that does not wrap, in the middle of a word if need be.
  const oneLine = profile.maxLines && node.maxLines === 1 && !(typeof node.text === 'string' && node.text.includes('\n'));
  const wrap = node.wrap === true && !oneLine;
  const v = h('div', ['c', 'text']);
  if (wrap) v.classes.push('wrap');
  applyCommon(v, node, parent, ctx);
  applyTextStyle(v, node, profile);
  setAction(v, node, path);
  if (node.align === 'center') v.style.set('text-align', 'center');
  if (node.align === 'end') v.style.set('text-align', 'end');

  const decorate = (p: VNode): VNode => {
    if (!wrap) return p;
    if (profile.maxLines && isNonNegativeInteger(node.maxLines) && node.maxLines > 0) {
      p.classes.push('clamp');
      p.style.set('-webkit-line-clamp', String(node.maxLines));
    }
    if (profile.lineSpacing) {
      const spacing = parseLength(node.lineSpacing);
      if (spacing && spacing.n > 0) {
        // Extra space between lines only: every line box grows, and the half
        // that lands above the first and below the last line is pulled back in.
        p.style.set('--ls', cssLength(spacing));
        p.style.set('margin-block', `${spacing.n / -2}px`);
      }
    }
    return p;
  };

  const spans = Array.isArray(node.contents) ? node.contents.map((s) => span(s, profile)).filter((s) => s !== undefined) : [];
  if (spans.length > 0) {
    // With spans present the component's own `text` is not shown.
    v.children.push(decorate(h('p', [], spans)));
    return v;
  }

  const lines = (typeof node.text === 'string' ? node.text : '').split('\n');
  if (!wrap) {
    if (profile.unwrappedLineBreaks) {
      // Each line is cut off on its own.
      for (const line of lines) v.children.push(h('p', [], line === '' ? [] : [line]));
    } else {
      // One line whatever the text holds: a line break shows as a space.
      const line = lines.join(' ');
      v.children.push(h('p', [], line === '' ? [] : [line]));
    }
    return v;
  }
  // Wrapped: one paragraph, so that maxLines counts across explicit line breaks.
  const children: (VNode | string)[] = [];
  lines.forEach((line, i) => {
    if (i > 0) children.push(h('br', []));
    if (line !== '') children.push(line);
    else if (i === lines.length - 1 && i > 0) children.push(ZWSP);
  });
  v.children.push(decorate(h('p', [], children)));
  return v;
}

function image(node: Json, parent: Parent, path: string, ctx: Ctx): VNode {
  const { profile } = ctx;
  const v = h('div', ['c', 'image']);
  applyCommon(v, node, parent, ctx);
  setAction(v, node, path);
  if (node.align === 'start') v.style.set('align-items', 'flex-start');
  if (node.align === 'end') v.style.set('align-items', 'flex-end');

  const frame = h('div', ['frame']);
  const size = node.size ?? 'md';
  const full = size === 'full';
  const keyword = lookup(profile.imageSize, size);
  const length = parseLength(size, { percent: true });
  if (full) frame.style.set('width', '100%');
  else if (keyword !== undefined) frame.style.set('width', px(keyword));
  else if (length && length.n >= 0) frame.style.set('width', cssLength(length));
  else frame.style.set('width', px(profile.imageSize.md));
  if (full && (isAbsolute(node) || (parent.layout !== 'vertical' && node.flex === 0))) v.style.set('width', '100%');

  const [w, hgt] = parseAspectRatio(node.aspectRatio) ?? [1, 1];
  frame.style.set('aspect-ratio', `${w} / ${hgt}`);
  const backgroundColor = parseColor(node.backgroundColor);
  if (backgroundColor) frame.style.set('background-color', backgroundColor);

  const url = parseHttpsUrl(node.url);
  if (url) {
    const img = h('img', [node.aspectMode === 'cover' ? 'cover' : 'fit']);
    img.attrs = { src: url, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' };
    frame.children.push(img);
  }
  v.children.push(frame);
  return v;
}

function button(node: Json, parent: Parent, path: string, ctx: Ctx): VNode {
  const v = h('div', ['c', 'button']);
  applyCommon(v, node, parent, ctx);
  setAction(v, node, path);
  const style = node.style === 'primary' || node.style === 'secondary' ? node.style : 'link';
  const face = h('div', ['btn', style]);
  if (node.height === 'sm') face.classes.push('sm');
  const color = parseColor(node.color);
  if (color) face.style.set(style === 'link' ? 'color' : 'background-color', color);
  const label = isObject(node.action) && typeof node.action.label === 'string' ? node.action.label : '';
  face.children.push(h('div', ['label'], label === '' ? [] : [label]));
  v.children.push(face);
  return v;
}

function icon(node: Json, parent: Parent, ctx: Ctx): VNode {
  const v = h('div', ['c', 'icon']);
  applyCommon(v, node, parent, ctx, { flex: 'none' });
  const size = fontSizeValue(node.size, ctx.profile);
  if (size !== undefined) v.style.set('font-size', size);
  const [w, hgt] = parseAspectRatio(node.aspectRatio) ?? [1, 1];
  const url = parseHttpsUrl(node.url);
  const glyph = h(url ? 'img' : 'span', ['ico']);
  if (url) glyph.attrs = { src: url, alt: '', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' };
  glyph.style.set('width', `${w / hgt}em`);
  v.children.push(h('div', [], [glyph]));
  return v;
}

function separator(node: Json, parent: Parent, ctx: Ctx): VNode {
  const v = h('div', ['c', 'sep']);
  applyCommon(v, { type: 'separator', margin: node.margin }, parent, ctx, { flex: 'none' });
  const color = parseColor(node.color);
  if (color) v.style.set('color', color);
  return v;
}

function filler(node: Json, parent: Parent, ctx: Ctx): VNode {
  const v = h('div', ['c', 'filler']);
  applyCommon(v, { type: 'filler', flex: node.flex }, parent, ctx);
  return v;
}

/**
 * A fixed gap. LINE no longer documents this component but still accepts it;
 * the sizes are the spacing keywords, `md` when none is given.
 */
function spacer(node: Json, parent: Parent, ctx: Ctx): VNode {
  const v = h('div', ['c', 'spacer']);
  applyCommon(v, { type: 'spacer' }, parent, ctx, { flex: 'none' });
  const size = px(lookup(ctx.profile.spacing, node.size) ?? ctx.profile.spacing.md);
  const vertical = parent.layout === 'vertical';
  v.style.set('width', vertical ? '1px' : size);
  v.style.set('height', vertical ? size : '1px');
  return v;
}

function component(node: unknown, parent: Parent, path: string, ctx: Ctx): VNode | undefined {
  if (!isObject(node)) return undefined;
  let v: VNode | undefined;
  switch (node.type) {
    case 'box':
      v = box(node, parent, path, ctx);
      break;
    case 'text':
      v = text(node, parent, path, ctx);
      break;
    case 'image':
      v = image(node, parent, path, ctx);
      break;
    case 'button':
      v = button(node, parent, path, ctx);
      break;
    case 'icon':
      v = icon(node, parent, ctx);
      break;
    case 'separator':
      v = separator(node, parent, ctx);
      break;
    case 'filler':
      v = filler(node, parent, ctx);
      break;
    case 'spacer':
      v = spacer(node, parent, ctx);
      break;
    case 'video':
      // No playback in a preview: the alternative content stands in for the
      // video, and is addressed by the video's own path.
      v = component(node.altContent, parent, path, ctx);
      if (!v) return undefined;
      setAction(v, node, path);
      break;
    default:
      return undefined;
  }
  if (ctx.annotate) v.attrs['data-path'] = path;
  return v;
}

const BLOCKS = ['header', 'hero', 'body', 'footer'] as const;

function bubble(node: Json, path: string, ctx: Ctx): VNode {
  const { profile } = ctx;
  const metrics = lookup(profile.bubble, node.size) ?? profile.bubble.mega;
  const rtl = node.direction === 'rtl';
  const styles = isObject(node.styles) ? node.styles : {};

  const card = h('div', ['card']);
  card.attrs.dir = rtl ? 'rtl' : 'ltr';
  card.style.set('border-radius', px(metrics.cornerRadius));
  if (metrics.inset > 0) card.style.set('margin-inline', px(metrics.inset));
  setAction(card, node, path);

  const hasFooter = isObject(node.footer);
  for (const name of BLOCKS) {
    const root = node[name];
    if (!isObject(root)) continue;
    const style = isObject(styles[name]) ? (styles[name] as Json) : {};
    if (style.separator === true && card.children.length > 0) {
      const line = h('div', ['sep']);
      const color = parseColor(style.separatorColor);
      if (color) line.style.set('color', color);
      card.children.push(line);
    }
    const block = h('div', ['block', name]);
    const background = parseColor(style.backgroundColor);
    if (background) block.style.set('background-color', background);

    let padding: Sides | undefined;
    if (name === 'header') padding = metrics.headerPadding;
    if (name === 'footer') padding = metrics.footerPadding;
    if (name === 'body') {
      const [top, end, bottom, start] = metrics.bodyPadding;
      padding = [top, end, hasFooter ? metrics.bodyPaddingBottomWithFooter : bottom, start];
    }
    const rendered = component(root, { layout: 'vertical', block: true, index: 0, padding }, `${path}/${name}`, ctx);
    if (rendered) block.children.push(rendered);
    card.children.push(block);
  }

  const v = h('div', ['bubble'], [card]);
  v.style.set('max-width', px(metrics.maxWidth));
  if (ctx.annotate) v.attrs['data-path'] = path;
  return v;
}

function carousel(node: Json, ctx: Ctx): VNode {
  const { carousel: metrics } = ctx.profile;
  const track = h('div', ['track']);
  const contents = Array.isArray(node.contents) ? node.contents : [];
  contents.forEach((item, index) => {
    if (!isObject(item) || item.type !== 'bubble') return;
    const v = bubble(item, `/contents/${index}`, ctx);
    const share = metrics.itemWidthPercent;
    const gaps = metrics.itemWidthExcludesGaps ? ((metrics.leadingGap + metrics.trailingGap) * share) / 100 : 0;
    v.style.set('width', gaps > 0 ? `calc(${share}% - ${px(Math.round(gaps * 100) / 100)})` : `${share}%`);
    v.style.set('margin-inline-start', px(track.children.length === 0 ? metrics.leadingGap : metrics.gap));
    track.children.push(v);
  });
  const tail = h('div', ['tail']);
  tail.style.set('width', px(metrics.trailingGap));
  track.children.push(tail);
  return h('div', ['carousel'], [track]);
}

/** Accepts a Flex message (`{ type: "flex", contents }`) or a bare container. */
export function containerOf(input: unknown): Json | undefined {
  if (!isObject(input)) return undefined;
  if (input.type === 'flex') return isObject(input.contents) ? input.contents : undefined;
  return input;
}

/**
 * Builds the element tree for a message. Returns an empty root when the input
 * is not a bubble or a carousel.
 */
export function buildTree(input: unknown, options: TreeOptions): VNode {
  const ctx: Ctx = { profile: options.profile, annotate: options.annotate === true, inAbsolute: false };
  const root = h('div', ['root']);
  const container = containerOf(input);
  let message: VNode | undefined;
  if (container?.type === 'bubble') message = bubble(container, '', ctx);
  else if (container?.type === 'carousel') message = carousel(container, ctx);
  if (!message) return root;
  if (options.frame === undefined || options.frame === false) {
    root.children.push(message);
    return root;
  }

  const { frame } = options.profile;
  const screen = h('div', ['screen']);
  const width = frameWidth(options.frame);
  if (width !== undefined) screen.style.set('width', px(width));
  screen.style.set('padding-block', px(frame.padding));
  // A phone shows the sender's picture beside a bubble, but not beside a giga
  // bubble or a carousel, which run from one edge of the screen to the other.
  if (container?.type === 'bubble' && container.size !== 'giga') {
    const sender = h('div', ['sender']);
    sender.style.set('width', px(frame.sender.size));
    sender.style.set('height', px(frame.sender.size));
    sender.style.set('margin-inline', `${px(frame.sender.inset)} ${px(frame.sender.gap)}`);
    screen.children.push(sender);
    message.style.set('margin-block-start', px(frame.sender.rise));
  }
  screen.children.push(message);
  root.children.push(screen);
  return root;
}
