// Element tree → HTML string, wrapped in a declarative shadow root.

import { resolveProfile, type Profile } from './profile.ts';
import { stylesheetFor } from './styles.ts';
import { buildTree, frameWidth, type VNode } from './tree.ts';

export interface RenderOptions {
  /** `"ios"` (default), `"simulator"`, or a custom profile. */
  profile?: Profile | string;
  /** Adds `data-path` (a JSON Pointer into the container) to every component. */
  annotate?: boolean;
  /**
   * Draws the chat around the message: its background and, beside a bubble,
   * the sender's picture. A number is the width of the phone's screen in px
   * (an iPhone 12 to 16 is 390); `true` makes the screen as wide as the element.
   */
  frame?: boolean | number;
}

export interface RenderToStringOptions extends RenderOptions {
  /** Custom element name to wrap the output in. Default `flex-message`. */
  tagName?: string;
  /** CSP nonce for the `<style>` element inside the shadow root. */
  nonce?: string;
}

const VOID = new Set(['br', 'img']);

export function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Collects per-element declarations into shared classes. The string output has
 * no `style` attributes, so it works under a Content-Security-Policy that
 * allows styles by nonce only.
 */
class StyleSink {
  private readonly classes = new Map<string, string>();

  classFor(style: Map<string, string>): string | undefined {
    if (style.size === 0) return undefined;
    let declarations = '';
    for (const [property, value] of style) declarations += `${property}:${value}!important;`;
    let name = this.classes.get(declarations);
    if (name === undefined) {
      name = `s${this.classes.size}`;
      this.classes.set(declarations, name);
    }
    return name;
  }

  css(): string {
    let css = '';
    for (const [declarations, name] of this.classes) css += `.${name}{${declarations}}`;
    return css;
  }
}

function serialize(node: VNode | string, sink: StyleSink): string {
  if (typeof node === 'string') return escapeText(node);
  const styleClass = sink.classFor(node.style);
  const classes = styleClass ? [...node.classes, styleClass] : node.classes;
  let html = `<${node.tag}`;
  if (classes.length > 0) html += ` class="${escapeAttribute(classes.join(' '))}"`;
  for (const [name, value] of Object.entries(node.attrs)) html += ` ${name}="${escapeAttribute(value)}"`;
  html += '>';
  if (VOID.has(node.tag)) return html;
  for (const child of node.children) html += serialize(child, sink);
  return `${html}</${node.tag}>`;
}

const TAG_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;

/**
 * Renders a Flex message (or a bare bubble / carousel) to static HTML: a
 * custom element holding a declarative shadow root. It needs no JavaScript to
 * display, and the page's CSS cannot reach inside it.
 */
export function renderToString(input: unknown, options: RenderToStringOptions = {}): string {
  const profile = resolveProfile(options.profile);
  const tagName = options.tagName !== undefined && TAG_NAME.test(options.tagName) ? options.tagName : 'flex-message';
  const sink = new StyleSink();
  const body = serialize(buildTree(input, { profile, annotate: options.annotate, frame: options.frame }), sink);
  const framed = options.frame === undefined || options.frame === false ? '' : ` frame="${frameWidth(options.frame) ?? ''}"`;
  const nonce = options.nonce === undefined ? '' : ` nonce="${escapeAttribute(options.nonce)}"`;
  // A stylesheet never contains "</style", but this keeps that true by construction.
  const css = `${stylesheetFor(profile)}\n${sink.css()}`.replace(/<\//g, '<\\/');
  return (
    `<${tagName} profile="${escapeAttribute(profile.name)}"${framed}>` +
    `<template shadowrootmode="open"><style${nonce}>${css}</style>${body}</template>` +
    `</${tagName}>`
  );
}

export interface RenderDocumentOptions extends RenderToStringOptions {
  /** Page background. Default is a LINE-like chat blue-grey. */
  background?: string;
  /** Space around the message, in px. Default 0. */
  padding?: number;
  lang?: string;
}

const SAFE_BACKGROUND = /^#[0-9a-fA-F]{3,8}$|^transparent$/;
const SAFE_LANG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/** A complete HTML page showing one message; meant for screenshots and tests. */
export function renderDocument(input: unknown, options: RenderDocumentOptions = {}): string {
  const background = options.background !== undefined && SAFE_BACKGROUND.test(options.background) ? options.background : '#8cabd9';
  const padding = typeof options.padding === 'number' && options.padding >= 0 ? options.padding : 0;
  const lang = options.lang !== undefined && SAFE_LANG.test(options.lang) ? options.lang : 'en';
  const nonce = options.nonce === undefined ? '' : ` nonce="${escapeAttribute(options.nonce)}"`;
  return (
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style${nonce}>html,body{margin:0}body{background:${background};padding:${padding}px}</style></head>` +
    `<body>${renderToString(input, options)}</body></html>`
  );
}
