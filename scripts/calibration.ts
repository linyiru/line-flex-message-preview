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
import type { FlexBox, FlexBubble, FlexComponent, FlexMessage, FlexText } from '../src/types.ts';

const TINTS = ['#ffd6d6', '#d6ffd6', '#d6e4ff', '#fff3c4'];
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

export const calibration = { carousel, singles };

if (import.meta.main) {
  const { values } = parseArgs({ options: { push: { type: 'string' }, validate: { type: 'boolean' }, 'env-file': { type: 'string' } } });
  const dir = join(import.meta.dirname, '..', 'calibration');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'carousel.json'), `${JSON.stringify(carousel, null, 2)}\n`);
  await writeFile(join(dir, 'singles.json'), `${JSON.stringify(singles, null, 2)}\n`);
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
    for (let i = 0; i < singles.length; i += 5) batches.push(singles.slice(i, i + 5));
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
