// Tables of the website: what a cell may hold, how it reads on a page, and which rows a list shows.
//
// A row is { id, slug?, off?, cells: { [column id]: value } }. The first column is the title of a row.
// - text, long: words. link: where it leads, as in a button.
// - number: a number. switch: true or nothing. choice: the name of one of the options.
// - date: { start, end? }, days as YYYY-MM-DD. photo: a file id. photos: a list of them.
import { cleanLink, SiteBlockError } from './blocks.js';
import { dateWords } from './text.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (value) => {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
};
const isId = (value) => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);
const plain = (value) =>
  String(value)
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '');

/** What somebody wrote into a cell, or undefined for an empty one. Says so when it cannot go there. */
export function cleanCell(column, value) {
  if (value === null || value === undefined || value === '') return undefined;
  const wrong = (needs) => new SiteBlockError(`"${column.name}" ${needs}.`);
  switch (column.type) {
    case 'text':
      if (typeof value === 'object') throw wrong('needs words');
      return plain(value).replace(/\s+/g, ' ').trim().slice(0, 500) || undefined;
    case 'long':
      if (typeof value === 'object') throw wrong('needs words');
      return plain(value).slice(0, 20_000).trimEnd() || undefined;
    case 'number': {
      const n = typeof value === 'object' ? NaN : Number(value);
      if (!Number.isFinite(n)) throw wrong('needs a number');
      return n;
    }
    case 'switch':
      if (typeof value !== 'boolean') throw wrong('needs true or false');
      return value || undefined;
    case 'choice':
      if (!column.options?.includes(value))
        throw wrong(`has no option "${value}". It has: ${column.options?.join(', ') || 'none'}`);
      return value;
    case 'date': {
      const { start, end } = typeof value === 'string' ? { start: value } : value;
      if (!isDay(start) || (end && !isDay(end)))
        throw wrong('needs a day like 2027-01-04, or { start, end } for several');
      if (end && end < start) throw wrong('ends before it starts');
      return end && end !== start ? { start, end } : { start };
    }
    case 'link':
      return cleanLink(typeof value === 'string' && value.startsWith('/') ? '' : value) || undefined;
    case 'photo':
      if (!isId(value)) throw wrong('needs a file id');
      return value;
    case 'photos': {
      const list = Array.isArray(value) ? value : [value];
      if (list.length > 60 || !list.every(isId)) throw wrong('needs a list of up to 60 file ids');
      return list.length ? [...new Set(list)] : undefined;
    }
    default:
      throw wrong('is not a column that can be filled in');
  }
}

/** A cell in words, for a visitor. `field` says how a list shows this column. */
export function cellText(column, value, { field = {}, words }) {
  if (column.type === 'switch') {
    // As a badge or a pill, a tick shows its own name and no tick shows nothing.
    if (field.look && field.look !== 'plain') return value === true ? field.label : '';
    return value === true ? words.yes : words.no;
  }
  if (value === undefined || value === null) return '';
  if (column.type === 'date') return dateWords(value.start, value.end, field.dates ?? 'full', words.locale);
  if (column.type === 'number') return value.toLocaleString(words.locale);
  return typeof value === 'string' ? value : '';
}

export const columnOf = (table, id) => table.columns.find((c) => c.id === id);
export const titleColumn = (table) => table.columns[0];
export const rowTitle = (table, row) => String(row.cells[titleColumn(table)?.id] ?? '');

function order(column) {
  const rank = (row) => {
    const value = row.cells[column.id];
    if (value === undefined) return null;
    if (column.type === 'date') return value.start;
    if (column.type === 'choice') return column.options.indexOf(value);
    if (column.type === 'switch') return value ? 0 : 1;
    return value;
  };
  return (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    // Rows that say nothing stay at the end, whichever way the others go.
    if (x === null || y === null) return x === y ? 0 : x === null ? Infinity : -Infinity;
    return typeof x === 'number' && typeof y === 'number'
      ? x - y
      : String(x).localeCompare(String(y), 'en', { numeric: true });
  };
}

/** The rows of a table a list shows now, in order. Without an order of its own, as they stand in the table. */
export function rowsOf(list, table) {
  const rows = table.rows.filter(
    (row) =>
      !row.off &&
      (list.where ?? []).every(({ column, is }) =>
        is.includes(row.cells[column] ?? (is.includes(false) ? false : '')),
      ),
  );
  const sorts = (list.sorts ?? []).flatMap(({ column, direction }) => {
    const found = columnOf(table, column);
    return found ? [{ compare: order(found), down: direction === 'desc' }] : [];
  });
  return rows
    .map((row, at) => ({ row, at }))
    .sort((a, b) => {
      for (const { compare, down } of sorts) {
        const by = compare(a.row, b.row);
        if (by) return Number.isFinite(by) && down ? -by : by === Infinity ? 1 : by === -Infinity ? -1 : by;
      }
      return a.at - b.at;
    })
    .map(({ row }) => row);
}
