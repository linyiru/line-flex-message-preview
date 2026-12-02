// What the phone-against-preview comparison shares between the script that
// reads new screenshots (scripts/device-compare.ts) and the test that holds
// the preview to the measurements already recorded (tests/browser/device.ts).

import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderToString } from '../../src/index.ts';
import { calibration } from '../calibration.ts';
import { screenshot } from './chrome.ts';
import { measure, type ColoredBox, type Measurement, type MeasureOptions, type Rect } from './measure.ts';
import { decodePng, type Image } from './png.ts';

/** What was read off one phone: calibration/shots/<name>/measurements.json. */
export interface DeviceMeasurements {
  date: string;
  device: { model: string; productType: string; os: string; appearance: string; textSize: string };
  line: { version: string | null };
  note: string | null;
  /** Width of the screen in CSS px, and screenshot pixels per CSS px. */
  screenWidth: number;
  scale: number;
  bubbles: Record<string, {
    altText: string;
    /** sha256 of the message as sent, so that a measurement stays tied to it. */
    message: string;
    /** Distance of the bubble from the left edge of the screen, in CSS px. */
    left: number;
    bubble: { width: number; height: number };
    rulerScale: number;
    boxes: ColoredBox[];
    /** The sender's picture beside the bubble, in CSS px from the bubble's top left corner; absent where the phone shows none. */
    sender?: Rect;
  }>;
}

export const BACKGROUND = '#1a1a1a';
const PICTURES = `${pathToFileURL(join(import.meta.dirname, '..', '..', 'calibration', 'images')).href}/`;

export const digest = (message: unknown) => createHash('sha256').update(JSON.stringify(message)).digest('hex');

export function measureOptions(name: string, scale: number): MeasureOptions {
  return {
    scale,
    ruler: { color: calibration.rulerColor, width: name.startsWith('s-') ? calibration.singleRuler : calibration.cardRuler },
    palette: calibration.palette,
  };
}

/** Space around the preview's screen in its photograph, in CSS px. */
const MARGIN = 20;

/**
 * This package's rendering of a message in its chat frame, as wide as the
 * phone's screen, photographed and measured like a phone's. `left` is the
 * distance of the bubble from the left edge of that screen.
 */
export async function previewOf(
  name: string,
  message: unknown,
  options: { profile: string; screenWidth: number; scale: number },
): Promise<{ image: Image; measurement: Measurement; left: number }> {
  const work = await mkdtemp(join(tmpdir(), 'flex-preview-'));
  try {
    const page = join(work, 'page.html');
    const shot = join(work, 'page.png');
    // The pictures are read from calibration/images/ rather than fetched, and
    // at once, so that the photograph does not depend on the network.
    const html = renderToString(message, { profile: options.profile, frame: options.screenWidth }).replaceAll(calibration.pictures, PICTURES).replaceAll(' loading="lazy"', '');
    await writeFile(page, `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><style>html,body{margin:0}body{background:${BACKGROUND};padding:${MARGIN}px}</style>${html}</html>`);
    await screenshot(pathToFileURL(page).href, shot, { width: 800, height: 900, scale: options.scale });
    const image = decodePng(await readFile(shot));
    const measurement = measure(image, measureOptions(name, options.scale));
    return { image, measurement, left: Math.round((measurement.bubblePixels.x / options.scale - MARGIN) * 100) / 100 };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export interface Difference {
  name: string;
  field: string;
  device: number;
  preview: number;
}

/** Every number measured on the phone next to the preview's. */
export function compare(
  name: string,
  phone: { left: number; bubble: { width: number; height: number }; boxes: ColoredBox[]; sender?: Rect },
  { measurement: preview, left }: { measurement: Measurement; left: number },
): Difference[] {
  const rows: Difference[] = [
    { name, field: 'bubble left', device: phone.left, preview: left },
    { name, field: 'bubble width', device: phone.bubble.width, preview: preview.bubble.width },
    { name, field: 'bubble height', device: phone.bubble.height, preview: preview.bubble.height },
  ];
  if (phone.sender && preview.sender) {
    for (const key of ['x', 'y', 'width', 'height'] as const) rows.push({ name, field: `sender's picture ${key}`, device: phone.sender[key], preview: preview.sender[key] });
  } else if (phone.sender || preview.sender) {
    rows.push({ name, field: `sender's picture is only ${phone.sender ? 'on the phone' : 'in the preview'} (counts as 1000)`, device: 0, preview: 1000 });
  }
  if (phone.boxes.length !== preview.boxes.length) {
    rows.push({ name, field: 'number of boxes (a mismatch counts as 1000)', device: phone.boxes.length, preview: preview.boxes.length + 1000 });
    return rows;
  }
  phone.boxes.forEach((box, i) => {
    const other = preview.boxes[i]!;
    const label = `box ${i + 1} ${box.color}`;
    if (other.color !== box.color) rows.push({ name, field: `${label} is ${other.color} in the preview (counts as 1000)`, device: 0, preview: 1000 });
    for (const key of ['x', 'y', 'width', 'height'] as const) rows.push({ name, field: `${label} ${key}`, device: box[key], preview: other[key] });
  });
  return rows;
}

export interface Tally {
  compared: number;
  failures: Difference[];
  worst: number;
}

export function tally(rows: Difference[], tolerance: number, into: Tally = { compared: 0, failures: [], worst: 0 }): Tally {
  for (const row of rows) {
    const difference = Math.abs(row.device - row.preview);
    into.compared++;
    into.worst = Math.max(into.worst, difference);
    if (difference > tolerance) into.failures.push(row);
  }
  return into;
}
