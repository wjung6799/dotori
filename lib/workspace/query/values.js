// How stored values are written out for people, the same on the server and in every browser.

const LOCALE = 'en-US';

const formatters = new Map();
/** `format` is 'currency' (US dollars), 'percent' (0.4 is 40%), or nothing for a plain number. */
export function formatNumber(value, format) {
  let formatter = formatters.get(format);
  if (!formatter) {
    formatter = new Intl.NumberFormat(
      LOCALE,
      format === 'currency'
        ? { style: 'currency', currency: 'USD', trailingZeroDisplay: 'stripIfInteger' }
        : format === 'percent'
          ? { style: 'percent', maximumFractionDigits: 1 }
          : { maximumFractionDigits: 2 },
    );
    formatters.set(format, formatter);
  }
  return formatter.format(value);
}

// Dates are stored as text in the school's own time, so they are formatted exactly as they stand.
const moment = (value) => new Date(value.length > 10 ? `${value}:00Z` : `${value}T00:00:00Z`);
const STYLES = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  short: { month: 'short', day: 'numeric' },
  month: { year: 'numeric', month: 'short' },
  monthOnly: { month: 'short' },
  weekday: { weekday: 'short', month: 'short', day: 'numeric' },
  full: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
};
export const DATE_STYLES = Object.keys(STYLES);

const dateFormatters = new Map();
function dateFormatter(style, time) {
  const key = `${style}|${time}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, {
      timeZone: 'UTC',
      ...STYLES[style],
      ...(time && !style.startsWith('month') ? { hour: 'numeric', minute: '2-digit' } : {}),
    });
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

/** Dec 7, 2026, or Dec 7, 2026, 4:30 PM when a time is stored. */
export const formatDate = (value, style = 'date') =>
  dateFormatter(style, value.length > 10).format(moment(value));

/** Leaves out what both ends share: Dec 2 – 6, 2026. */
export const formatDates = (start, end, style = 'date') =>
  dateFormatter(style, start.length > 10).formatRange(moment(start), moment(end));
