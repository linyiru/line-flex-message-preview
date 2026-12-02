# Measurements

LINE publishes the *structure* of Flex Messages (which components exist, which
properties they take) but not how they are drawn: no pixel value for `md`, no
bubble width for `kilo`, no line height. Every number in `src/profile.ts` is
therefore a measurement, and this file records where each one comes from, so
that a LINE update can be re-measured instead of guessed.

Change a value in `src/profile.ts` only together with its entry here.

## Sources

| id | what | date | status |
|---|---|---|---|
| **S1** | The stylesheet of LINE's Flex Message Simulator, read from LINE's public CDN: `https://static.line-scdn.net/line_flexible_msg/188b38e2f32/css/sp/main.css`, sha256 `00b1b8339093ff10be4e09d25d980f87e4e1efb9e3ccdcd8eb2eaaee9d46ccab`, 17 569 bytes | read 2026-12-02 | first-hand |
| **S2** | Layout comparison in Chrome 158 (macOS) between this package's `simulator` profile and a reconstruction of the Simulator: the HTML produced by [lis186/line-flex-message-skill](https://github.com/lis186/line-flex-message-skill) at `db1df486` (MIT; its authors verified it against the Simulator's output for 292 single-property probes on 2026-10-24) styled by S1. `pnpm test:parity`: 311 cases, 3 488 boxes and as many computed styles, all within 0.02 px | 2026-12-02 | first-hand comparison, third-party reconstruction |
| **S3** | iPhone measurements published by lis186/line-flex-message-skill (`references/device-ios.md`, `tests/device/ios-expected.json` at `db1df486`): a calibration carousel pushed to LINE for iOS on an iPhone with a 1290×2796 screen (430 pt wide, 3x), dark mode, default iOS and LINE text sizes, measured from screenshots against a 200 px ruler. iOS and LINE app versions are not stated | 2026-10-24 | third-party; repeated and extended by S6, which replaces it wherever the two overlap |
| **S4** | LINE's answers recorded by the same project for its 292 probes (`tests/data/probe-results.json`): 289 accepted, 3 rejected with `unknown field` | 2026-10-24 | third-party |
| **S5** | LINE's own verdict on 458 single-rule messages, through its `validate/push` endpoint, which delivers nothing. Cases in `tests/line-cases.ts`, answers in `spec/line-verdicts.json`: 195 accepted, 263 rejected, each with LINE's reason | 2026-12-02 | first-hand |
| **S6** | This project's own measurement of LINE for iOS. The 29 calibration messages of `calibration/*.json` were pushed one at a time to an iPhone 12 (iPhone13,2; iOS 26.6.2, build 23G90; LINE 26.19.0; screen 390 px wide at 3x; dark mode; iOS text size at its default, "Large"), and the phone was screenshotted over USB at its own resolution after each (`scripts/device-capture.ts`). `scripts/lib/measure.ts` read the bubble and every tinted box out of each screenshot; the ruler in every one of them measured 3.000 screenshot px per px. The bubbles cut from the screenshots and all the numbers are in `calibration/shots/2026-12-02-iphone12/`. Not recorded: LINE's own font size setting | 2026-12-02 | first-hand |

Nothing from S1 is copied into this repository: the numbers were read from it,
and the stylesheet in `src/styles.ts` is written independently, with its own
element structure and class names. The parity test downloads S1 and the S2
reference into `.cache/` at run time and checks the stylesheet's sha256, so a
change on LINE's side stops the test instead of passing unnoticed.

## Values shared by both profiles (source S1, confirmed by S2)

The last column says what S6 found on the phone. "Same" means measured there
and equal to within a screen pixel (a third of a px); a dash means the
calibration messages do not cover it.

