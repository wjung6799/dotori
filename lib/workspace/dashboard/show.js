// How values and texts of a dashboard are written, on the screen and for AI apps alike.
import { addDays, addMonths, isDate } from '../query/dates.js';
import { formatDate, formatDates, formatNumber } from '../query/values.js';

/** paid_on → Paid on */
export const titled = (name) => {
  const words = String(name).replaceAll('_', ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const columnOf = (query, name) => query?.columns.find((c) => c.name === name);

function showPeriod(value, bucket) {
  const day = value.slice(0, 10);
  if (bucket === 'week') return formatDates(day, addDays(day, 6));
  if (bucket === 'month') return formatDate(day, 'month');
  if (bucket === 'quarter')
    return `${formatDate(day, 'monthOnly')} – ${formatDate(addMonths(day, 2), 'month')}`;
  if (bucket === 'year') return day.slice(0, 4);
  return formatDate(value);
}

/** One value as people write it. Nothing gives an empty text. */
export function showValue(value, column) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return formatNumber(value, column?.format);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return column?.type === 'date' && isDate(value) ? showPeriod(value, column.bucket) : String(value);
}

/** What a control is set to, in words. */
export function showParam(param) {
  const { value, options } = param;
  if (value === null) return 'all';
  const chosen = options?.find((o) => o.value === value);
  if (chosen) return chosen.label;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (param.type === 'range' && String(value).includes('..')) return formatDates(...value.split('..'));
  return isDate(value) ? formatDate(value) : String(value);
}

export const HOLE = /\{\s*([a-zA-Z_]\w*)\.([a-zA-Z_]\w*)\s*\}/g;

/** Fills {query.field} and {param.name} in. A query stands for its first line. */
export const fill = (text, { queries, params }) =>
  String(text ?? '').replace(HOLE, (_, from, name) => {
    if (from === 'param') {
      const param = params.find((p) => p.name === name);
      return param ? showParam(param) : '';
    }
    const query = queries[from];
    return showValue(query?.rows[0]?.[name], columnOf(query, name)) || '–';
  });
