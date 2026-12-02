// Types for LINE Flex Message JSON.
//
// Structure follows the Flex* schemas of LINE's OpenAPI document
// (github.com/line/line-openapi, messaging-api.yml). That document types most
// values as plain `string`; the narrower unions here come from the Messaging
// API reference. `spec/flex-schemas.json` is a snapshot of the upstream
// property lists, and tests/spec.test.ts fails when upstream gains a property
// these types do not know.

export type Keyword = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl';
export type SizeKeyword = 'xxs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl' | '3xl' | '4xl' | '5xl';
export type BubbleSize = 'nano' | 'micro' | 'deca' | 'hecto' | 'kilo' | 'mega' | 'giga';
export type BorderWidthKeyword = 'none' | 'light' | 'normal' | 'medium' | 'semi-bold' | 'bold';

/** `"12px"` */
export type Px = `${number}px`;
/** `"50%"` */
export type Percent = `${number}%`;

// The actions LINE accepts in a Flex message. Of the Messaging API's other
// actions, LINE refuses camera, cameraRoll, location and richmenuswitch here.
// The renderer never executes an action; it only reports it.

interface ActionBase {
  /** At most 40 characters. Required on a button and on a video. */
  label?: string;
}

export interface FlexUriAction extends ActionBase {
  type: 'uri';
  /** http, https, line, tel or mailto; ASCII only. */
  uri: string;
  altUri?: { desktop?: string };
}

export interface FlexMessageAction extends ActionBase {
  type: 'message';
  text: string;
}

export interface FlexPostbackAction extends ActionBase {
  type: 'postback';
  data: string;
  displayText?: string;
  /** Deprecated by LINE in favour of displayText; the two cannot be used together. */
  text?: string;
  inputOption?: 'closeRichMenu' | 'openRichMenu' | 'openKeyboard' | 'openVoice';
  fillInText?: string;
}

export interface FlexDatetimePickerAction extends ActionBase {
  type: 'datetimepicker';
  data: string;
  mode: 'date' | 'time' | 'datetime';
  /** `2026-12-02`, `10:00` or `2026-12-02T10:00`, by mode. */
  initial?: string;
  max?: string;
  min?: string;
}

export interface FlexClipboardAction extends ActionBase {
  type: 'clipboard';
  clipboardText: string;
}

export type FlexAction = FlexUriAction | FlexMessageAction | FlexPostbackAction | FlexDatetimePickerAction | FlexClipboardAction;

export interface FlexMessage {
  type: 'flex';
  altText: string;
  contents: FlexContainer;
  [key: string]: unknown;
}

export type FlexContainer = FlexBubble | FlexCarousel;

export interface FlexBlockStyle {
  backgroundColor?: string;
  separator?: boolean;
  separatorColor?: string;
}

export interface FlexBubbleStyles {
  header?: FlexBlockStyle;
  hero?: FlexBlockStyle;
  body?: FlexBlockStyle;
  footer?: FlexBlockStyle;
}

export interface FlexBubble {
  type: 'bubble';
  size?: BubbleSize;
  direction?: 'ltr' | 'rtl';
  header?: FlexBox;
  hero?: FlexBox | FlexImage | FlexVideo;
  body?: FlexBox;
  footer?: FlexBox;
  styles?: FlexBubbleStyles;
  action?: FlexAction;
}

export interface FlexCarousel {
  type: 'carousel';
  contents: FlexBubble[];
}

export type FlexComponent =
  | FlexBox
  | FlexButton
  | FlexImage
  | FlexVideo
  | FlexIcon
  | FlexText
  | FlexSpan
  | FlexSeparator
  | FlexFiller
  | FlexSpacer;

interface Positioned {
  position?: 'relative' | 'absolute';
  offsetTop?: Keyword | Px | Percent;
  offsetBottom?: Keyword | Px | Percent;
  offsetStart?: Keyword | Px | Percent;
  offsetEnd?: Keyword | Px | Percent;
}

