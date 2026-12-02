// Element tree → live DOM.

import type { RenderOptions } from './html.ts';
import { resolveProfile } from './profile.ts';
import { buildTree, type VNode } from './tree.ts';
import type { FlexAction } from './types.ts';

export interface ActionTarget {
  /** The action as the message has it. It is not validated: check a property before relying on it. */
  action: FlexAction;
  /** JSON Pointer of the component within the container. */
  path: string;
}

const actions = new WeakMap<Element, ActionTarget>();

/** The action of the nearest component at or above `element`, if any. */
export function actionAt(element: Element | null, within: Node): ActionTarget | undefined {
  for (let el = element; el && el !== within; el = el.parentElement) {
    const target = actions.get(el);
    if (target) return target;
  }
  return undefined;
}

function create(node: VNode, doc: Document): HTMLElement {
  const el = doc.createElement(node.tag);
  if (node.classes.length > 0) el.className = node.classes.join(' ');
  // Set through the CSSOM, which a Content-Security-Policy does not restrict.
  for (const [property, value] of node.style) el.style.setProperty(property, value);
  for (const [name, value] of Object.entries(node.attrs)) el.setAttribute(name, value);
  for (const child of node.children) {
    el.appendChild(typeof child === 'string' ? doc.createTextNode(child) : create(child, doc));
  }
  if (node.action) actions.set(el, node.action);
  return el;
}

/**
 * Renders a Flex message (or a bare bubble / carousel) to a detached element.
 * It carries no styles of its own: put it in a shadow root next to
 * `stylesheetFor(profile)`, which is what `<flex-message>` does.
 */
export function renderToElement(input: unknown, options: RenderOptions = {}, doc: Document = document): HTMLElement {
  const profile = resolveProfile(options.profile);
  return create(buildTree(input, { profile, annotate: options.annotate, frame: options.frame }), doc);
}
