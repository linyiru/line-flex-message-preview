// Holds the `ios` profile to what was measured on real phones.
//
// calibration/shots/<date>-<device>/measurements.json records, for every
// calibration message sent to a phone, where the bubble and each of its
// tinted boxes were in the screenshot (scripts/device-capture.ts and
// scripts/device-compare.ts). Here the same messages are rendered by this
// package, photographed in Chrome at the phone's pixel density and measured
// by the same code; every number must be within 1 px of the phone's.
//
// Line breaks depend on the fonts, which are Apple's on the phone: this is
// only meaningful on macOS.
//
//   node tests/browser/device.ts

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { calibration } from '../../scripts/calibration.ts';
import { compare, digest, previewOf, tally, type DeviceMeasurements } from '../../scripts/lib/device.ts';
import { root } from './lib.ts';

const TOLERANCE = 1;
const shots = join(root, 'calibration', 'shots');
const messages = new Map(calibration.each.map(({ name, message }) => [name, message]));
let failed = false;
let found = 0;

for (const entry of (await readdir(shots, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
  let measurements: DeviceMeasurements;
  try {
    measurements = JSON.parse(await readFile(join(shots, entry, 'measurements.json'), 'utf8')) as DeviceMeasurements;
  } catch {
    continue; // Not a set of measurements (raw screenshots, for one).
  }
  found++;
  const results = tally([], TOLERANCE);
  for (const [name, phone] of Object.entries(measurements.bubbles)) {
    const message = messages.get(name);
    if (!message || digest(message) !== phone.message) {
      console.log(`DIFF ${entry} ${name}: scripts/calibration.ts no longer produces the message that was measured`);
      failed = true;
      continue;
    }
    const preview = await previewOf(name, message, { profile: 'ios', screenWidth: measurements.screenWidth, scale: measurements.scale });
    tally(compare(name, phone, preview.measurement), TOLERANCE, results);
  }
  for (const row of results.failures) console.log(`DIFF ${entry} ${row.name} ${row.field}: phone ${row.device}, preview ${row.preview}`);
  if (results.failures.length) failed = true;
  const { device } = measurements;
  console.log(
    `ios profile, ${device.model} (${device.os}, ${measurements.date}): ${results.compared - results.failures.length}/${results.compared} measurements of ` +
      `${Object.keys(measurements.bubbles).length} bubbles within ${TOLERANCE}px of the phone (largest difference ${Math.round(results.worst * 100) / 100}px)`,
  );
}
if (found === 0) {
  console.log('no measurements found in calibration/shots/');
  failed = true;
}
process.exit(failed ? 1 : 0);
