'use client';

import { useMemo, useState } from 'react';
import { showValue } from '@/lib/workspace/dashboard/show';
import { cx } from '../ui';

const collator = new Intl.Collator(['en', 'ko'], { numeric: true, sensitivity: 'base' });

/** Choices sort in the order they are listed, everything else by its value. Empty goes last. */
function compare(a, b, column) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (column?.options) {
    const at = (v) => column.options.findIndex((o) => o.name === v);
    return at(a) - at(b);
  }
  return typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
}

/** One value. States such as Paid or Overdue wear the same labels as elsewhere in the console. */
export function Value({ value, column }) {
  const text = showValue(value, column);
  if (!text) return <span className="dash-none">–</span>;
  const tone = column?.status && column.options.find((o) => o.name === value)?.tone;
  return tone ? <span className={`pill ${tone}`}>{text}</span> : text;
}

/** Short values stay on one line, so names and phone numbers are not broken up on a phone. */
const isShort = (text) => text.length <= 26;

/**
 * Rows and columns, sorted by a click on a heading. `columns` are { field, label }, `about(field)`
 * says what a column holds. With `onOpen(i)` every row opens something; i counts the given rows.
 */
export default function DataTable({ rows, columns, about, limit = 10, total = rows.length, onOpen }) {
  const [sort, setSort] = useState(null); // { field, down }
  const [all, setAll] = useState(false);
  const order = useMemo(() => {
    const places = rows.map((_, i) => i);
    if (!sort) return places;
    const { field, down } = sort;
    const column = about(field);
    const empty = (i) => rows[i][field] === null;
    return places.sort((a, b) => {
      const by = compare(rows[a][field], rows[b][field], column);
      return down && !empty(a) && !empty(b) ? -by : by;
    });
  }, [rows, sort, about]);
  const shown = all ? order : order.slice(0, limit);
  const press = (field) =>
    setSort((s) => (s?.field !== field ? { field, down: false } : s.down ? null : { field, down: true }));
  const numeric = (field) => about(field)?.type === 'number';
  return (
    <>
      <div className="table-wrap dash-scroll" tabIndex={-1}>
        <table className="data dash-table">
          <thead>
            <tr>
              {columns.map(({ field, label }) => {
                const by = sort?.field === field ? (sort.down ? 'descending' : 'ascending') : undefined;
                return (
                  <th key={field} scope="col" aria-sort={by} className={cx(numeric(field) && 'num')}>
                    <button type="button" onClick={() => press(field)}>
                      {label}
                      <span aria-hidden="true">{by ? (sort.down ? ' ↓' : ' ↑') : ''}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i} className={cx(onOpen && 'opens')} onClick={onOpen && (() => onOpen(i))}>
                {columns.map(({ field }, n) => {
                  const column = about(field);
                  const value = rows[i][field] ?? null;
                  const cell = <Value value={value} column={column} />;
                  return (
                    <td
                      key={field}
                      className={cx(
                        numeric(field) && 'num',
                        isShort(showValue(value, column)) ? 'nowrap' : 'long',
                      )}
                    >
                      {/* The row opens with a click anywhere on it, and from the keyboard here. */}
                      {onOpen && n === 0 ? (
                        <button
                          type="button"
                          className="dash-row-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(i);
                          }}
                        >
                          {cell}
                        </button>
                      ) : (
                        cell
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown.length || total > rows.length ? (
        <p className="dash-more">
          {rows.length > shown.length ? (
            <button type="button" className="linkish" onClick={() => setAll(true)}>
              Show all {rows.length}
            </button>
          ) : null}
          {total > rows.length ? (
            <span className="muted">
              The first {rows.length} of {total}
            </span>
          ) : null}
        </p>
      ) : null}
    </>
  );
}
