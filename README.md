# line-flex-message-preview

Renders [LINE Flex Message](https://developers.line.biz/en/docs/messaging-api/using-flex-messages/)
JSON in a web page, the way a phone shows it, so that a message can be
previewed before it is sent.

- **No framework, no runtime dependencies.** A `<flex-message>` custom element,
  plus functions that return an HTML string or a DOM element.
- **Isolated in both directions.** The preview lives in a shadow root: the
  page's CSS cannot restyle it and its CSS cannot leak out. This is tested
  against a deliberately hostile stylesheet.
- **Measured, not guessed.** LINE does not publish how Flex Messages are drawn.
  Every metric here is a recorded measurement ([docs/measurements.md](docs/measurements.md)),
  and the layout, pictures and icons included, is compared box by box with
  screenshots of LINE on an iPhone and with LINE's Flex Message Simulator.
- **Safe with untrusted messages.** No value from the JSON is ever written into
  markup or CSS as-is, and actions are reported as events, never followed.
- **A validator** held to LINE's own answers about 458 single-rule messages,
  actions and `altText` included, which also says which properties the preview
  cannot show faithfully.

> **Status: 0.1.** Early: the API may still change before 1.0. See
> [What is not done](#what-is-not-done).

## Install

```sh
npm install line-flex-message-preview
```

ES modules only, with type declarations, and no dependencies of its own.

## Use

### The element

```html
<flex-message>
  <script type="application/json">
    { "type": "bubble", "body": { "type": "box", "layout": "vertical",
      "contents": [{ "type": "text", "text": "Hello" }] } }
  </script>
</flex-message>

<script type="module">
  import 'line-flex-message-preview/define';
</script>
```

The message can be a whole Flex message (`{ "type": "flex", "altText": …, "contents": … }`)
or just its bubble or carousel. For a live preview, set the property; it
re-renders on every change:

```js
const preview = document.querySelector('flex-message');
preview.message = message;           // an object, or a JSON string

preview.addEventListener('flex-message-render', (event) => {
  // Problems in the message; see "Validation" below.
  console.log(event.detail.issues);
});
preview.addEventListener('flex-message-action', (event) => {
  // The user tapped something with an action. Nothing was opened or sent.
  console.log(event.detail.path, event.detail.action);
});
```

| | |
|---|---|
| `message` property | The message to show. `null` goes back to the child `<script type="application/json">`, which is re-read whenever it changes. |
| `profile` attribute | `ios` (default) or `simulator`. See [Fidelity](#fidelity). The `profile` property takes a custom `Profile` object. |
| `annotate` attribute | Adds `data-path` (a JSON Pointer into the bubble or carousel) to every component in the shadow root. |
| `frame` attribute | Draws the chat around the message: its background and the sender's picture, with the bubble where a phone puts it. `frame="390"` makes the screen that many px wide; `frame` alone, as wide as the element. See [Width](#width). |
| `issues` property | The problems found at the last render. |
| `render()` | Renders immediately instead of at the next microtask. |
| `flex-message-render` event | After each render; `detail.issues`. |
| `flex-message-action` event | On a tap on a component with an `action`; `detail.action`, `detail.path`. Bubbles and crosses shadow boundaries. |
| `::part(error)` | The notice shown in place of a message that is not Flex JSON at all. |

Importing `…/define` registers the element. To choose the tag name or the
moment, import `defineFlexMessageElement` from `…/element` instead; that module
and the main entry have no side effects and are safe to import on a server.
For a page without a bundler, `dist/flex-message.bundle.js` is the same thing
in one file (about 38 kB minified).

To reserve space before the element is defined:

```css
flex-message:not(:defined) { display: block; min-height: 200px; }
```

### Static HTML

```js
import { renderToString } from 'line-flex-message-preview';

const html = renderToString(message, { nonce });
// <flex-message profile="ios"><template shadowrootmode="open"><style nonce="…">…
```

The result uses a [declarative shadow root](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template#shadowrootmode),
so it displays with no JavaScript and is isolated just the same. It contains no
`style` attributes, so a Content-Security-Policy that allows styles by nonce is
enough. If the element is defined later, it adopts this markup as it is.
`renderToString(message, { frame: 390 })` draws the chat frame, as the
`frame` attribute does. `renderDocument()` wraps the same output in a complete
page, which is what the screenshot script uses:

```sh
node scripts/screenshot.ts message.json out.png --profile ios --width 375
node scripts/screenshot.ts message.json out.png --frame 390 --width 414
```

`renderToElement(message, options)` returns a detached element for those who
want to place it in their own shadow root together with `stylesheetFor(profile)`.

### Validation

```js
import { validate } from 'line-flex-message-preview';

validate(message);
// [{ path: '/contents/body/contents/0/colour', severity: 'error',
//    code: 'unknown-property', message: 'text has no property "colour".' }]
```

- **`error`**: LINE rejects the message (unknown or missing properties, wrong
  value shapes, misplaced components, an action it does not take, text over
  its limit), or it cannot be rendered.
- **`warning`**: LINE accepts it, but the preview will not match the phone
  (`not-rendered`), the component is deprecated, or a number or boolean
  stands where LINE's documentation asks for a string.

Actions are checked as LINE checks them in a Flex message: the five types it
takes there (`uri`, `message`, `postback`, `datetimepicker`, `clipboard`),
the properties of each, the schemes and characters of a `uri`, the formats
and order of a datetimepicker's `initial`, `min` and `max`, and every length
limit, each counted the way LINE counts it. So is the `altText` of a whole
message.

It is held to LINE's own answers: `spec/line-verdicts.json` records what LINE
said about 458 single-rule messages (`tests/line-cases.ts`), and the test suite
requires `validate()` to agree with every one of them. It is still a fast
offline check rather than LINE's verdict on *your* message. For that, LINE has
an endpoint that validates without delivering anything:

```sh
node scripts/validate-with-line.ts --env-file .env tests/fixtures/*.json
```

It needs the credentials of a **test** channel with no real friends, and it
fails when LINE and `validate()` disagree.

### Theming

Nothing outside can style the inside, by design. Two custom properties are the
exceptions:

| property | default |
|---|---|
| `--flex-message-font-family` | the system font stack (`-apple-system, …, sans-serif`) |
| `--flex-message-bubble-background` | `#ffffff` |
| `--flex-message-chat-background` | `#1a1a1a`, LINE's chat in dark mode; the background of the frame |
| `--flex-message-sender-background` | `#c8e9f9`; the sender's picture in the frame. Takes any CSS background, so `url(…) center / cover` shows a picture |

The font matters for fidelity: line breaks depend on glyph widths, so a preview
on Windows or Linux will wrap long text differently from an iPhone. Heights of
single lines do not depend on it.

### Width

The element is as wide as its container, and a bubble as wide as its size
allows (`mega` is 300 px, for example). Two things use the container's width
the way a phone uses its screen's: a `giga` bubble fills it but for 8 px on
each side, and each bubble of a carousel takes 80% of it. To see those as a
particular phone shows them, give the message that phone's screen:

```html
<flex-message frame="390"></flex-message>   <!-- an iPhone 12 to 16 -->
```

The frame is the chat as far as it bears on the message: the background, the
sender's picture 8 px from the edge, a bubble 44 px from it, and a giga
bubble or a carousel running from edge to edge with no picture. A screen
wider than the element stops at the element's width. Without a frame, the
same widths come from the element's own:

```css
flex-message { width: 390px; }
```

## Fidelity

There are two references one could aim for, and they disagree:

| | `ios` profile (default) | `simulator` profile |
|---|---|---|
| target | LINE on an iPhone | LINE's Flex Message Simulator |
| line height | `1.1934em`, the system font's own | `1.4` (about 17% taller) |
| `maxLines`, `lineSpacing` | applied | ignored, as the Simulator ignores them |
| a line break in text without `wrap` | a space | a new line |
| separator | takes half a px | drawn over the edge of the next component |
| carousel | 8 px before and between bubbles | 7 px before, 9 px between |
| icon | a box of its size, standing on the text's baseline | part of a line of text, 1.4 times its size high |
| how it is checked | 1 610 measurements of 42 calibration bubbles in their chat frame, each within 1 px of screenshots of LINE on an iPhone 12 (`pnpm test:device`) | 311 cases, 3 488 boxes and computed styles within 0.02 px of a reconstruction of the Simulator (`pnpm test:parity`) |

The `simulator` profile exists so that everything the two have in common
(spacing, sizes, flex behaviour, paddings, colours) can be regression-tested
exhaustively and automatically. The `ios` profile is that, plus what a phone
was measured to do differently. Where every number comes from, and what has
not been measured yet, is in [docs/measurements.md](docs/measurements.md); the
messages, the bubbles cut from the phone's screenshots and the way to repeat
the measurement on another phone are in [calibration/](calibration/README.md).

### What is not done

- **Other phones.** The `ios` profile is measured on one iPhone (390 px wide,
  3x, dark mode, default text size). Android has not been measured at all.
- **Exact line breaks.** A line that is full to within a pixel or two can
  break one character earlier or later than on the phone.
- **`adjustMode: shrink-to-fit`, `scaling`, animated images.** Accepted by
  `validate()` with a `not-rendered` warning, drawn as if absent.
- **Video.** The `altContent` is shown in its place.
- **The rest of the chat.** The frame is the background and the sender's
  picture. The time beside or under a bubble, the title bar and the input bar
  are not drawn, and the background is dark mode's: light mode has not been
  measured.
- **Browsers.** Tested in Chrome 158. The features used need Chrome 111,
  Safari 16.4 or Firefox 123 for the static output; the element falls back to a
  `<style>` element where constructable stylesheets are missing. Safari and
  Firefox have not been run yet.
- **A broken image in static output** shows the browser's broken-image icon;
  the element hides it.

## Security

A message is treated as untrusted input.

- Text goes in as text nodes (or escaped, in string output).
- Lengths, colours, angles and ratios are parsed and re-serialised from the
  parsed value; anything that does not parse is dropped.
- Images load only from `https:` URLs without credentials, with
  `referrerpolicy="no-referrer"`. Note that showing a message does fetch its
  images from wherever the message says.
- Actions are never executed. No link is ever emitted.
- `tests/security.test.ts` puts hostile values into every property of every
  component (over a thousand renderings) and checks the tags, the fetched URLs
  and the generated CSS separately.

## Tracking LINE

- **Schema.** `spec/flex-schemas.json` is a digest of the `Flex*` schemas, and
  of the schemas of the actions, in
  [LINE's OpenAPI document](https://github.com/line/line-openapi) (Apache-2.0).
  `pnpm spec:check` fails when upstream has changed; after `pnpm spec:update`,
  `tests/spec.test.ts` fails until `validate()` knows every new property and
  action type, and the profile has a value for every new keyword.
- **Acceptance.** `node scripts/line-verdicts.ts --env-file .env` asks LINE again about
  every case in `tests/line-cases.ts` and rewrites `spec/line-verdicts.json`;
  a changed verdict then fails `tests/line-verdicts.test.ts`.
- **Rendering.** The parity test pins the Simulator's stylesheet by sha256 and
  stops when it changes.
- A scheduled workflow (`.github/workflows/upstream.yml`) runs both weekly.

## Develop

Needs Node 22.18 or later, pnpm, and Chrome for the browser tests (set
`CHROME_PATH` if it is not in a usual place). Sources run as they are; there is
no build step for tests.

```sh
pnpm install
pnpm test           # unit tests: rendering, validation, security, schema, LINE's recorded verdicts
pnpm build          # dist/ (ES modules, types, single-file bundle)
pnpm test:browser   # the element in Chrome: isolation and behaviour
pnpm test:parity    # layout against the Simulator reconstruction (downloads into .cache/)
pnpm test:device    # the ios profile against the recorded iPhone measurements (macOS only)
pnpm demo           # playground at http://127.0.0.1:4173/examples/
```

A release is a pushed tag: `git tag v1.2.3 && git push origin v1.2.3`, with
that version in `package.json`. `.github/workflows/publish.yml` runs the tests
and publishes to npm through [trusted publishing](https://docs.npmjs.com/trusted-publishers);
no npm token is stored anywhere.

The browser tests drive a local Chrome directly and add no dependency. The only
development dependencies are TypeScript, esbuild and Node's type definitions.

```
src/tree.ts       Flex JSON → element tree (the one place layout is decided)
src/profile.ts    metrics per target
src/styles.ts     the stylesheet inside the shadow root
src/html.ts       tree → HTML string        src/dom.ts      tree → DOM
src/element.ts    <flex-message>            src/validate.ts structural validation
src/values.ts     parsers for every value shape
```

## Origins and licence

[MIT](LICENSE). This is an independent implementation written from LINE's
public documentation and from measurements; it contains no code or stylesheet
from LINE or from other renderers. The test suite compares against
[lis186/line-flex-message-skill](https://github.com/lis186/line-flex-message-skill)
(MIT), whose probe corpus and iPhone measurements made that comparison
possible; it is fetched at test time and not redistributed here.

Not affiliated with or endorsed by LY Corporation. LINE is a trademark of
LY Corporation.