export interface FlexLinearGradient {
  type: 'linearGradient';
  angle: string;
  startColor: string;
  endColor: string;
  centerColor?: string;
  centerPosition?: Percent;
}

export interface FlexBox extends Positioned {
  type: 'box';
  layout: 'horizontal' | 'vertical' | 'baseline';
  contents: FlexComponent[];
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: BorderWidthKeyword | Px;
  cornerRadius?: Keyword | Px;
  width?: Px | Percent;
  maxWidth?: Px | Percent;
  height?: Px | Percent;
  maxHeight?: Px | Percent;
  flex?: number;
  spacing?: Keyword | Px;
  margin?: Keyword | Px;
  paddingAll?: Keyword | Px | Percent;
  paddingTop?: Keyword | Px | Percent;
  paddingBottom?: Keyword | Px | Percent;
  paddingStart?: Keyword | Px | Percent;
  paddingEnd?: Keyword | Px | Percent;
  action?: FlexAction;
  justifyContent?: 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around' | 'space-evenly';
  alignItems?: 'flex-start' | 'center' | 'flex-end';
  background?: FlexLinearGradient;
}

export interface FlexButton extends Positioned {
  type: 'button';
  action: FlexAction;
  flex?: number;
  margin?: Keyword | Px;
  height?: 'sm' | 'md';
  style?: 'primary' | 'secondary' | 'link';
  color?: string;
  gravity?: 'top' | 'bottom' | 'center';
  adjustMode?: 'shrink-to-fit';
  scaling?: boolean;
}

export interface FlexImage extends Positioned {
  type: 'image';
  url: string;
  flex?: number;
  margin?: Keyword | Px;
  align?: 'start' | 'end' | 'center';
  gravity?: 'top' | 'bottom' | 'center';
  size?: SizeKeyword | 'full' | Px | Percent;
  aspectRatio?: string;
  aspectMode?: 'fit' | 'cover';
  backgroundColor?: string;
  action?: FlexAction;
  animated?: boolean;
}

export interface FlexVideo {
  type: 'video';
  url: string;
  previewUrl: string;
  altContent: FlexBox | FlexImage;
  aspectRatio?: string;
  /** LINE takes only a uri action here, and it needs a label. */
  action?: FlexUriAction;
}

export interface FlexIcon extends Positioned {
  type: 'icon';
  url: string;
  margin?: Keyword | Px;
  size?: SizeKeyword | Px;
  aspectRatio?: string;
  scaling?: boolean;
}

export interface FlexText extends Positioned {
  type: 'text';
  text?: string;
  contents?: FlexSpan[];
  adjustMode?: 'shrink-to-fit';
  flex?: number;
  margin?: Keyword | Px;
  size?: SizeKeyword | Px;
  align?: 'start' | 'end' | 'center';
  gravity?: 'top' | 'bottom' | 'center';
  wrap?: boolean;
  lineSpacing?: Px;
  weight?: 'regular' | 'bold';
  color?: string;
  action?: FlexAction;
  style?: 'normal' | 'italic';
  decoration?: 'none' | 'underline' | 'line-through';
  maxLines?: number;
  scaling?: boolean;
}

export interface FlexSpan {
  type: 'span';
  text?: string;
  color?: string;
  size?: SizeKeyword | Px;
  weight?: 'regular' | 'bold';
  style?: 'normal' | 'italic';
  decoration?: 'none' | 'underline' | 'line-through';
}

export interface FlexSeparator {
  type: 'separator';
  margin?: Keyword | Px;
  color?: string;
}

export interface FlexFiller {
  type: 'filler';
  flex?: number;
}

/** Deprecated, and absent from LINE's OpenAPI document, but still accepted by LINE. */
export interface FlexSpacer {
  type: 'spacer';
  size?: Exclude<Keyword, 'none'>;
}
