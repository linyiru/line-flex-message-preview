// Calibration messages: cards built so that a screenshot of LINE on a phone
// can be measured. Every card carries a red ruler of known size (the scale)
// above tinted boxes whose height, width and gaps are the measurements.
//
//   node scripts/calibration.ts                      rewrite calibration/*.json
//   node scripts/calibration.ts --validate --env-file .env
//                                                    ask LINE whether it accepts them (delivers nothing)
//   node scripts/calibration.ts --push <userId> --env-file .env
//                                                    SEND them to that user of a test channel
//
// See calibration/README.md for the whole procedure.

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { FlexBox, FlexBubble, FlexComponent, FlexIcon, FlexImage, FlexMessage, FlexText } from '../src/types.ts';

export const TINTS = ['#ffd6d6', '#d6ffd6', '#d6e4ff', '#fff3c4'];
const RED = '#ff0000';
const LONG = '一二三四五六七八九十 The quick brown fox jumps over the lazy dog 甲乙丙丁戊己庚辛壬癸 0123456789 子丑寅卯辰巳午未申酉戌亥';
const SHORT = '一二三四五六七八九十 The quick brown fox jumps over the lazy dog 甲乙丙丁戊';

const box = (contents: FlexComponent[], extra: Partial<FlexBox> = {}): FlexBox => ({ type: 'box', layout: 'vertical', contents, ...extra });
const text = (value: string, extra: Partial<FlexText> = {}): FlexText => ({ type: 'text', text: value, ...extra });
const ruler = (width: number): FlexBox => box([], { width: `${width}px`, height: '20px', backgroundColor: RED });
/** Wraps each item in a tinted box: the tint is what gets measured. */
const tinted = (items: FlexComponent[]): FlexBox[] => items.map((item, i) => box([item], { backgroundColor: TINTS[i % TINTS.length] }));

function card(label: string, contents: FlexComponent[]): FlexBubble {
  return {
    type: 'bubble',
    size: 'mega',
    header: box([text(label, { color: '#ffffff', size: 'xs', weight: 'bold' })], { backgroundColor: '#333333', paddingAll: 'md' }),
    body: box([ruler(200), ...contents], { spacing: 'md', paddingAll: 'lg' }),
  };
}

