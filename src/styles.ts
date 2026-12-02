// The stylesheet that lives inside the shadow root.
//
// It holds layout rules only. Everything that depends on the message (sizes,
// colours, spacing) is computed in tree.ts and set per element, so the rules
// here stay few and the metrics stay in one place (profile.ts).

import type { Profile } from './profile.ts';

/** Font stack used unless the host sets `--flex-message-font-family`. */
export const DEFAULT_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Roboto, "Segoe UI", "Noto Sans", sans-serif';

const cache = new WeakMap<Profile, string>();

export function stylesheetFor(profile: Profile): string {
  let css = cache.get(profile);
  if (css === undefined) {
    css = build(profile);
    cache.set(profile, css);
  }
  return css;
}

function build(profile: Profile): string {
  const { button } = profile;
  // With lineSpacing on, each line box grows by --ls (set per paragraph).
  const lineHeight = profile.lineSpacing ? `calc(${profile.lineHeight} + var(--ls, 0px))` : profile.lineHeight;
  return `
:host { display: block; }
:host([hidden]) { display: none; }

/* Nothing inherited from the page gets past this element; the only way in is
   the custom properties named here. */
.root {
  all: initial;
  /* \`all\` leaves these two alone. */
  direction: ltr;
  unicode-bidi: isolate;
  /* Its own formatting and stacking context: a float on the page cannot push
     into the bubble, and nothing inside can stack against the page. */
  display: flow-root;
  isolation: isolate;
  font-family: var(--flex-message-font-family, ${DEFAULT_FONT_FAMILY});
  font-size: 16px;
  line-height: 1.4;
  color: ${profile.textColor};
  -webkit-text-size-adjust: none;
  text-size-adjust: none;
  -webkit-user-select: none;
  user-select: none;
  cursor: default;
}
.root *, .root *::before, .root *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0 solid transparent;
}

.bubble { width: 100%; min-width: 0; }
.card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: var(--flex-message-bubble-background, ${profile.bubbleBackground});
}
.block { display: flex; flex-direction: column; }

/* Every component is a column flex container that shares its parent's space. */
.c {
  display: flex;
  flex-direction: column;
  flex: 1 0 0px;
  min-width: 0;
  max-width: 100%;
  position: relative;
}
.abs { position: absolute; width: auto; }
.act { cursor: pointer; }

.box { overflow: hidden; }
.box.h { flex-direction: row; }
.box.fill { width: 100%; }
.box.bl { align-items: baseline; }
.box.v > .c { flex: none; }
.box.h > .c { overflow: hidden; }
.box.v > .filler { flex: 1 0 0px; }
.filler, .spacer { position: static; }

${separator(profile)}

.text p, .span { line-height: ${lineHeight}; }
.text p { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.text p:empty::before { content: "\\200b"; }
.text.wrap p { white-space: normal; overflow-wrap: break-word; word-wrap: break-word; text-overflow: clip; }
.text p.clamp { display: -webkit-box; -webkit-box-orient: vertical; }
.span { font-style: inherit; font-weight: inherit; text-decoration: inherit; }${profile.textBoxExtra > 0 ? `\n.text { padding-bottom: ${profile.textBoxExtra}px; }` : ''}

.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: ${button.height.md}px;
  padding: 0 ${button.paddingInline}px;
  border-radius: ${button.cornerRadius}px;
  font-size: ${button.fontSize}px;
}
.btn.sm { height: ${button.height.sm}px; }
.btn.primary { background-color: ${button.primary.background}; color: ${button.primary.color}; }
.btn.secondary { background-color: ${button.secondary.background}; color: ${button.secondary.color}; }
.btn.link { color: ${button.link.color}; }
.label { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.image { align-items: center; overflow: hidden; }
.frame { flex: none; position: relative; max-width: 100%; overflow: hidden; }
.frame > img { display: block; position: absolute; inset: 0; width: 100%; height: 100%; }
.frame > .fit { object-fit: contain; }
.frame > .cover { object-fit: cover; }

${
  profile.iconInLine
    ? '.ico { display: inline-block; height: 1em; vertical-align: baseline; object-fit: contain; }'
    : // A block has no baseline of its own, so a baseline box takes its lower edge for one.
      '.ico { display: block; height: 1em; object-fit: contain; }'
}

.carousel { overflow-x: auto; scrollbar-width: none; }
.carousel::-webkit-scrollbar { display: none; }
.track { display: flex; width: 100%; }
.track > .bubble { display: flex; flex: none; }
.track > .tail { flex: none; height: 1px; }
.track .card { flex: 1 0 0px; min-width: 0; }
.track .block { flex: none; }
.track .block.body { flex: 1 0 auto; }

/* The chat around the message, when a frame is asked for. */
.screen {
  display: flex;
  align-items: flex-start;
  max-width: 100%;
  overflow: hidden;
  background: var(--flex-message-chat-background, ${profile.frame.background});
}
.screen > .carousel { flex: 1 1 0px; min-width: 0; }
.sender { flex: none; border-radius: 50%; background: var(--flex-message-sender-background, ${profile.frame.sender.color}); }

.error {
  padding: 8px 12px;
  border-radius: 8px;
  background-color: #fdecea;
  color: #8a1c13;
  font-size: 13px;
}
`.trim();
}

function separator(profile: Profile): string {
  const thickness = profile.separatorThickness;
  if (thickness > 0) {
    // A line with a thickness of its own. It is drawn as a scaled 1px line
    // because a box thinner than a screen pixel may not be painted at all.
    return `
.sep { flex: none; position: relative; width: 100%; height: ${thickness}px; color: ${profile.separatorColor}; }
.sep::before {
  content: "";
  display: block;
  position: absolute;
  z-index: 1;
  inset-inline-start: 0;
  width: 100%;
  height: 1px;
  background-color: currentColor;
  transform: scaleY(${thickness});
  transform-origin: 0 0;
}
.box.h > .sep { width: ${thickness}px; height: auto; align-self: stretch; overflow: visible; }
.box.h > .sep::before { width: 1px; height: 100%; transform: scaleX(${thickness}); transform-origin: 0 0; }
[dir="rtl"] .box.h > .sep::before { transform-origin: 100% 0; }`.trim();
  }
  return `
/* A hairline that takes no space of its own. */
.sep { flex: none; position: relative; width: 100%; color: ${profile.separatorColor}; }
.sep::before {
  content: "";
  display: block;
  position: absolute;
  z-index: 1;
  inset-inline-start: 0;
  width: 100%;
  height: 1px;
  background-color: currentColor;
  transform: scaleY(0.5);
  transform-origin: 0 0;
}
.sep:last-child::before { margin-top: -1px; transform-origin: 0 100%; }
.box.h > .sep { width: auto; align-self: stretch; overflow: visible; }
.box.h > .sep::before { width: 1px; height: 100%; transform: scaleX(0.5); transform-origin: 0 0; }
.box.h > .sep:last-child::before { margin-top: 0; margin-inline-start: -1px; transform-origin: 100% 0; }
[dir="rtl"] .box.h > .sep::before { transform-origin: 100% 0; }
[dir="rtl"] .box.h > .sep:last-child::before { transform-origin: 0 0; }`.trim();
}
