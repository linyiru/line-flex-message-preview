// Parsers for the value shapes LINE accepts.
//
// Every value that reaches CSS or an attribute goes through one of these and is
// re-serialised from the parsed result. Raw input strings are never written
// into styles or markup, so a hostile message cannot break out of them.

export interface Length {
  n: number;
  unit: 'px' | '%';
}

const LENGTH = /^(-?\d+(?:\.\d+)?)(px|%)$/;
const COLOR = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i;
const ANGLE = /^(-?\d+(?:\.\d+)?)deg$/;
const RATIO = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;

export function parseLength(value: unknown, opts: { percent?: boolean } = {}): Length | undefined {
  if (typeof value !== 'string') return undefined;
  const m = LENGTH.exec(value);
  if (!m) return undefined;
  const unit = m[2] as 'px' | '%';
  if (unit === '%' && !opts.percent) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? { n, unit } : undefined;
}

export function cssLength(length: Length): string {
  return `${length.n}${length.unit}`;
}

/** `#RRGGBB` or `#RRGGBBAA`, returned lower-cased. */
export function parseColor(value: unknown): string | undefined {
  return typeof value === 'string' && COLOR.test(value) ? value.toLowerCase() : undefined;
}

/** `"90deg"` → `90`. */
export function parseAngle(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const m = ANGLE.exec(value);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

/** `"20:13"` → `[20, 13]`. Both sides must be positive. */
export function parseAspectRatio(value: unknown): [number, number] | undefined {
  if (typeof value !== 'string') return undefined;
  const m = RATIO.exec(value);
  if (!m) return undefined;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) ? [w, h] : undefined;
}

/**
 * Accepts only absolute `https:` URLs (the only scheme LINE accepts for
 * images) and returns the normalised form, in which quotes, angle brackets and
 * whitespace are percent-encoded.
 */
export function parseHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2000) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return undefined;
  return url.href;
}

export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** Own-property lookup, so that keys like `constructor` never match. */
export function lookup<T>(table: Readonly<Record<string, T>>, key: unknown): T | undefined {
  return typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
