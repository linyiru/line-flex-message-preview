// Side-effect-free entry: rendering to strings and elements, validation, types.
// The custom element is in './element' (class) and './define' (registers it).

export { renderToString, renderDocument } from './html.ts';
export type { RenderOptions, RenderToStringOptions, RenderDocumentOptions } from './html.ts';
export { renderToElement, actionAt } from './dom.ts';
export type { ActionTarget } from './dom.ts';
export { stylesheetFor, DEFAULT_FONT_FAMILY } from './styles.ts';
export { validate } from './validate.ts';
export type { Issue, IssueSeverity } from './validate.ts';
export { iosProfile, simulatorProfile, profiles, defaultProfile, resolveProfile } from './profile.ts';
export type { Profile, ProfileName, BubbleMetrics, Sides } from './profile.ts';
export type * from './types.ts';