| metric | value | on the phone (S6) |
|---|---|---|
| spacing / margin / padding / offset keywords | none 0, xs 2, sm 4, md 8, lg 12, xl 16, xxl 20 px | same (cards C6, C7, C10, C17, C18) |
| text, span and icon size keywords | xxs 11, xs 13, sm 14, md 16, lg 19, xl 22, xxl 29, 3xl 35, 4xl 48, 5xl 74 px | text: every keyword's line is as tall as a line of that size should be (C1, C2); the font size itself was not measured, and icons not at all |
| image size keywords | xxs 40, xs 60, sm 80, md 100, lg 120, xl 140, xxl 160, 3xl 180, 4xl 200, 5xl 220 px; `full` 100% | — |
| corner radius keywords | none 0, xs 2, sm 4, md 8, lg 12, xl 16, xxl 20 px | — |
| border width keywords | none 0, light 0.5, normal 1, medium 2, semi-bold 3, bold 4 px | same; `light` is one screen pixel (C16) |
| bubble max width | nano 120, micro 160, deca 220, hecto 241, kilo 260, mega 300, giga 500 px | same for nano to mega; a giga bubble is the screen's width less 8 px on each side |
| bubble corner radius | giga 5, mega 17, all others 10 px | same (a circle fitted to the corner gives 5.2, 17.6 and 10.3), but iOS draws its corners as continuous curves, which run slightly further along each edge than a circular arc; that shape is not reproduced |
| header padding | mega, giga 20; kilo 13; deca, hecto 11 14 13; micro, nano 10 px | same, every size |
| body padding | mega, giga 19 20 20; kilo 13; deca, hecto 11 14 13; micro, nano 10 px | same, every size |
| body bottom padding when a footer follows | mega, giga 10; kilo, hecto, deca 17; micro, nano 10 px | same, every size |
| footer padding | 10 px | same, every size |
| button | height 52 px (`sm` 40), side padding 16, radius 8, font 16 px | heights the same (C8, C19); side padding, radius and font size not measured |
| button colours | primary `#17c950` on white text; secondary `#dcdfe5` with `#111111`; link `#42659a` | same to within 1/255: primary `#17c94f`, secondary `#dbdee6` with `#121212` (C19); link — |
| default text colour | `#444444` | same |
| separator | `#d4d6da`, half a px thick, takes no space | **differs**, see the `ios` profile |
| carousel | each bubble 80% of the width up to its max; 7 px before the first, 9 px between, 7 px after | **differs**, see the `ios` profile |
| default image aspect ratio | 1:1 | — |

