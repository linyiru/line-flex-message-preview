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
    /**
     * Whether that share is taken of what is left of the width between the
     * leading and trailing gaps (a phone) or of the whole width (the Simulator).
     */
    readonly itemWidthExcludesGaps: boolean;
    readonly leadingGap: number;
    readonly gap: number;
    readonly trailingGap: number;
  };
  readonly textColor: string;
  readonly bubbleBackground: string;
  readonly separatorColor: string;
  /**
   * Room a separator takes between its neighbours, in px. 0 draws the hairline
   * over the edge of the next component without moving anything (the Simulator).
   */
  readonly separatorThickness: number;
  /** Whether a keyword `spacing` applies to the component that follows a spacer. */
  readonly spacingAfterSpacer: boolean;
  /** CSS `line-height` of a line of text, relative to its own font size. */
  readonly lineHeight: string;
  /**
   * Height added once to every text component, in px: a phone rounds the
   * height of a piece of text up to whole screen pixels.
   */
  readonly textBoxExtra: number;
  /**
   * Whether a line break in text without `wrap` starts a new line (the
   * Simulator) or shows as a space, leaving one line (a phone).
   */
  readonly unwrappedLineBreaks: boolean;
  /**
   * Whether an icon is set in a line of text of its own size, which is then
   * as high as that line (the Simulator), or is a box as high as its size
   * whose lower edge sits on the baseline of the text beside it (a phone).
   */
  readonly iconInLine: boolean;
  /**
   * The chat around a message, drawn when a frame is asked for: the chat's
   * background, and the round picture of the sender beside a bubble.
   */
  readonly frame: {
    readonly background: string;
    /** Space kept above and below the message, in px. A choice, not a measurement. */
    readonly padding: number;
    readonly sender: {
      /** Diameter, in px. */
      readonly size: number;
      /** From the edge of the screen to the picture, and from the picture to the bubble. */
      readonly inset: number;
      readonly gap: number;
      /** How far the picture's top is above the bubble's. */
      readonly rise: number;
      /** Colour of the placeholder drawn for the picture. */
      readonly color: string;
    };
  };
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
  carousel: { itemWidthPercent: 80, itemWidthExcludesGaps: false, leadingGap: 7, gap: 9, trailingGap: 7 },
  textColor: '#444444',
  bubbleBackground: '#ffffff',
  separatorColor: '#d4d6da',
  separatorThickness: 0,
  spacingAfterSpacer: false,
  lineHeight: '1.4',
  textBoxExtra: 0,
  unwrappedLineBreaks: true,
  iconInLine: true,
  // The Simulator shows no chat; these are the phone's (LINE for iOS, dark mode).
  frame: { background: '#1a1a1a', padding: 12, sender: { size: 30, inset: 8, gap: 6, rise: 4, color: '#c8e9f9' } },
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
  carousel: { itemWidthPercent: 80, itemWidthExcludesGaps: true, leadingGap: 8, gap: 8, trailingGap: 8 },
  separatorThickness: 0.5,
  spacingAfterSpacer: true,
  // The system font's own line height: (ascender + descender) / em of SF.
  lineHeight: '1.1934em',
  textBoxExtra: 0.37,
  unwrappedLineBreaks: false,
  iconInLine: false,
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
