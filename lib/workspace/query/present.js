// Results as people read them: names instead of ids, lists as text, and what each column holds.
import { isDate } from './dates.js';
import { linkedName } from './engine.js';
import { formatDate, formatNumber } from './values.js';

const TYPES = { number: 'number', date: 'date', checkbox: 'yes_no', select: 'choice' };

/** What a calculated column holds, going by its first value. */
function typeOf(sample) {
  if (typeof sample === 'number') return 'number';
  if (typeof sample === 'boolean') return 'yes_no';
  return isDate(sample) ? 'date' : 'text';
}

const LISTED = 12;
/** A list as one text. A long one ends with how many more there are. */
function written(list, format) {
  const texts = list
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map((v) => {
      if (typeof v === 'number') return formatNumber(v, format);
      if (typeof v === 'boolean') return v ? 'Yes' : 'No';
      return isDate(v) ? formatDate(v) : v;
    });
  if (!texts.length) return null;
  const more = texts.length - LISTED;
  // Dates have commas of their own.
  const text = texts.slice(0, LISTED).join(list.some(isDate) ? '; ' : ', ');
  return more > 0 ? `${text} and ${more} more` : text;
}

/**
 * Turns an engine result into plain rows. Column types: text, number, date, yes_no, choice.
 * `ids` lists the records behind each row, for looking them up later, and `own` those behind single
 * numbers in it that count fewer. Neither is for showing.
 */
export function present(result, env) {
  const columns = result.columns.map((column) => {
    const { name, property, format, bucket } = column;
    const sample = result.rows.find((r) => r[name] !== null && r[name] !== undefined)?.[name];
    const type =
      column.type === 'formula'
        ? typeOf(sample)
        : Array.isArray(sample)
          ? 'text'
          : (TYPES[column.type] ?? 'text');
    return {
      name,
      type,
      ...(type === 'number' && format ? { format } : {}),
      ...(type === 'date' && bucket ? { bucket } : {}),
      ...(type === 'choice'
        ? {
            options: property.options.map(({ name: n, tone }) => ({ name: n, tone })),
            ...(property.status ? { status: true } : {}),
          }
        : {}),
    };
  });

  // The work is done by now, so writing it down no longer counts against its limit.
  const free = { ...env, budget: { steps: Infinity } };
  const write = (raw, column) => {
    const { property } = column;
    const one = (value) => (property?.type === 'relation' ? linkedName(property, value, free) : value);
    if (!Array.isArray(raw)) return one(raw) ?? null;
    return written(raw.flat(4).map(one), column.format);
  };
  return {
    columns,
    rows: result.rows.map((values) =>
      Object.fromEntries(result.columns.map((column) => [column.name, write(values[column.name], column)])),
    ),
    ids: result.ids,
    own: result.own,
    total: result.total,
    grouped: result.grouped,
  };
}
