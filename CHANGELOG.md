# Changelog

## 0.2.0 (2026-12-02)

A chat frame. `<flex-message frame="390">`, or `renderToString(message,
{ frame: 390 })`, draws the message on a phone's screen of that width: the
chat's background, the sender's picture, a bubble 44 px from the edge, and a
giga bubble or a carousel from edge to edge. `frame` without a number makes
the screen as wide as the element. Every position is read off the same
screenshots as the rest (`docs/measurements.md`, "The chat around a
message"), and `pnpm test:device` now compares the preview in its frame.

- `--flex-message-chat-background` and `--flex-message-sender-background` set
  the frame's two colours; the second takes a picture too.
- The time, the title bar and the input bar are not drawn; the background is
  dark mode's, the only one measured.

`Profile` gained `frame`. A custom profile built by spreading `iosProfile` or
`simulatorProfile` inherits it; one written out in full has to add it.

## 0.1.3 (2026-12-02)

Images and icons, checked against the phone for the first time
(`docs/measurements.md`, source S7): 13 more calibration messages, with
pictures served from this repository.

- An icon on the `ios` profile is a box exactly as high as its size, standing
  on the baseline of the text beside it. It was set in a line of text of its
  own, as the Simulator has it, which made a baseline box too high: by 6 px
  for md icons alone, by more for larger ones. The `simulator` profile draws
  what it drew before.
- Images needed no change: size keywords, px and % sizes, aspect ratios, `fit`
  and `cover`, `align` and `gravity`, images in a row and hero images were
  all within 1 px of the phone as they were.

`Profile` gained `iconInLine`. A custom profile built by spreading
`iosProfile` or `simulatorProfile` inherits it; one written out in full has
to add it.

## 0.1.2 (2026-12-02)

`validate()` checks actions and `altText`, which it used to wave through. It
now reports, as LINE does:

- an action type LINE does not take in a Flex message (`camera`,
  `cameraRoll`, `location`, `richmenuswitch`, or one it does not know), and
  a property that belongs to another type of action;
- a `uri` that is not `http`, `https`, `line`, `tel` or `mailto`, or holds
  what LINE refuses: anything outside ASCII, spaces, and a few other
  characters. `javascript:` used to pass;
- missing `text`, `data`, `mode` or `clipboardText`, and empty strings;
- a `label` over 40 characters, text over 300, `data` over 300 and
  `clipboardText` over 1000 UTF-16 code units, `altText` over 1500 or blank;
- a datetimepicker whose `initial`, `min` or `max` is not in its mode's
  format, or out of order;
- a video's action that is not a `uri` action with a label.

`action: null` is no longer an error, except on a button: LINE reads it as
no action. A number or boolean as `label`, `data` or `altText` is now a
warning, since LINE takes it.

All of it is held to LINE's recorded answers, now about 458 messages (178
before); what was learnt is in `docs/measurements.md` under "Actions". The
snapshot of LINE's OpenAPI document covers the action schemas too.

`FlexAction` is now a union of the five actions, each with its properties,
where it was any object with a `type`. `FlexVideo.action` is a
`FlexUriAction`.

## 0.1.1 (2026-12-02)

The `ios` profile, checked for the first time against this project's own
screenshots of LINE on an iPhone (see `docs/measurements.md`, source S6), and
changed where the phone differs:

- Lines are `1.1934em` high, the system font's own line height, where they
  were `max(1.2em, 16px)`; each text component is 0.37 px taller, for the
  phone's rounding to screen pixels.
- A line break in text without `wrap` shows as a space, on one line.
- `maxLines: 1` cuts the line off in the middle of a word, like text that
  does not wrap.
- A separator takes half a px of room.
- A keyword `spacing` applies to the component after a spacer.
- A carousel has 8 px before and between its bubbles (was 7 and 9), and each
  bubble is 80% of the width between the leading and trailing gaps.

The `simulator` profile draws what it drew before.

`validate()` reports a spacer that is neither the first nor the last
component of its box, which LINE rejects.

`Profile` gained `unwrappedLineBreaks`, `textBoxExtra`, `separatorThickness`,
`spacingAfterSpacer` and `carousel.itemWidthExcludesGaps`. A custom profile
built by spreading `iosProfile` or `simulatorProfile` inherits them; one
written out in full has to add them.

## 0.1.0 (2026-12-02)

First release.
