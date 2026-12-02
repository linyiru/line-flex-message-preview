// Rendering metrics.
//
// LINE publishes the structure of Flex Messages but none of the pixel values
// behind its keywords, so every number here is a measurement. Where each one
// comes from, on which device and when, is recorded in docs/measurements.md;
// update that file whenever a value here changes.

import type { BorderWidthKeyword, BubbleSize, Keyword, SizeKeyword } from './types.ts';

/** top, end, bottom, start — in px. */
export type Sides = readonly [top: number, end: number, bottom: number, start: number];

export interface BubbleMetrics {
  /** The bubble is as wide as its container, up to this many px. */
  maxWidth: number;
  cornerRadius: number;
  /** Space kept on each side of a single (non-carousel) bubble, in px. */
  inset: number;
  headerPadding: Sides;
  bodyPadding: Sides;
  /** Bottom padding of the body when the bubble also has a footer. */
  bodyPaddingBottomWithFooter: number;
  footerPadding: Sides;
}

export interface Profile {
  readonly name: string;
  /** Shared by spacing, margin, padding and offset keywords. */
  readonly spacing: Readonly<Record<Keyword, number>>;
  /** Font size of text, span and icon keywords. */
  readonly textSize: Readonly<Record<SizeKeyword, number>>;
  /** Width of image size keywords. `full` is 100% and is not listed. */
  readonly imageSize: Readonly<Record<SizeKeyword, number>>;
  readonly cornerRadius: Readonly<Record<Keyword, number>>;
  readonly borderWidth: Readonly<Record<BorderWidthKeyword, number>>;
  readonly bubble: Readonly<Record<BubbleSize, BubbleMetrics>>;
  readonly button: {
    readonly height: Readonly<Record<'md' | 'sm', number>>;
    readonly paddingInline: number;
    readonly cornerRadius: number;
    readonly fontSize: number;
    readonly primary: { readonly background: string; readonly color: string };
    readonly secondary: { readonly background: string; readonly color: string };
    readonly link: { readonly color: string };
  };
  readonly carousel: {
    /** Each bubble is this share of the container width, capped by its maxWidth. */
    readonly itemWidthPercent: number;
    readonly leadingGap: number;
    readonly gap: number;
    readonly trailingGap: number;
  };
  readonly textColor: string;
  readonly bubbleBackground: string;
  readonly separatorColor: string;
  /** CSS `line-height` of a line of text, relative to its own font size. */
  readonly lineHeight: string;
  /** Whether `maxLines` clamps wrapped text. */
  readonly maxLines: boolean;
  /** Whether `lineSpacing` adds space between lines. */
  readonly lineSpacing: boolean;
}

const spacing = { none: 0, xs: 2, sm: 4, md: 8, lg: 12, xl: 16, xxl: 20 } as const;

function sides(top: number, end = top, bottom = top, start = end): Sides {
  return [top, end, bottom, start];
}

function bubbleMetrics(
  maxWidth: number,
  cornerRadius: number,
  padding: Sides,
  bodyPadding: Sides,
  bodyPaddingBottomWithFooter: number,
  inset = 0,
): BubbleMetrics {
  return {
    maxWidth,
    cornerRadius,
    inset,
    headerPadding: padding,
    bodyPadding,
    bodyPaddingBottomWithFooter,
    footerPadding: sides(10),
  };
}

/**
 * What LINE's Flex Message Simulator draws. It ignores `maxLines`,
 * `lineSpacing`, `adjustMode` and `scaling`, and its lines are taller than a
 * phone's. Kept for regression testing against the Simulator, not as a target.
 */
export const simulatorProfile: Profile = Object.freeze({
  name: 'simulator',
  spacing,
  textSize: { xxs: 11, xs: 13, sm: 14, md: 16, lg: 19, xl: 22, xxl: 29, '3xl': 35, '4xl': 48, '5xl': 74 },
  imageSize: { xxs: 40, xs: 60, sm: 80, md: 100, lg: 120, xl: 140, xxl: 160, '3xl': 180, '4xl': 200, '5xl': 220 },
  cornerRadius: spacing,
  borderWidth: { none: 0, light: 0.5, normal: 1, medium: 2, 'semi-bold': 3, bold: 4 },
  bubble: {
    nano: bubbleMetrics(120, 10, sides(10), sides(10), 10),
    micro: bubbleMetrics(160, 10, sides(10), sides(10), 10),
    deca: bubbleMetrics(220, 10, sides(11, 14, 13), sides(11, 14, 13), 17),
    hecto: bubbleMetrics(241, 10, sides(11, 14, 13), sides(11, 14, 13), 17),
    kilo: bubbleMetrics(260, 10, sides(13), sides(13), 17),
    mega: bubbleMetrics(300, 17, sides(20), sides(19, 20, 20), 10),
    giga: bubbleMetrics(500, 5, sides(20), sides(19, 20, 20), 10, 7),
  },
  button: {
    height: { md: 52, sm: 40 },
    paddingInline: 16,
    cornerRadius: 8,
    fontSize: 16,
    primary: { background: '#17c950', color: '#ffffff' },
    secondary: { background: '#dcdfe5', color: '#111111' },
    link: { color: '#42659a' },
  },
  carousel: { itemWidthPercent: 80, leadingGap: 7, gap: 9, trailingGap: 7 },
  textColor: '#444444',
  bubbleBackground: '#ffffff',
  separatorColor: '#d4d6da',
  lineHeight: '1.4',
  maxLines: false,
  lineSpacing: false,
});

/**
 * LINE for iOS. Starts from the Simulator's values and replaces what a phone
 * was measured to do differently.
 */
export const iosProfile: Profile = Object.freeze({
  ...simulatorProfile,
  name: 'ios',
  bubble: {
    ...simulatorProfile.bubble,
    giga: { ...simulatorProfile.bubble.giga, inset: 8 },
  },
  lineHeight: 'max(1.2em, 16px)',
  maxLines: true,
  lineSpacing: true,
});

export const profiles: Readonly<Record<string, Profile>> = Object.freeze({
  ios: iosProfile,
  simulator: simulatorProfile,
});

export type ProfileName = 'ios' | 'simulator';

export const defaultProfile: Profile = iosProfile;

export function resolveProfile(profile: Profile | string | null | undefined): Profile {
  if (profile === null || profile === undefined) return defaultProfile;
  if (typeof profile !== 'string') return profile;
  return Object.hasOwn(profiles, profile) ? (profiles[profile] as Profile) : defaultProfile;
}
