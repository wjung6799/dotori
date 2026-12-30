// The arithmetic behind the charts: which mark stands where, in which color, and how the axis reads.
import { daysBetween, isDate } from '../query/dates.js';
import { formatDate, formatNumber } from '../query/values.js';
import { columnOf, showValue } from './show.js';

/** Six colors told apart by most color-blind readers too, in the order they are given out. */
export const SERIES = ['#a8741a', '#4f9bc9', '#7d4f9b', '#0a8f86', '#86a53a', '#c04f74'];
export const OTHER = '#a39d94';
/** For choices that mean something, the way the console's own labels do. Two muted ones differ. */
const TONES = {
  ok: ['#1c8463'],
  warn: ['#e08e36'],
  err: ['#9c2a1f'],
  info: ['#4f72b3'],
  mute: ['#cac5bd', '#8f8981'],
};
const NONE = 'None';

/**
 * The color of every name in a column. A choice keeps its color whatever the filter leaves out,
 * because the color follows the list of choices and not the ranking. Names beyond the last color
 * are missing from the answer and belong together under "Other".
 */
export function colorsFor(column, names) {
  const order = column?.options?.map((o) => o.name) ?? [];
  const colors = new Map();
  if (column?.status) {
    const used = {};
    for (const { name, tone = 'mute' } of column.options) {
      const list = TONES[tone] ?? TONES.mute;
      used[tone] = (used[tone] ?? 0) + 1;
      colors.set(name, list[(used[tone] - 1) % list.length]);
    }
    for (const name of names) if (!colors.has(name)) colors.set(name, OTHER);
    return colors;
  }
  const listed = [...order, ...names.filter((n) => !order.includes(n))];
  const present = listed.filter((n) => names.includes(n));
  const fixed = listed.length <= SERIES.length ? listed : present;
  const room = present.length > SERIES.length ? SERIES.length - 1 : SERIES.length;
  for (const name of present.slice(0, room)) colors.set(name, SERIES[fixed.indexOf(name)]);
  return colors;
}

/**
 * Turns the rows of a query into places along one axis and one or more series. Places and series
 * remember which rows they stand for (as numbers), to look up the records behind a mark.
 */
export function chartData({ query, x, y, series: split, nameOf }) {
  const { rows } = query;
  const column = (name) => columnOf(query, name);
  const at = column(x);
  const dates =
    rows.length > 0 && rows.every((r) => r[x] === null || isDate(r[x])) && rows.some((r) => isDate(r[x]));
  const places = [];
  const known = new Map();
  const placeOf = rows.map((row, i) => {
    const value = row[x] ?? null;
    // Two students may share a name and are still two bars. Two amounts on one day are one point.
    const found = split || dates ? known.get(value) : undefined;
    if (found !== undefined) {
      places[found].rows.push(i);
      return found;
    }
    known.set(value, places.length);
    places.push({
      value,
      label: value === null || value === '' ? NONE : axisLabel(value, at, dates),
      full: showValue(value, at) || NONE,
      rows: [i],
    });
    return places.length - 1;
  });
  const blank = (name, color, col) => ({
    name,
    color,
    column: col,
    values: places.map(() => null),
    rows: places.map(() => []),
  });
  const add = (s, i, value) => {
    s.rows[placeOf[i]].push(i);
    if (typeof value === 'number') s.values[placeOf[i]] = (s.values[placeOf[i]] ?? 0) + value;
  };
  if (!split) {
    const series = y.map((field, i) => blank(nameOf(field), SERIES[i], column(field)));
    for (const [i, row] of rows.entries()) for (const [s, one] of series.entries()) add(one, i, row[y[s]]);
    return { places, series, dates };
  }
  const field = y[0];
  const names = rows.map((r) => showValue(r[split], column(split)) || NONE);
  const colors = colorsFor(column(split), [...new Set(names)]);
  const own = new Map([...colors].map(([name, color]) => [name, blank(name, color, column(field))]));
  const rest = blank('Other', OTHER, column(field));
  for (const [i, row] of rows.entries()) add(own.get(names[i]) ?? rest, i, row[field]);
  const series = [...own.values(), rest].filter((s) => s.rows.some((list) => list.length));
  return { places, series, dates };
}

function axisLabel(value, column, dates) {
  if (!dates || !isDate(value)) return showValue(value, column);
  // The year is said once, in January, and not on every month.
  if (column?.bucket === 'month')
    return formatDate(value, value.slice(5, 7) === '01' ? 'month' : 'monthOnly');
  if (column?.bucket === 'quarter' || column?.bucket === 'year') return showValue(value, column);
  return formatDate(value.slice(0, 10), 'short');
}

/** Round steps that cover the data. Whole numbers get whole steps. */
export function scaleFor(values, options) {
  const finite = values.filter(Number.isFinite);
  let low = finite.length ? Math.min(...finite) : 0;
  let high = finite.length ? Math.max(...finite) : 1;
  if (options.zero || low <= 0 || low < high * 0.5) {
    low = Math.min(0, low);
    high = Math.max(0, high);
  }
  if (low === high) {
    if (low === 0) high = 1;
    else [low, high] = [Math.min(0, low), Math.max(0, high)];
  }
  const raw = (high - low) / (options.count ?? 4);
  const power = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999);
  if (options.whole) step = Math.max(1, Math.ceil(step));
  const min = Math.floor(low / step + 1e-9) * step;
  const max = Math.ceil(high / step - 1e-9) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) =>
    Number((min + i * step).toPrecision(12)),
  );
  return { min, max, ticks };
}

const compactFormats = {};
/** Axis numbers: $1.5K, 40%, 12. */
export function compact(value, column) {
  if (column?.format === 'percent') return formatNumber(value, 'percent');
  const money = column?.format === 'currency';
  compactFormats[money] ??= new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
    ...(money ? { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' } : {}),
  });
  return compactFormats[money].format(value);
}

/** Close enough to lay out labels, and the same on the server and in every browser. */
export const textWidth = (text, size) =>
  [...text].reduce((w, c) => w + size * (WIDTHS.find(([letters]) => letters.test(c))?.[1] ?? 0.62), 0);
/** Measured from the app's font, rounded up. Digits all take the same room. */
const WIDTHS = [
  [/[ᄀ-ᇿ⺀-鿿가-힣＀-￯]/, 1],
  [/[\s.,:;'|ijlI]/, 0.3],
  [/[%₩@WMmw]/, 0.92],
  [/[ACDGHNOQUVXYZ]/, 0.75],
];

/** Positions between 0 and 1. Dates keep their real distance, everything else stands evenly. */
export function linePositions(places, dates) {
  if (places.length < 2) return places.map(() => 0.5);
  if (dates && places.every((p) => isDate(p.value))) {
    const first = places[0].value;
    const all = daysBetween(first, places.at(-1).value);
    if (all > 0) return places.map((p) => daysBetween(first, p.value) / all);
  }
  return places.map((_, i) => i / (places.length - 1));
}

/** Moves labels apart until none overlap, or gives up when they would end up away from their line. */
export function spread(wanted, gap, most, low, high) {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = order.map((o) => Math.max(low, Math.min(high, o.y)));
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap);
  const over = (out.at(-1) ?? 0) - high;
  if (over > 0)
    for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], high - (out.length - 1 - i) * gap);
  if (out.some((y, i) => Math.abs(y - order[i].y) > most)) return null;
  const placed = [...wanted];
  for (const [n, o] of order.entries()) placed[o.i] = out[n];
  return placed;
}
