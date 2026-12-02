# Changelog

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
