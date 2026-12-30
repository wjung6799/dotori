'use client';

import { useCallback, useMemo } from 'react';
import { colorsFor } from '@/lib/workspace/dashboard/chartMath';
import { columnOf, showValue } from '@/lib/workspace/dashboard/show';
import { columnsShown } from '@/lib/workspace/dashboard/words';
import { daysBetween } from '@/lib/workspace/query/dates';
import { formatDate, formatNumber } from '@/lib/workspace/query/values';
import { cx } from '../ui';
import { BarChart, LineChart, ShareBar } from './charts';
import { useDash } from './context';
import DataTable from './DataTable';

// ── Containers and words ────────────────────────────────────────────────────

/** No part is narrower than this before the row wraps. Numbers need less room than charts. */
const NARROWEST = { 1: 0, 2: 300, 3: 220 };
const GAP = 16;

function Grid({ part, path }) {
  const { columns } = part;
  const least = NARROWEST[columns] ?? 170;
  const fair = columns ? `calc((100% - ${(columns - 1) * GAP}px) / ${columns})` : '0px';
  return (
    <div
      className="dash-grid"
      style={{
        gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(${least}px, ${fair})), 1fr))`,
      }}
    >
      <Parts list={part.children} path={`${path}.children`} />
    </div>
  );
}

function Section({ part, path, root }) {
  const { say } = useDash();
  return (
    <section {...root} className="dash-section">
      <h2>{say(part.title)}</h2>
      {part.note ? <p>{say(part.note)}</p> : null}
      <Parts list={part.children} path={`${path}.children`} />
    </section>
  );
}

function Text({ part, root }) {
  const { say } = useDash();
  return (
    <p {...root} className={cx('dash-text', part.quiet && 'quiet')}>
      {say(part.text)}
    </p>
  );
}

// ── Numbers ─────────────────────────────────────────────────────────────────

/** A box with one number. It opens the records behind it, if there are any. */
function Tile({ part, query, field, root, children }) {
  const { say, open } = useDash();
  const ids = query.own[0]?.[field] ?? query.ids[0] ?? [];
  if (!open || !ids.length)
    return (
      <div {...root} className="stat dash-tile">
        {children}
      </div>
    );
  return (
    <button
      type="button"
      {...root}
      className="stat dash-tile opens"
      onClick={() => open({ data: part.data, rows: [0], field, title: say(part.label) })}
    >
      {children}
    </button>
  );
}

function Metric({ part, query, root }) {
  const { say } = useDash();
  const row = query.rows[0] ?? {};
  const column = columnOf(query, part.field);
  const now = row[part.field] ?? null;
  const before = part.compare ? (row[part.compare] ?? null) : null;
  const change = typeof now === 'number' && before !== null ? now - before : null;
  const good = change ? change > 0 !== (part.lowerIsBetter === true) : null;
  return (
    <Tile part={part} query={query} field={part.field} root={root}>
      <span className="label">{say(part.label)}</span>
      <span className="value">{showValue(now, column) || '–'}</span>
      {change !== null ? (
        <span className="hint">
          <span className={cx('change', good === true && 'good', good === false && 'bad')}>
            {change === 0
              ? 'No change'
              : `${change > 0 ? '▲' : '▼'} ${before ? formatNumber(Math.abs(change / before), 'percent') : showValue(Math.abs(change), column)} ${change > 0 ? 'more' : 'less'}`}
          </span>{' '}
          {change === 0 ? 'from' : 'than'} {part.compareLabel ? say(part.compareLabel) : 'before'}
        </span>
      ) : null}
      {part.note ? <span className="hint">{say(part.note)}</span> : null}
    </Tile>
  );
}

function Progress({ part, query, root }) {
  const { say } = useDash();
  const row = query.rows[0] ?? {};
  const [value, max] = [row[part.value] ?? 0, row[part.max] ?? 0];
  const share = max > 0 ? Math.max(0, value / max) : 0;
  const words = `${showValue(value, columnOf(query, part.value))} of ${showValue(max, columnOf(query, part.max))}`;
  return (
    <Tile part={part} query={query} field={part.value} root={root}>
      <span className="label">{say(part.label)}</span>
      <span className="value">
        {formatNumber(share, 'percent')}
        <small>{words}</small>
      </span>
      <span className="dash-progress" aria-hidden="true">
        <span style={{ width: `${Math.min(1, share) * 100}%` }} />
      </span>
      {part.note ? <span className="hint">{say(part.note)}</span> : null}
    </Tile>
  );
}

// ── Lists ───────────────────────────────────────────────────────────────────

function Card({ part, root, empty, children }) {
  const { say } = useDash();
  return (
    <section {...root} className="card dash-card">
      {part.title || part.note ? (
        <div className="dash-head">
          <div>
            {part.title ? <h3>{say(part.title)}</h3> : null}
            {part.note ? <p>{say(part.note)}</p> : null}
          </div>
        </div>
      ) : null}
      {empty ? <p className="dash-empty">{say(part.empty ?? 'Nothing to show.')}</p> : children}
    </section>
  );
}

function TablePart({ part, query, root }) {
  const { say, open } = useDash();
  const about = useCallback((field) => columnOf(query, field), [query]);
  const columns = columnsShown(part, query).map((c) => ({ ...c, label: say(c.label) }));
  const [first] = columns;
  const openRow = (i) =>
    open({
      data: part.data,
      rows: [i],
      title: showValue(query.rows[i][first.field], about(first.field)) || say(part.title) || 'Records',
    });
  return (
    <Card part={part} root={root} empty={!query.rows.length}>
      <DataTable
        rows={query.rows}
        columns={columns}
        about={about}
        limit={part.limit}
        total={query.total}
        onOpen={open ? openRow : undefined}
      />
    </Card>
  );
}

const NEAR = { '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' };
const timeOf = (value) => (value.length > 10 ? showValue(value, { type: 'date' }).split(', ').at(-1) : '');

function Agenda({ part, query, root }) {
  const { data, say, open } = useDash();
  const text = (row, field) => (field ? showValue(row[field], columnOf(query, field)) : '');
  const days = useMemo(() => {
    const rows = query.rows.map((row, i) => ({ row, i, at: row[part.date] ?? '' }));
    rows.sort((a, b) => (a.at === b.at ? a.i - b.i : !a.at || (b.at && a.at > b.at) ? 1 : -1));
    const byDay = new Map();
    for (const one of rows) {
      const day = one.at.slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(one);
    }
    return [...byDay];
  }, [query, part.date]);
  const names = part.color
    ? [...new Set(query.rows.map((row) => text(row, part.color)).filter(Boolean))]
    : [];
  const colors = colorsFor(columnOf(query, part.color), names);
  return (
    <Card part={part} root={root} empty={!query.rows.length}>
      <ol className="dash-agenda">
        {days.map(([day, rows]) => (
          <li key={day}>
            <div className="day">
              {day ? (
                <time dateTime={day} className={cx(day === data.today && 'today')}>
                  {formatDate(day, 'weekday')}
                  {NEAR[daysBetween(data.today, day)] ? (
                    <small>{NEAR[daysBetween(data.today, day)]}</small>
                  ) : null}
                </time>
              ) : (
                'No date'
              )}
            </div>
            <ul>
              {rows.map(({ row, i, at }) => {
                const name = text(row, part.label) || 'Untitled';
                const Row = open ? 'button' : 'div';
                return (
                  <li key={i}>
                    <Row
                      {...(open
                        ? {
                            type: 'button',
                            onClick: () => open({ data: part.data, rows: [i], title: name }),
                          }
                        : {})}
                    >
                      {timeOf(at) ? <span className="time">{timeOf(at)}</span> : null}
                      {part.color ? (
                        <i style={{ background: colors.get(text(row, part.color)) ?? 'transparent' }} />
                      ) : null}
                      <span className="name">{name}</span>
                      <span className="detail">{text(row, part.detail)}</span>
                    </Row>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {names.length ? (
        <ul className="dash-legend" aria-label="Legend">
          {[...colors]
            .filter(([name]) => names.includes(name))
            .map(([name, color]) => (
              <li key={name}>
                <i style={{ background: color }} />
                {name}
              </li>
            ))}
        </ul>
      ) : null}
      {query.total > query.rows.length ? (
        <p className="dash-more muted">
          The first {query.rows.length} of {query.total}
        </p>
      ) : null}
    </Card>
  );
}

// ── Putting them together ───────────────────────────────────────────────────

const KINDS = {
  Grid,
  Section,
  Text,
  Metric,
  Progress,
  BarChart,
  LineChart,
  ShareBar,
  Table: TablePart,
  Agenda,
};
const FIELDS = ['field', 'compare', 'value', 'max', 'x', 'y', 'series', 'label', 'date', 'detail', 'color'];

/** Why a part cannot be drawn: its query failed, or a field it names is gone from the records. */
function problemOf(part, query) {
  if (part.data === undefined) return null;
  if (!query) return 'Its data is missing.';
  if (query.issue) return query.issue.message;
  // The label of a number is a text, the label of a list is a field.
  const isField = (key) => key !== 'label' || !['Metric', 'Progress'].includes(part.component);
  const named = [
    ...FIELDS.filter(isField).flatMap((key) => part[key] ?? []),
    ...(part.columns ?? []).map((c) => c.field ?? c),
  ];
  const gone = named.find((field) => !columnOf(query, field));
  return gone ? `Its data has no “${gone}” any more.` : null;
}

function Part({ part, path }) {
  const { data, marks, say } = useDash();
  const Kind = KINDS[part.component];
  const query = data.queries[part.data];
  const problem = Kind ? problemOf(part, query) : 'This kind of part is not known.';
  const root = marks?.[path] ? { 'data-mark': marks[path] } : {};
  if (problem)
    return (
      <section {...root} className="card dash-card">
        <h3>{say(part.title ?? part.label ?? part.component)}</h3>
        <p className="dash-empty">This part cannot be shown. {problem}</p>
      </section>
    );
  return <Kind part={part} query={query} path={path} root={root} />;
}

export function Parts({ list, path = 'layout' }) {
  return list.map((part, i) => <Part key={i} part={part} path={`${path}[${i}]`} />);
}
