// Reads a calibration bubble out of a screenshot: where the bubble is, and
// where each box of a known flat colour sits inside it, in CSS px.
//
// It works the same on a phone's screenshot and on one of this package's own
// rendering, which is the point: both go through the same eyes.
//
// Written against LINE for iOS in dark mode (2026-12-02). It relies on the
// chat background differing from everything in the bubble; a light-mode chat
// behind a white bubble would need the bubble's edge found some other way.

import type { Image } from './png.ts';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ColoredBox extends Rect {
  color: string;
}

export interface Measurement {
  /** The bubble in the screenshot, in the screenshot's own pixels. */
  bubblePixels: Rect;
  /** Width and height of the bubble in CSS px. */
  bubble: { width: number; height: number };
  /** Screenshot pixels per CSS px according to the ruler. */
  rulerScale: number;
  /** Every box of a palette colour, top to bottom, in CSS px from the bubble's top left corner. */
  boxes: ColoredBox[];
  /**
   * The sender's picture, if there is one left of the bubble, in CSS px from
   * the bubble's top left corner (so its x is negative).
   */
  sender?: Rect;
}

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

function pixel(image: Image, x: number, y: number): Rgb {
  const i = (y * image.width + x) * 4;
  return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
}

const near = (a: Rgb, b: Rgb, tolerance: number) => Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance && Math.abs(a[2] - b[2]) <= tolerance;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

interface Run {
  from: number;
  to: number; // exclusive
}

/** Maximal runs of consecutive indexes in [from, to) for which `test` holds. */
function runs(from: number, to: number, test: (i: number) => boolean): Run[] {
  const found: Run[] = [];
  let start = -1;
  for (let i = from; i <= to; i++) {
    const hit = i < to && test(i);
    if (hit && start < 0) start = i;
    if (!hit && start >= 0) {
      found.push({ from: start, to: i });
      start = -1;
    }
  }
  return found;
}

/** Boxes of one flat colour inside `area`, in screenshot pixels. */
function boxesOf(image: Image, area: Rect, color: Rgb, tolerance: number, minRun: number, minRows: number): Rect[] {
  const spans: ({ left: number; right: number } | undefined)[] = [];
  for (let y = area.y; y < area.y + area.height; y++) {
    // The widest stretch of the colour in this row, allowing for text drawn over it.
    let left = -1;
    let right = -1;
    let count = 0;
    for (let x = area.x; x < area.x + area.width; x++) {
      if (!near(pixel(image, x, y), color, tolerance)) continue;
      if (left < 0) left = x;
      right = x;
      count++;
    }
    spans[y] = count >= minRun ? { left, right } : undefined;
  }
  return runs(area.y, area.y + area.height, (y) => spans[y] !== undefined)
    .filter((run) => run.to - run.from >= minRows)
    .map((run) => {
      const rows = Array.from({ length: run.to - run.from }, (_, i) => spans[run.from + i]!);
      const left = median(rows.map((row) => row.left));
      const right = median(rows.map((row) => row.right));
      return { x: left, y: run.from, width: right - left + 1, height: run.to - run.from };
    });
}

export interface MeasureOptions {
  /** Screenshot pixels per CSS px (3 on an iPhone 12). */
  scale: number;
  /** Colour of the ruler, and its width in CSS px. */
  ruler: { color: string; width: number };
  /** The flat colours to look for, ruler included. */
  palette: string[];
  tolerance?: number;
}

export function measure(image: Image, options: MeasureOptions): Measurement {
  const tolerance = options.tolerance ?? 6;
  const { scale } = options;
  const whole: Rect = { x: 0, y: 0, width: image.width, height: image.height };

  // The newest message is the lowest one: take the lowest ruler.
  const rulerColor = rgb(options.ruler.color);
  const expected = options.ruler.width * scale;
  const rulers = boxesOf(image, whole, rulerColor, tolerance, expected / 2, 2).filter((box) => box.height >= 10 * scale);
  const lowest = rulers.at(-1);
  if (!lowest) throw new Error('no ruler found in the screenshot');
  // In a carousel the next card's ruler is in the same rows: keep the first stretch only.
  const middle = lowest.y + (lowest.height >> 1);
  const stretch = runs(0, image.width, (x) => near(pixel(image, x, middle), rulerColor, tolerance)).find((run) => run.to - run.from >= expected / 2)!;
  const ruler: Rect = { x: stretch.from, y: lowest.y, width: stretch.to - stretch.from, height: lowest.height };

  // Sideways from the ruler, the body's background runs to the bubble's edge.
  const body = pixel(image, ruler.x - 2, middle);
  let left = ruler.x;
  while (left > 0 && near(pixel(image, left - 1, middle), body, tolerance)) left--;
  let right = ruler.x + ruler.width;
  while (right < image.width && near(pixel(image, right, middle), body, tolerance)) right++;
  if (left < 3 * scale) throw new Error('the bubble touches the left edge of the screenshot');

  // Just outside it is the chat background; up and down the middle of the
  // bubble, everything that is not that background belongs to the bubble.
  const chat = pixel(image, left - 2 * scale, middle);
  // (Several columns, because the edge of a dark letter can pass for the background.)
  const columns = [0.2, 0.35, 0.5, 0.65, 0.8].map((share) => Math.round(left + (right - left) * share));
  const outside = (y: number) => columns.every((x) => near(pixel(image, x, y), chat, tolerance));
  let top = ruler.y;
  while (top > 0 && !outside(top - 1)) top--;
  let bottom = ruler.y + ruler.height;
  while (bottom < image.height && !outside(bottom)) bottom++;
  const bubblePixels: Rect = { x: left, y: top, width: right - left, height: bottom - top };

  const css = (value: number) => Math.round((value / scale) * 100) / 100;

  // The sender's picture: whatever is not chat background left of the bubble,
  // from a little above its top (an earlier message ends further up than that).
  const picture = { left: Infinity, right: -1, top: Infinity, bottom: -1, pixels: 0 };
  for (let y = Math.max(0, top - 10 * scale); y < Math.min(image.height, top + 40 * scale); y++) {
    for (let x = 0; x < left - scale; x++) {
      if (near(pixel(image, x, y), chat, 2 * tolerance)) continue;
      picture.left = Math.min(picture.left, x);
      picture.right = Math.max(picture.right, x);
      picture.top = Math.min(picture.top, y);
      picture.bottom = Math.max(picture.bottom, y);
      picture.pixels++;
    }
  }
  const sender: Rect | undefined =
    picture.pixels >= 25 * scale * scale
      ? { x: css(picture.left - left), y: css(picture.top - top), width: css(picture.right - picture.left + 1), height: css(picture.bottom - picture.top + 1) }
      : undefined;

  const boxes: ColoredBox[] = [];
  for (const color of options.palette) {
    // Thinner than 1.5 px is the edge of a letter, not a box.
    for (const box of boxesOf(image, bubblePixels, rgb(color), tolerance, 2 * scale, Math.ceil(1.5 * scale))) {
      boxes.push({ color, x: css(box.x - left), y: css(box.y - top), width: css(box.width), height: css(box.height) });
    }
  }
  boxes.sort((a, b) => a.y - b.y || a.x - b.x);

  return {
    bubblePixels,
    bubble: { width: css(bubblePixels.width), height: css(bubblePixels.height) },
    rulerScale: Math.round((ruler.width / options.ruler.width) * 1000) / 1000,
    boxes,
    ...(sender ? { sender } : {}),
  };
}
