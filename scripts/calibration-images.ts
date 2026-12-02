// The pictures the calibration messages show: flat colours of the palette a
// screenshot is searched for, so that a picture is measured like any other
// box. LINE's phone apps fetch them over https, from this repository.
//
//   node scripts/calibration-images.ts     rewrite calibration/images/*.png

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DARK, TINTS } from './calibration.ts';
import { encodePng, type Image } from './lib/png.ts';

const [T0, T1, T2, T3] = TINTS as [string, string, string, string];

interface Picture {
  width: number;
  height: number;
  color: string;
  /** A square of another colour in the middle: what is left of it tells how the picture was scaled and cut. */
  centre?: { size: number; color: string };
}

/** name → picture. Icons may be 240 px at most, so the flat ones are no larger. */
export const pictures: Readonly<Record<string, Picture>> = {
  t0: { width: 240, height: 240, color: T0 },
  t1: { width: 240, height: 240, color: T1 },
  t2: { width: 240, height: 240, color: T2 },
  t3: { width: 240, height: 240, color: T3 },
  dark: { width: 240, height: 240, color: DARK },
  'wide-t1': { width: 240, height: 120, color: T1 },
  'tall-t2': { width: 120, height: 240, color: T2 },
  'target-wide': { width: 960, height: 480, color: DARK, centre: { size: 240, color: T0 } },
  'target-tall': { width: 480, height: 960, color: DARK, centre: { size: 240, color: T0 } },
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

function draw({ width, height, color, centre }: Picture): Image {
  const data = new Uint8Array(width * height * 4);
  const fill = (x0: number, y0: number, w: number, h: number, hex: string) => {
    const [r, g, b] = rgb(hex);
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) data.set([r, g, b, 255], (y * width + x) * 4);
  };
  fill(0, 0, width, height, color);
  if (centre) fill((width - centre.size) / 2, (height - centre.size) / 2, centre.size, centre.size, centre.color);
  return { width, height, data };
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, '..', 'calibration', 'images');
  await mkdir(dir, { recursive: true });
  for (const [name, picture] of Object.entries(pictures)) await writeFile(join(dir, `${name}.png`), encodePng(draw(picture)));
  console.log(`wrote ${Object.keys(pictures).length} pictures to calibration/images/`);
}
