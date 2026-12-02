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
| **S3** | iPhone measurements published by lis186/line-flex-message-skill (`references/device-ios.md`, `tests/device/ios-expected.json` at `db1df486`): a calibration carousel pushed to LINE for iOS on an iPhone with a 1290×2796 screen (430 pt wide, 3x), dark mode, default iOS and LINE text sizes, measured from screenshots against a 200 px ruler. iOS and LINE app versions are not stated | 2026-10-24 | **third-party, not yet repeated by this project** |
| **S5** | LINE's own verdict on 172 single-rule messages, through its `validate/push` endpoint, which delivers nothing. Cases in `tests/line-cases.ts`, answers in `spec/line-verdicts.json`: 76 accepted, 96 rejected, each with LINE's reason | 2026-12-02 | first-hand |
| **S4** | LINE's answers recorded by the same project for its 292 probes (`tests/data/probe-results.json`): 289 accepted, 3 rejected with `unknown field` | 2026-10-24 | third-party |

Nothing from S1 is copied into this repository: the numbers were read from it,
and the stylesheet in `src/styles.ts` is written independently, with its own
element structure and class names. The parity test downloads S1 and the S2
reference into `.cache/` at run time and checks the stylesheet's sha256, so a
change on LINE's side stops the test instead of passing unnoticed.

## Values shared by both profiles (source S1, confirmed by S2)

| metric | value |
|---|---|
| spacing / margin / padding / offset keywords | none 0, xs 2, sm 4, md 8, lg 12, xl 16, xxl 20 px |
| text, span and icon size keywords | xxs 11, xs 13, sm 14, md 16, lg 19, xl 22, xxl 29, 3xl 35, 4xl 48, 5xl 74 px |
| image size keywords | xxs 40, xs 60, sm 80, md 100, lg 120, xl 140, xxl 160, 3xl 180, 4xl 200, 5xl 220 px; `full` 100% |
| corner radius keywords | none 0, xs 2, sm 4, md 8, lg 12, xl 16, xxl 20 px |
| border width keywords | none 0, light 0.5, normal 1, medium 2, semi-bold 3, bold 4 px |
| bubble max width | nano 120, micro 160, deca 220, hecto 241, kilo 260, mega 300, giga 500 px |
| bubble corner radius | giga 5, mega 17, all others 10 px |
| header padding | mega, giga 20; kilo 13; deca, hecto 11 14 13; micro, nano 10 px |
| body padding | mega, giga 19 20 20; kilo 13; deca, hecto 11 14 13; micro, nano 10 px |
| body bottom padding when a footer follows | mega, giga 10; kilo, hecto, deca 17; micro, nano 10 px |
| footer padding | 10 px |
| button | height 52 px (`sm` 40), side padding 16, radius 8, font 16 px |
| button colours | primary `#17c950` on white text; secondary `#dcdfe5` with `#111111`; link `#42659a` |
| default text colour | `#444444` |
| separator | `#d4d6da`, half a px thick, takes no space |
| carousel | each bubble 80% of the width up to its max; 7 px before the first, 9 px between, 7 px after |
| default image aspect ratio | 1:1 |

Structural rules confirmed by S2 rather than by a number: a component's `flex`
maps to `flex: N 0 auto` in a vertical box and `flex: N 0 0` in a horizontal
one (also stated in LINE's layout documentation); a box with a fixed size along
its parent's main axis stops flexing; `margin` on a child replaces the parent's
`spacing`; a `px` spacing also applies before fillers while a keyword spacing
does not; `position: absolute` drops margins.

## `simulator` profile

| metric | value | source |
|---|---|---|
| line height | 1.4 × font size | S1, S2 |
| `maxLines`, `lineSpacing` | ignored | S2 (the reconstruction's probes show no change in the Simulator's output) |
| giga side inset | 7 px | S1 |

## `ios` profile

Everything above, except:

| metric | value | source | this project's check |
|---|---|---|---|
| line height | `max(1.2 × font size, 16px)` | S3: single lines of xs…xxl measured 16.0, 17.0, 19.7, 23.0, 26.3, 35.0 px | `pnpm test:device`: 6/6 within 1 px |
| `maxLines` | clamps wrapped text, ellipsis on the last line | S3 | 4/4 boxes, same line counts |
| `lineSpacing` | added between lines only | S3 (also LINE's documentation) | 4/4 boxes |
| trailing `\n` in wrapped text | adds an empty line | S3 | 1/1 |
| giga side inset | 8 px | S3 | not checked |

`pnpm test:device` passes 18 of 18 boxes (Chrome 158 on macOS, 2026-12-02). It
depends on Apple's system font for line breaks, so it is only meaningful on
macOS.

## What LINE accepts (source S5)

`validate()` is held to all 172 recorded verdicts by
`tests/line-verdicts.test.ts`. Rules found this way that neither LINE's
documentation pages nor its OpenAPI document state:

- A bubble needs at least one block. A carousel holds 1 to 12 bubbles, all of
  the same size (an absent size counts as mega).
- A baseline box may hold only icon, text, filler and spacer.
- A video may only be the hero of a kilo, mega or giga bubble that is not in a
  carousel; its `altContent` must be a box or an image.
- The action of a button needs a non-empty `label`; actions elsewhere do not.
- A span needs non-empty `text`.
- A gradient angle must be at least `0deg` and less than `360deg`.
- Margins, spacing, paddings and `lineSpacing` may not be negative; offsets may.
- Unknown properties are rejected (`unknown field`).
- The `spacer` component, gone from the documentation and the OpenAPI
  document, is still accepted, with `size` xs…xxl and nothing else.

## Not measured yet

- **`spacer` on screen.** It is drawn from the rules for it in S1 (a fixed gap
  of the spacing keyword's size, `md` by default, which also suppresses keyword
  spacing after it). The reconstruction in S2 does not cover it, so this has
  not been compared with anything.

- **Our own iPhone calibration.** S3 is one device, one day, by someone else,
  and it does not state the iOS or LINE version. It has to be repeated, and the
  result stored here with device, OS, LINE version and date.
- **Android.** Nothing is known; there is no `android` profile.
- **On a phone:** default block paddings, button height and label weight,
  separator thickness, bubble width on screens other than 430 pt, sizes `xxs`
  and `3xl`–`5xl`, span line heights, icon line height. The `ios` profile
  assumes the Simulator's value for all of these.
- **`adjustMode: shrink-to-fit` and `scaling`.** S3 has measurements for both;
  the renderer does not implement them yet, so `validate()` reports them as
  `not-rendered`.
- **Video.** The Simulator shows `altContent`, and so does this renderer. What
  a phone shows before playback has not been measured.
- **Text without `wrap` that contains `\n`,** and `\n` inside a span.
