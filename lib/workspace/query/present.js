// Results as people read them: names instead of ids, lists as text, and what each column holds.
import { isDate } from './dates.js';
import { formatNumber } from './values.js';

const TYPES = { number: 'number', date: 'date', checkbox: 'yes_no', select: 'choice' };

/** What a calculated column holds, going by its first value. */
function typeOf(sample) {
  if (typeof sample === 'number') return 'number';
  if (typeof sample === 'boolean') return 'yes_no';
  return isDate(sample) ? 'date' : 'text';
}

/**
 * Turns an engine result into plain rows. Column types: text, number, date, yes_no, choice.
 * `ids` lists the records behind each row, for looking them up later. It is not for showing.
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
        ? { options: property.options.map(({ name: n, tone }) => ({ name: n, tone })) }
        : {}),
    };
  });

  const write = (raw, column) => {
    const linked = column.property?.type === 'relation' ? env.sources.get(column.property.of).byId : null;
    const one = (value) => (linked ? (linked.get(value)?.title ?? null) : value);
    if (!Array.isArray(raw)) return one(raw) ?? null;
    const list = raw.flat(4).map(one);
    return (
      list
        .filter((v) => v !== null && v !== undefined && v !== '')
        .map((v) =>
          typeof v === 'number'
            ? formatNumber(v, column.format)
            : typeof v === 'boolean'
              ? v
                ? 'Yes'
                : 'No'
              : v,
        )
        .join(', ') || null
    );
  };
  return {
    columns,
    rows: result.rows.map((values) =>
      Object.fromEntries(result.columns.map((column) => [column.name, write(values[column.name], column)])),
    ),
    ids: result.ids,
    total: result.total,
    grouped: result.grouped,
  };
}
