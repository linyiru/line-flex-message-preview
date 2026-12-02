// <flex-message>: a preview of one Flex message, isolated in a shadow root.
//
//   <flex-message>
//     <script type="application/json">{ "type": "bubble", ... }</script>
//   </flex-message>
//
//   element.message = { type: 'flex', altText: '...', contents: { ... } };
//
// Importing this module defines nothing; call defineFlexMessageElement(), or
// import the `define` entry, which does it for you.

import { actionAt, renderToElement, type ActionTarget } from './dom.ts';
import { resolveProfile, type Profile } from './profile.ts';
import { stylesheetFor } from './styles.ts';
import { containerOf, frameWidth } from './tree.ts';
import { validate, type Issue } from './validate.ts';

export interface FlexMessageRenderDetail {
  /** Problems found in the message; see validate(). */
  issues: readonly Issue[];
}

export type FlexMessageActionDetail = ActionTarget;

declare global {
  interface HTMLElementEventMap {
    'flex-message-render': CustomEvent<FlexMessageRenderDetail>;
    'flex-message-action': CustomEvent<FlexMessageActionDetail>;
  }
}

// So that importing this module on a server (where there is no DOM) is harmless.
const Base: typeof HTMLElement = globalThis.HTMLElement ?? (class {} as unknown as typeof HTMLElement);

const sheets = new WeakMap<Profile, CSSStyleSheet>();

function applyStyles(root: ShadowRoot, profile: Profile): void {
  const css = stylesheetFor(profile);
  if ('adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
    // One stylesheet object shared by every instance using this profile.
    let sheet = sheets.get(profile);
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      sheets.set(profile, sheet);
    }
    root.adoptedStyleSheets = [sheet];
    return;
  }
  const style = document.createElement('style');
  style.textContent = css;
  (root as ShadowRoot).append(style);
}

export class FlexMessageElement extends Base {
  static readonly observedAttributes = ['profile', 'annotate', 'frame'];

  #message: unknown = undefined;
  #hasMessage = false;
  #issues: readonly Issue[] = [];
  #root: ShadowRoot | undefined;
  #observer: MutationObserver | undefined;
  #scheduled = false;
  #profile: Profile | undefined;

  /**
   * The message to show: a Flex message, a bare bubble or carousel, or any of
   * those as a JSON string. Setting it re-renders. `null` or `undefined` goes
   * back to the JSON in a child `<script type="application/json">`, if any.
   */
  get message(): unknown {
    return this.#message;
  }

  set message(value: unknown) {
    this.#message = value ?? undefined;
    this.#hasMessage = value !== null && value !== undefined;
    this.#schedule();
  }

  /** A custom metrics profile; overrides the `profile` attribute. */
  get profile(): Profile | undefined {
    return this.#profile;
  }

  set profile(value: Profile | undefined) {
    this.#profile = value ?? undefined;
    this.#schedule();
  }

  /** Problems found in the message at the last render. */
  get issues(): readonly Issue[] {
    return this.#issues;
  }

  connectedCallback(): void {
    // A property set before the element was defined would otherwise shadow the accessor.
    for (const name of ['message', 'profile'] as const) {
      if (Object.hasOwn(this, name)) {
        const value = (this as unknown as Record<string, unknown>)[name];
        delete (this as unknown as Record<string, unknown>)[name];
        (this as unknown as Record<string, unknown>)[name] = value;
      }
    }
    if (!this.#root) {
      // Reuse a declarative shadow root left by renderToString(), if there is one.
      this.#root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
      this.#root.addEventListener('click', this.#onClick);
      // `error` does not bubble, hence the capture. A URL that fails to load
      // (common while it is being typed) leaves its space, not a broken-image icon.
      this.#root.addEventListener('error', this.#onError, true);
    }
    this.#observer ??= new MutationObserver(() => {
      if (!this.#hasMessage) this.#schedule();
    });
    this.#observer.observe(this, { childList: true, characterData: true, subtree: true });
    this.#schedule();
  }

  disconnectedCallback(): void {
    this.#observer?.disconnect();
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (before !== after) this.#schedule();
  }

  /** Renders now instead of at the next microtask. */
  render(): void {
    this.#scheduled = false;
    const root = this.#root;
    if (!root) return;

    let source: unknown = this.#message;
    if (!this.#hasMessage) {
      const script = this.querySelector(':scope > script[type="application/json"]');
      source = script?.textContent?.trim() || undefined;
      // Server-rendered content and nothing to replace it with: leave it alone.
      if (source === undefined && root.childElementCount > 0 && !root.querySelector('.root[data-rendered]')) return;
    }

    let parsed: unknown = source;
    let issues: Issue[] = [];
    if (typeof source === 'string') {
      try {
        parsed = JSON.parse(source);
      } catch {
        parsed = undefined;
      }
    }
    if (source !== undefined) issues = validate(source);

    const profile = this.#profile ?? resolveProfile(this.getAttribute('profile'));
    const frame = this.getAttribute('frame');
    const content = renderToElement(parsed, { profile, annotate: this.hasAttribute('annotate'), frame: frame === null ? false : (frameWidth(frame) ?? true) }, this.ownerDocument);
    content.setAttribute('data-rendered', '');
    if (source !== undefined && !containerOf(parsed)?.type) {
      const error = this.ownerDocument.createElement('div');
      error.className = 'error';
      error.setAttribute('part', 'error');
      error.textContent = issues[0]?.message ?? 'Not a Flex message.';
      content.append(error);
    }

    root.replaceChildren();
    applyStyles(root, profile);
    root.append(content);

    this.#issues = Object.freeze(issues);
    this.dispatchEvent(new CustomEvent('flex-message-render', { detail: { issues: this.#issues } }));
  }

  #schedule(): void {
    if (this.#scheduled || !this.#root) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      if (this.#scheduled) this.render();
    });
  }

  #onError = (event: Event): void => {
    if (event.target instanceof HTMLImageElement) event.target.style.visibility = 'hidden';
  };

  // A preview never navigates or sends anything: taps are only reported.
  #onClick = (event: Event): void => {
    const root = this.#root;
    if (!root || !(event.target instanceof Element)) return;
    const target = actionAt(event.target, root);
    if (!target) return;
    this.dispatchEvent(new CustomEvent('flex-message-action', { detail: target, bubbles: true, composed: true }));
  };
}

/** Registers the element. Safe to call more than once and on a server. */
export function defineFlexMessageElement(tagName = 'flex-message'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) customElements.define(tagName, FlexMessageElement);
}

declare global {
  interface HTMLElementTagNameMap {
    'flex-message': FlexMessageElement;
  }
}
