/**
 * Dates are plain text in the workspace's own time: 2026-03-09 or 2026-03-09T14:30. Text like that
 * sorts and compares correctly, and a day never shifts when someone opens it in another country.
 */

export const BUCKETS = ['day', 'week', 'month', 'quarter', 'year'];

export const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T([01]\d|2[0-3]):([0-5]\d))?$/;

export function isDate(value) {
  if (typeof value !== 'string') return false;
  const m = DATE.exec(value);
  if (!m) return false;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return date.getUTCMonth() === +m[2] - 1 && date.getUTCDate() === +m[3];
}

const utc = (day) => new Date(`${day.slice(0, 10)}T00:00:00Z`);
const text = (date) => date.toISOString().slice(0, 10);

export function today(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(day, count) {
  const date = utc(day);
  date.setUTCDate(date.getUTCDate() + count);
  return text(date) + day.slice(10);
}

export function addMonths(day, count) {
  const date = utc(day);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(wanted, last));
  return text(date);
}

export const daysBetween = (from, to) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
/** 1 is Monday, 7 is Sunday. */
export const weekday = (day) => utc(day).getUTCDay() || 7;

export function startOf(bucket, day, weekStart) {
  const date = day.slice(0, 10);
  if (bucket === 'day') return date;
  if (bucket === 'week')
    return addDays(date, -(weekStart === 'monday' ? weekday(date) - 1 : weekday(date) % 7));
  if (bucket === 'month') return `${date.slice(0, 7)}-01`;
  if (bucket === 'year') return `${date.slice(0, 4)}-01-01`;
  const quarter = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
  return `${date.slice(0, 4)}-${String(quarter).padStart(2, '0')}-01`;
}

export function next(bucket, start, count = 1) {
  if (bucket === 'day') return addDays(start, count);
  if (bucket === 'week') return addDays(start, 7 * count);
  return addMonths(start, count * (bucket === 'month' ? 1 : bucket === 'quarter' ? 3 : 12));
}

export const RANGES = [
  'today',
  'yesterday',
  'tomorrow',
  'this_week',
  'last_week',
  'next_week',
  'this_month',
  'last_month',
  'next_month',
  'this_quarter',
  'last_quarter',
  'this_year',
  'last_year',
  'last_7_days',
  'last_30_days',
  'last_90_days',
  'last_12_months',
  'next_7_days',
  'next_30_days',
];

/** Turns "this_month", "next_7_days" or "2026-01-01..2026-01-31" into real days. Null when it is none of these. */
export function resolveRange(value, now, weekStart) {
  const explicit = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(value);
  if (explicit)
    return isDate(explicit[1]) && isDate(explicit[2]) ? { from: explicit[1], to: explicit[2] } : null;
  if (/^\d{4}-\d{2}$/.test(value) && isDate(`${value}-01`))
    return { from: `${value}-01`, to: addDays(addMonths(`${value}-01`, 1), -1) };
  if (isDate(value)) return { from: value.slice(0, 10), to: value.slice(0, 10) };
  const day = now.slice(0, 10);
  if (value === 'today') return { from: day, to: day };
  if (value === 'yesterday') return { from: addDays(day, -1), to: addDays(day, -1) };
  if (value === 'tomorrow') return { from: addDays(day, 1), to: addDays(day, 1) };
  const rolling = /^(last|next)_(7|30|90)_days$/.exec(value);
  // Both include today: the next 7 days are today and the six after it.
  if (rolling) {
    const span = Number(rolling[2]) - 1;
    return rolling[1] === 'next'
      ? { from: day, to: addDays(day, span) }
      : { from: addDays(day, -span), to: day };
  }
  if (value === 'last_12_months')
    return {
      from: addMonths(startOf('month', day, weekStart), -11),
      to: addDays(addMonths(startOf('month', day, weekStart), 1), -1),
    };
  const calendar = /^(this|last|next)_(week|month|quarter|year)$/.exec(value);
  if (!calendar) return null;
  const bucket = calendar[2];
  const from = next(
    bucket,
    startOf(bucket, day, weekStart),
    calendar[1] === 'this' ? 0 : calendar[1] === 'last' ? -1 : 1,
  );
  return { from, to: addDays(next(bucket, from), -1) };
}