const sizes = ['xxs', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl'] as const;
const largeSizes = ['3xl', '4xl', '5xl'] as const;
const margins = ['none', 'xs', 'sm', 'md', 'lg', 'xl', 'xxl', '10px'] as const;

const cards: FlexBubble[] = [
  // Height of one line at each size.
  card('C1 line height xxs-xxl', tinted(sizes.map((size) => text(`${size} 測試Abc123`, { size })))),
  card('C2 line height 3xl-5xl', tinted(largeSizes.map((size) => text(`${size} 測Ab`, { size })))),
  // Wrapping and maxLines at the default size.
  card('C3 wrap, maxLines 1 2 3', tinted([text(LONG, { wrap: true }), ...[1, 2, 3].map((maxLines) => text(LONG, { wrap: true, maxLines }))])),
  // Line pitch at other sizes.
  card('C4 wrap xs sm lg xl', tinted((['xs', 'sm', 'lg', 'xl'] as const).map((size) => text(SHORT, { wrap: true, size })))),
  card('C5 lineSpacing 0 6 12 20', tinted([undefined, '6px', '12px', '20px'].map((lineSpacing) => text(SHORT, { wrap: true, size: 'sm', ...(lineSpacing ? { lineSpacing: lineSpacing as `${number}px` } : {}) })))),
  // Gaps between the tinted boxes are the margin keywords, in order.
  card('C6 margin none xs sm md lg xl xxl 10px', [
    box(margins.map((margin, i) => box([], { height: '10px', backgroundColor: TINTS[i % TINTS.length], margin }))),
  ]),
  // Same for the parent's spacing, one group per keyword.
  card('C7 spacing xs md xl', (['xs', 'md', 'xl'] as const).map((spacing) => box([0, 1, 2].map((i) => box([], { height: '10px', backgroundColor: TINTS[i] })), { spacing }))),
  // Buttons are transparent (link) so that the tint shows their height.
  card('C8 button md sm', tinted([
    { type: 'button', style: 'link', action: { type: 'postback', label: 'Button md', data: 'calibration' } },
    { type: 'button', style: 'link', height: 'sm', action: { type: 'postback', label: 'Button sm', data: 'calibration' } },
  ])),
  // Line breaks, and spans of mixed sizes on one line.
  card('C9 newlines, spans', tinted([
    text('no wrap line 1\nline 2'),
    text('行尾換行測試\n第二行\n', { wrap: true }),
    { type: 'text', contents: [{ type: 'span', text: 'xs ', size: 'xs' }, { type: 'span', text: 'xxl', size: 'xxl' }, { type: 'span', text: ' md' }] },
    { type: 'text', size: 'xxl', contents: [{ type: 'span', text: 'xxl ' }, { type: 'span', text: 'xs', size: 'xs' }] },
  ])),
  // Paddings by keyword: the tint of the inner box against the outer.
  card('C10 padding xs md xxl 10%', (['xs', 'md', 'xxl', '10%'] as const).map((paddingAll, i) =>
    box([box([], { height: '10px', backgroundColor: '#333333' })], { backgroundColor: TINTS[i], paddingAll }),
  )),
];

// A second round, sent one by one and not part of the carousel: what the first
// ten cards left unmeasured.
const [T0, T1, T2, T3] = TINTS as [string, string, string, string];
export const DARK = '#333333';
// Separators and borders are black, which is not a colour that gets measured:
// what is read is where they leave the tinted boxes.
const BLACK = '#000000';
const bar = (backgroundColor: string, extra: Partial<FlexBox> = {}): FlexBox => box([], { height: '10px', backgroundColor, ...extra });
const row = (contents: FlexComponent[], extra: Partial<FlexBox> = {}): FlexBox => box(contents, { layout: 'horizontal', ...extra });
const fixed = (backgroundColor: string, extra: Partial<FlexBox> = {}): FlexBox => bar(backgroundColor, { flex: 0, width: '40px', ...extra });
const separator = (margin?: 'md' | 'xl' | 'xxl'): FlexComponent => ({ type: 'separator', color: BLACK, ...(margin ? { margin } : {}) });
const absolute = (backgroundColor: string, extra: Partial<FlexBox>): FlexBox => bar(backgroundColor, { width: '40px', position: 'absolute', ...extra });
const numbered = (count: number) => Array.from({ length: count }, (_, i) => `${i + 1} 行高測試 line pitch`).join('\n');

const extras: FlexBubble[] = [
  // Many lines, so that the pitch of a line can be told from the rounding of the box.
  card('C11 20 lines md', tinted([text(numbered(20), { wrap: true })])),
  card('C12 24 lines xs', tinted([text(numbered(24), { wrap: true, size: 'xs' })])),
  card('C13 flex in a row and a column', [
    row([bar(T0, { flex: 1 }), bar(T1, { flex: 2 }), bar(T2, { flex: 3 })]),
    row([bar(T0), bar(T1), bar(T2)], { spacing: 'md' }),
    row([bar(T0, { flex: 0, width: '50px' }), { type: 'filler' }, bar(T1, { flex: 0, width: '30px' })]),
    row([bar(T0, { flex: 2 }), bar(T1, { flex: 0, width: '40px' }), bar(T2, { flex: 1, margin: 'xl' }), bar(T3, { margin: '10px' })]),
    box([box([], { flex: 1, backgroundColor: T0 }), box([], { flex: 2, backgroundColor: T1 })], { height: '60px' }),
  ]),
  card('C14 separators', [
    box([bar(T0), separator(), bar(T1), separator('md'), bar(T2), separator('xxl'), bar(T3)]),
    row([bar(T0, { height: '20px' }), separator(), bar(T1, { height: '20px' }), separator('md'), bar(T2, { height: '20px' }), separator('xl'), bar(T3, { height: '20px' })]),
    box([bar(T0), separator(), bar(T1), bar(T2)], { spacing: 'md' }),
  ]),
  // LINE takes a spacer only as the first or the last component of a box, so
  // each one sits next to a dark bar in a tinted box: the tint left over is the spacer.
  card('C15 spacer md xs xxl, first, with spacing, in a row', [
    box([bar(DARK), { type: 'spacer' }], { backgroundColor: T0 }),
    box([bar(DARK), { type: 'spacer', size: 'xs' }], { backgroundColor: T1 }),
    box([bar(DARK), { type: 'spacer', size: 'xxl' }], { backgroundColor: T2 }),
    box([{ type: 'spacer', size: 'sm' }, bar(DARK)], { backgroundColor: T3 }),
    box([bar(DARK), { type: 'spacer', size: 'sm' }], { backgroundColor: T0, spacing: 'md' }),
    box([{ type: 'spacer', size: 'sm' }, bar(DARK)], { backgroundColor: T1, spacing: 'md' }),
    row([bar(DARK), { type: 'spacer', size: 'xl' }], { backgroundColor: T2 }),
    row([{ type: 'spacer' }, bar(DARK)], { backgroundColor: T3, spacing: 'md' }),
  ]),
  card('C16 border light normal medium semi-bold bold 6px', [
    ...(['light', 'normal', 'medium', 'semi-bold', 'bold', '6px'] as const).map((borderWidth, i) =>
      box([], { height: '20px', backgroundColor: TINTS[i % TINTS.length], borderWidth, borderColor: BLACK }),
    ),
    box([bar(DARK)], { backgroundColor: T2, borderWidth: 'bold', borderColor: BLACK, paddingAll: 'md' }),
  ]),
  card('C17 offsets', [
    box(
      [
        absolute(T0, { offsetTop: 'none', offsetStart: 'none' }),
        absolute(T1, { offsetTop: 'xl', offsetStart: 'xxl' }),
        absolute(T2, { offsetTop: '40px', offsetEnd: 'none' }),
        absolute(T3, { offsetBottom: 'lg', offsetEnd: 'sm' }),
        absolute(DARK, { offsetTop: '50%', offsetStart: '25%' }),
      ],
      { height: '90px' },
    ),
    box([bar(T0, { width: '100px' }), bar(T1, { width: '100px', position: 'relative', offsetTop: 'md', offsetStart: 'xl' }), bar(T2, { width: '100px', margin: 'xl' })]),
  ]),
  card('C18 sizes, alignment, paddings', [
    bar(T0, { width: '50%' }),
    bar(T1, { width: '120px' }),
    box([bar(DARK)], { backgroundColor: T2, maxWidth: '100px', paddingAll: 'xs' }),
    row([fixed(T0), fixed(T1)], { justifyContent: 'center' }),
    row([fixed(T0), fixed(T1), fixed(T2)], { justifyContent: 'space-between' }),
    row([fixed(T0), fixed(T1)], { justifyContent: 'flex-end' }),
    row([fixed(T0), fixed(T1, { height: '30px' })], { alignItems: 'center' }),
    row([fixed(T0), fixed(T1, { height: '30px' })], { alignItems: 'flex-end' }),
    box([bar(T0, { width: '60px' })], { alignItems: 'flex-end' }),
    box([bar(DARK)], { backgroundColor: T3, paddingTop: 'lg', paddingStart: 'xl', paddingEnd: 'xs', paddingBottom: 'none' }),
  ]),
  // The default colours of a button are in the palette: a phone that paints
  // them differently shows up as a missing box.
  card('C19 button primary, secondary', [
    { type: 'button', style: 'primary', action: { type: 'postback', label: 'Primary md', data: 'calibration' } },
    { type: 'button', style: 'secondary', height: 'sm', action: { type: 'postback', label: 'Secondary sm', data: 'calibration' } },
  ]),
];

// A third round: pictures. They are flat colours of the palette (see
// scripts/calibration-images.ts), so a picture is measured like a tinted box.
// Within one row of a card each colour appears once: the reader takes the
// whole stretch of a colour in a row for one box.
const PICTURES = 'https://raw.githubusercontent.com/linyiru/line-flex-message-preview/687cdd25c72f388797fdb1c2c013645c0ac24dcf/calibration/images/';
const picture = (name: string, extra: Partial<FlexImage> = {}): FlexImage => ({ type: 'image', url: `${PICTURES}${name}.png`, ...extra });
/** A flat tint that covers its frame, whatever the frame's ratio: the tint is the frame. */
const flat = (tint: number, extra: Partial<FlexImage> = {}): FlexImage => picture(`t${tint}`, { aspectMode: 'cover', ...extra });
const icon = (name: string, extra: Partial<FlexIcon> = {}): FlexIcon => ({ type: 'icon', url: `${PICTURES}${name}.png`, ...extra });
const baseline = (contents: FlexComponent[], extra: Partial<FlexBox> = {}): FlexBox => box(contents, { layout: 'baseline', ...extra });
/** A baseline box on a tint that shows at both sides: the tint is the height of the line. */
const lined = (contents: FlexComponent[], extra: Partial<FlexBox> = {}): FlexBox => box([baseline(contents, extra)], { backgroundColor: T3, paddingStart: 'md', paddingEnd: 'md' });
/** A bubble with a hero and no header: the label goes under the ruler. */
const heroCard = (label: string, hero: FlexImage, size: FlexBubble['size'] = 'mega'): FlexBubble => ({
  type: 'bubble',
  size,
  hero,
  body: box([ruler(200), text(label, { size: 'xs' })], { spacing: 'md', paddingAll: 'lg' }),
});

const images: FlexBubble[] = [
  // Width by size keyword; the default ratio is 1:1 and the default place is the middle.
  card('I1 image size xxs xs sm md lg', (['xxs', 'xs', 'sm', 'md', 'lg'] as const).map((size, i) => picture(`t${i % 4}`, { size }))),
  card('I2 image size xl xxl 3xl 4xl 5xl, 3:1', (['xl', 'xxl', '3xl', '4xl', '5xl'] as const).map((size, i) => flat(i % 4, { size, aspectRatio: '3:1' }))),
  // The body is 276 px wide inside its padding: 400px and 150% are wider than that.
  card('I3 image size full 50% 120px 400px 150%', [
    flat(0, { size: 'full', aspectRatio: '4:1' }),
    flat(1, { size: '50%', aspectRatio: '2:1' }),
    flat(2, { size: '120px', aspectRatio: '2:1' }),
    flat(3, { size: '400px', aspectRatio: '4:1' }),
    flat(0, { size: '150%', aspectRatio: '4:1' }),
  ]),
  card('I4 aspectRatio 20:13 16:9 3:1 1:2 at sm, 1:3 at xxs', [
    flat(0, { size: 'sm', aspectRatio: '20:13' }),
    flat(1, { size: 'sm', aspectRatio: '16:9' }),
    flat(2, { size: 'sm', aspectRatio: '3:1' }),
    flat(3, { size: 'sm', aspectRatio: '1:2' }),
    flat(0, { size: 'xxs', aspectRatio: '1:3' }),
  ]),
  // A picture that is not of its frame's ratio: fitted inside it, over the
  // frame's own colour, or covering it; the square in the middle of the last
  // three tells the scale and what was cut.
  card('I5 fit and cover', [
    picture('wide-t1', { size: 'sm', backgroundColor: T3 }),
    picture('tall-t2', { size: 'sm', backgroundColor: T3 }),
    picture('target-wide', { aspectMode: 'cover' }),
    picture('target-tall', { aspectMode: 'cover' }),
    picture('target-wide', { aspectRatio: '3:1' }),
  ]),
  card('I6 align, gravity, margin', [
    flat(0, { size: 'sm', aspectRatio: '2:1', align: 'start' }),
    flat(1, { size: 'sm', aspectRatio: '2:1', align: 'end' }),
    row([bar(DARK, { flex: 0, width: '10px', height: '100px' }), flat(0, { size: 'xs', gravity: 'top' }), flat(1, { size: 'xs', gravity: 'center' }), flat(2, { size: 'xs', gravity: 'bottom' })]),
    box([flat(0, { size: 'xs', aspectRatio: '2:1' }), flat(1, { size: 'xs', aspectRatio: '2:1', margin: 'xl' }), flat(2, { size: 'xs', aspectRatio: '2:1', margin: 'none' })], { spacing: 'md' }),
  ]),
  // In a row each picture has a share of the width: narrower than its share,
  // wider than it, not flexing, and filling it.
  card('I7 images in a row', [
    row([flat(0, { aspectRatio: '2:1' }), flat(1, { aspectRatio: '2:1' })]),
    row([flat(0, { size: 'lg' }), flat(1, { size: 'lg' }), flat(2, { size: 'lg' }), flat(3, { size: 'lg' })]),
    row([flat(0, { size: 'xs', flex: 0 }), flat(1, { size: 'xs', flex: 2 }), flat(2, { size: 'xs', flex: 1 })]),
    row([flat(0, { size: 'full', aspectRatio: '2:1' }), flat(1, { size: 'full', aspectRatio: '2:1' })], { spacing: 'md' }),
  ]),
  heroCard('I8 hero full 20:13 cover', picture('target-wide', { size: 'full', aspectRatio: '20:13', aspectMode: 'cover' })),
  heroCard('I9 hero of the default size', picture('t1')),
  heroCard('I10 hero full 1:1 fit', picture('wide-t1', { size: 'full', backgroundColor: T3 })),
  heroCard('I11 hero full 20:13 cover, kilo', flat(2, { size: 'full', aspectRatio: '20:13' }), 'kilo'),
  // Icons: as wide and as high as their size, unless a ratio says wider.
  card('I12 icon sizes, ratio', [
    baseline([icon('t0', { size: 'xxs' }), icon('t1', { size: 'xs' }), icon('t2', { size: 'sm' }), icon('t3'), icon('dark', { size: 'lg' })]),
    baseline([icon('t0', { size: 'xl' }), icon('t1', { size: 'xxl' }), icon('t2', { size: '3xl' }), icon('t3', { size: '4xl' })]),
    baseline([icon('t0', { size: '5xl' }), icon('t2', { size: '30px' }), icon('wide-t1', { aspectRatio: '2:1' })]),
    baseline([icon('wide-t1', { size: 'xl' }), icon('tall-t2', { size: 'xl' }), icon('t0', { size: 'xl', aspectRatio: '3:1' })]),
  ]),
  // Icons sit on the baseline of the text beside them; the tint behind is the line.
  card('I13 baseline boxes', [
    lined([icon('t0'), icon('t1'), text('md 測試Abc')]),
    lined([icon('t0'), text('xxl 測試', { size: 'xxl' })]),
    lined([icon('t0', { size: 'xxl' }), text('xs 測試Abc', { size: 'xs' })]),
    lined([icon('t0'), icon('t1'), icon('t2')], { spacing: 'md' }),
    lined([icon('t0'), icon('t1', { margin: 'xl' }), icon('t2', { margin: 'none' })], { spacing: 'sm' }),
    lined([icon('t0'), text('4.0'), icon('t1')]),
    lined([icon('t0'), text('4.0', { flex: 0 }), icon('t1')]),
    lined([text('xs', { size: 'xs', flex: 0 }), text('xxl', { size: 'xxl', flex: 0 }), icon('t0')]),
  ]),
];

const carousel: FlexMessage = { type: 'flex', altText: 'Calibration carousel (10 cards)', contents: { type: 'carousel', contents: cards } };

// One single bubble per size, with no padding set: the tinted boxes sit at the
// default padding of each block, and the bubble itself shows its width.
const RULER = 80;
const bubbleSizes = ['nano', 'micro', 'deca', 'hecto', 'kilo', 'mega', 'giga'] as const;
const single = (size: (typeof bubbleSizes)[number], footer: boolean): FlexMessage => ({
  type: 'flex',
  altText: `Calibration bubble ${size}${footer ? ' with footer' : ''}`,
  contents: {
    type: 'bubble',
    size,
    header: box([box([], { height: '20px', backgroundColor: TINTS[0] })]),
    body: box([ruler(RULER), box([], { height: '20px', backgroundColor: TINTS[1] })]),
    ...(footer ? { footer: box([box([], { height: '20px', backgroundColor: TINTS[2] })]) } : {}),
  },
});
const singles: FlexMessage[] = [...bubbleSizes.map((size) => single(size, true)), ...(['kilo', 'mega'] as const).map((size) => single(size, false))];

/**
 * Every card and bubble as a message of its own, for capturing without touch
 * input: a message that has just arrived is shown whole, at the bottom of the
 * chat, with no swiping.
 */
const each: { name: string; message: FlexMessage }[] = [
  ...cards.map((contents, i) => ({ name: `c${String(i + 1).padStart(2, '0')}`, message: { type: 'flex' as const, altText: `Calibration card C${i + 1}`, contents } })),
  ...singles.map((message) => ({ name: message.altText.replace('Calibration bubble ', 's-').replace(' with footer', '-footer'), message })),
  { name: 'carousel', message: carousel },
  ...extras.map((contents, i) => ({ name: `c${i + 11}`, message: { type: 'flex' as const, altText: `Calibration card C${i + 11}`, contents } })),
  ...images.map((contents, i) => ({ name: `i${String(i + 1).padStart(2, '0')}`, message: { type: 'flex' as const, altText: `Calibration card I${i + 1}`, contents } })),
];

/** The flat colours a screenshot is searched for. */
const palette = [RED, ...TINTS, DARK, '#17c950', '#dcdfe5'];

export const calibration = {
  carousel,
  singles,
  extras: each.filter(({ name }) => /^c1[1-9]$/.test(name)).map(({ message }) => message),
  images: each.filter(({ name }) => name.startsWith('i')).map(({ message }) => message),
  each,
  palette,
  rulerColor: RED,
  cardRuler: 200,
  singleRuler: RULER,
  /** Where the pictures are fetched from; the files are in calibration/images/. */
  pictures: PICTURES,
};

if (import.meta.main) {
  const { values } = parseArgs({ options: { push: { type: 'string' }, validate: { type: 'boolean' }, 'env-file': { type: 'string' } } });
  const dir = join(import.meta.dirname, '..', 'calibration');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'carousel.json'), `${JSON.stringify(carousel, null, 2)}\n`);
  await writeFile(join(dir, 'singles.json'), `${JSON.stringify(singles, null, 2)}\n`);
  await writeFile(join(dir, 'extras.json'), `${JSON.stringify(calibration.extras, null, 2)}\n`);
  await writeFile(join(dir, 'images.json'), `${JSON.stringify(calibration.images, null, 2)}\n`);
  console.log(`wrote calibration/carousel.json (${cards.length} cards) and calibration/singles.json (${singles.length} bubbles)`);

  if (values.push || values.validate) {
    if (values['env-file']) process.loadEnvFile(values['env-file']);
    const API = 'https://api.line.me';
    let token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!token) {
      const { LINE_CHANNEL_ID: id, LINE_CHANNEL_SECRET: secret } = process.env;
      if (!id || !secret) {
        console.error('set LINE_CHANNEL_ACCESS_TOKEN, or LINE_CHANNEL_ID and LINE_CHANNEL_SECRET (a test channel).');
        process.exit(2);
      }
      const response = await fetch(`${API}/oauth2/v3/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
      });
      if (!response.ok) throw new Error(`could not issue a channel access token: HTTP ${response.status}`);
      token = ((await response.json()) as { access_token: string }).access_token;
    }
    // At most five messages per request.
    const batches: FlexMessage[][] = [[carousel]];
    for (const list of [singles, calibration.extras, calibration.images]) for (let i = 0; i < list.length; i += 5) batches.push(list.slice(i, i + 5));
    let failed = false;
    for (const messages of batches) {
      const url = values.push ? `${API}/v2/bot/message/push` : `${API}/v2/bot/message/validate/push`;
      const body = values.push ? { to: values.push, messages } : { messages };
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      const answer = await response.text();
      console.log(`${values.push ? 'push' : 'validate'} ${messages.map((m) => m.altText).join(' | ')}: HTTP ${response.status} ${answer}`);
      if (!response.ok) failed = true;
    }
    process.exit(failed ? 1 : 0);
  }
}