Structural rules confirmed by S2 rather than by a number: a component's `flex`
maps to `flex: N 0 auto` in a vertical box and `flex: N 0 0` in a horizontal
one (also stated in LINE's layout documentation); a box with a fixed size along
its parent's main axis stops flexing; `margin` on a child replaces the parent's
`spacing`; a `px` spacing also applies before fillers while a keyword spacing
does not; `position: absolute` drops margins.

On the phone (S6): `flex` ratios in a row and in a column, a fixed width next
to flexing boxes, a filler between two fixed boxes, margins replacing spacing,
`justifyContent`, `alignItems`, `width` in px and %, `maxWidth`, the four
paddings set one by one, and absolute and relative offsets all land where the
rules above put them (C13, C17, C18).

## `simulator` profile

| metric | value | source |
|---|---|---|
| line height | 1.4 × font size | S1, S2 |
| `maxLines`, `lineSpacing` | ignored | S2 (the reconstruction's probes show no change in the Simulator's output) |
| a line break in text without `wrap` | starts a new line | S2 |
| separator | a hairline drawn over the edge of the next component; takes no room | S1, S2 |
| spacer | a keyword `spacing` skips it and the component after it | S1 |
| carousel | each bubble 80% of the whole width; 7 px before the first, 9 px between | S1, S2 |
| giga side inset | 7 px | S1 |

## `ios` profile

Everything shared, except what follows. All of it is S6 unless it says
otherwise, and the card named is where to look in
`calibration/shots/2026-12-02-iphone12/`.

| metric | value | what was measured |
|---|---|---|
| pitch of a line | 1.1934 × font size, the line height of the system font itself (San Francisco's ascender plus descender) | 20 lines of md are 382 px and 24 lines of xs are 372.67 px (C11, C12); 1.1934 gives 381.9 and 372.3, while 1.2 would give 384 and 374.4 |
| height of a text component | its lines, plus 0.37 px once | The phone rounds a piece of text up to whole screen pixels, and sometimes by one more. Single lines of xxs…5xl are 13.67, 16, 17, 19.33, 23, 26.67, 35, 42, 57.67 and 88.33 px (C1, C2): the pitch plus 0.02 to 0.54 px. 0.37 is the mean over the 26 text boxes of C1 to C5 and C9, on a 3x screen; a 2x screen has not been measured |
| no minimum line height | | S3 gave `max(1.2em, 16px)`, from xs measuring 16.0. xxs, which S3 did not measure, is 13.67: there is no floor |
| `maxLines` | clamps wrapped text, ellipsis on the last line | 1, 2 and 3 lines of md are 19.67, 38 and 57 px (C3). With `maxLines: 1` the phone cuts the line off in the middle of a word, like text that does not wrap; with more, at the end of the last line |
| `lineSpacing` | added between lines only | two-line boxes with 0, 6, 12 and 20 px are 34, 40, 46 and 54 px (C5) |
| a line break in text without `wrap` | shows as a space; the text stays on one line | "no wrap line 1\nline 2" is one line reading "no wrap line 1 line 2" (C9) |
| trailing `\n` in wrapped text | adds an empty line | two lines and a trailing break are 57.33 px, three lines (C9) |
| separator | takes 0.5 px of room, in a column and in a row, and is that thick | boxes on either side of three separators sit 1, 2 and 1 screen pixels further apart than their margins (C14). A parent's `spacing` applies before a separator and after it |
| spacer | a keyword `spacing` skips the spacer but not the component after it | a `sm` spacer before a bar in a box with `spacing: md` leaves 12 px, not 4; after the bar it leaves 4 (C15). Sizes xs, sm, md (the default), xl and xxl are the spacing keywords' |
| giga | 8 px kept on each side | 374 px wide on a 390 px screen, 8 px from its left edge |
| carousel | 8 px before the first bubble and 8 px between bubbles; each bubble 80% of the width that is left between the leading and trailing gaps | first card 8 px from the screen's edge and 299.33 px wide (80% of 390 − 16 is 299.2), the second 8 px after it. All cards as tall as the tallest. The trailing gap, 8 px, is assumed: the end of the carousel was not on screen |

Not drawn by this package, but measured: a single bubble other than giga
starts 44 px from the left edge of the screen, after the sender's picture.

`pnpm test:device` renders the same 29 messages, photographs them in Chrome at
3x in a box 390 px wide, reads the photographs with the same code that read
the phone's, and compares: 910 of 910 measurements (the size of each bubble,
and the place and size of each of 213 boxes of a known colour) are within 1 px of the
phone, the largest difference being 1 px (Chrome 158 on macOS, 2026-12-02). It
depends on Apple's fonts for line breaks, so it is only meaningful on macOS.

What that comparison does not see, and a look at the pictures does:

- A line that is full to within a pixel or two can break one character
  earlier or later than on the phone (the first box of C3).
- With `maxLines` of 2 or more, the preview's ellipsis may follow a space
  where the phone's follows the last letter.
- The continuous corners mentioned above.

## What LINE accepts (source S5)

`validate()` is held to all 458 recorded verdicts by
`tests/line-verdicts.test.ts`. Rules found this way that neither LINE's
documentation pages nor its OpenAPI document state:

- A bubble needs at least one block. A carousel holds 1 to 12 bubbles, all of
  the same size (an absent size counts as mega).
- A baseline box may hold only icon, text, filler and spacer.
- A video may only be the hero of a kilo, mega or giga bubble that is not in a
  carousel; its `altContent` must be a box or an image.
- A span needs non-empty `text`.
- A gradient angle must be at least `0deg` and less than `360deg`.
- Margins, spacing, paddings and `lineSpacing` may not be negative; offsets may.
- Unknown properties are rejected (`unknown field`).
- The `spacer` component, gone from the documentation and the OpenAPI
  document, is still accepted, with `size` xs…xxl and nothing else, and only
  as the first or the last component of its box ("spacer must be the fist or
  last element of the box").

### Actions

LINE's reference describes actions for the Messaging API as a whole. In a
Flex message, as recorded:

- **Types.** `uri`, `message`, `postback`, `datetimepicker` and `clipboard`.
  `camera`, `cameraRoll`, `location` and `richmenuswitch` are refused ("action
  is not available for flex message"). Each type takes its own properties and
  no other's (`unknown field`).
- **Where.** `action: null` counts as no action, except on a button, which
  must have one. The action of a button or of a video needs a `label`;
  elsewhere it is optional. A video takes only a `uri` action.
- **`label`.** Not empty, at most 40 characters. A space alone will do.
- **`uri`.** Scheme `http`, `https`, `line`, `tel` or `mailto`, in any case,
  with something after it (`https://` and `tel:` are refused; `https:a` is
  not). ASCII only: a CJK path, an accented letter or an emoji is refused
  unless percent-encoded. Refused as well: whitespace anywhere, `" < > \ ^`
  `` ` `` `{ | }`, square brackets (an IPv6 host included), a `%` that does
  not start an escape, and a second `#`. No length limit was found: 10 000
  characters pass.
- **`altUri.desktop`.** `http`, `https`, `tel` or `mailto`, but not `line`.
  It may hold characters outside ASCII, though not spaces.
- **`message`.** `text`, not empty, at most 300 characters.
- **`postback`.** `data`, not empty. `displayText`, the older `text` and
  `fillInText`, when given, not empty and at most 300 characters; `text` and
  `displayText` not together. `inputOption` is one of four, and `fillInText`
  is accepted without `openKeyboard`.
- **`datetimepicker`.** `data` and `mode`. `initial`, `min` and `max` are
  `2026-12-02`, `10:00` or `2026-12-02T10:00` (or with `t`) by mode: zeros
  kept, no seconds, no zone, a date that exists, from 1900-01-01 to
  2100-12-31. `24:00` is taken, as 00:00 in a time and as the start of the
  next day in a datetime. `min` ≤ `initial` ≤ `max`, equal allowed. An empty
  string counts as not given.
- **`clipboard`.** `clipboardText`, not empty.
- **How length is counted.** `label`, the `text` of a message action, and
  `displayText`, `text` and `fillInText` of a postback are counted in
  characters: 300 emoji pass. `data` (300), `clipboardText` (1000) and
  `altText` (1500) are counted in UTF-16 code units, where most emoji are
  two: 150 emoji of `data` pass and 151 do not.
- **`altText`.** Must hold something other than whitespace; a zero-width
  space does not count. Other properties of the message, known to LINE or
  not, pass.
- **Numbers for strings.** LINE takes a number or a boolean as `label`,
  `data` and `altText`, and not as `uri`, `text`, `displayText` or
  `clipboardText`. What a phone then shows was not looked at; `validate()`
  gives a warning.

## Not measured yet

- **Other phones.** S6 is one iPhone: 390 px wide, 3x, dark mode, default text
  size. Not measured: a 2x screen (which rounds text differently), a narrower
  or wider screen (S3 has mega at 300 px on a 430 px screen; nothing is known
  of a bubble wider than the room it has), larger text size settings in iOS
  or in LINE, and light mode (the code that reads screenshots relies on a dark
  chat background).
- **Android.** Nothing is known; there is no `android` profile.
- **Images and icons.** The calibration messages hold none, so image size
  keywords, aspect ratios, the hero block, icons and baseline boxes are drawn
  with the Simulator's values on the `ios` profile too.
- **On a phone, also:** the default colour of a separator (the measured ones
  were black), separators between blocks (`styles`), a filler inside a keyword
  `spacing`, corner radius keywords, `align` and `gravity`, gradients, `rtl`
  bubbles, link buttons' colour, the label's weight, the trailing gap of a
  carousel, and `\n` inside a span.
- **`adjustMode: shrink-to-fit` and `scaling`.** S3 has measurements for both;
  the renderer does not implement them yet, so `validate()` reports them as
  `not-rendered`.
- **Video.** The Simulator shows `altContent`, and so does this renderer. What
  a phone shows before playback has not been measured.
