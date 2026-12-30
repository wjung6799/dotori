'use client';

import { useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  chartData,
  colorsFor,
  compact,
  linePositions,
  OTHER,
  scaleFor,
  spread,
  textWidth,
} from '@/lib/workspace/dashboard/chartMath';
import { columnOf, showValue, titled } from '@/lib/workspace/dashboard/show';
import { columnsShown } from '@/lib/workspace/dashboard/words';
import { Chart, Table } from '../icons';
import { cx } from '../ui';
import { useDash } from './context';
import DataTable from './DataTable';

const SMALL = 11; // the size of axis texts

function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node) => {
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Title, legend, and the switch to a plain table that every chart has. */
function ChartFrame({ part, query, root, legend = [], children }) {
  const { say } = useDash();
  const [table, setTable] = useState(false);
  const about = useCallback((field) => columnOf(query, field), [query]);
  const empty = !query.rows.length;
  return (
    <figure {...root} className="card dash-card">
      <div className="dash-head">
        <div>
          <h3>{say(part.title)}</h3>
          {part.note ? <p>{say(part.note)}</p> : null}
        </div>
        {!empty ? (
          <button
            type="button"
            className="icon-btn small"
            aria-label={table ? 'Show as a chart' : 'Show as a table'}
            title={table ? 'Show as a chart' : 'Show as a table'}
            onClick={() => setTable(!table)}
          >
            {table ? <Chart /> : <Table />}
          </button>
        ) : null}
      </div>
      {empty ? (
        <p className="dash-empty">{say(part.empty ?? 'Nothing to show.')}</p>
      ) : table ? (
        <DataTable rows={query.rows} columns={columnsShown(part, query)} about={about} total={query.total} />
      ) : (
        <>
          {children}
          {legend.length > 1 ? (
            <ul className="dash-legend" aria-label="Legend">
              {legend.map((s) => (
                <li key={s.name}>
                  <i style={{ background: s.color }} />
                  {s.name}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </figure>
  );
}

function useChart(part, query) {
  const { say, open } = useDash();
  const data = useMemo(
    () => chartData({ query, x: part.x, y: [part.y].flat(), series: part.series, nameOf: titled }),
    [query, part],
  );
  const { places, series } = data;
  const show = (value, column) => (value === null ? 'No value' : showValue(value, column));
  const openAt = (place, one, at) => {
    const rows = one ? one.rows[at] : place.rows;
    if (!rows.length) return;
    const several = series.length > 1;
    open({
      data: part.data,
      rows,
      // One number has records of its own. Several side by side share those of their place.
      field: one || !several || part.series ? (one?.column ?? series[0].column)?.name : undefined,
      title: [say(part.title), place.full, several && one?.name].filter(Boolean).join(', '),
    });
  };
  const target = part.target && { value: part.target.value, label: say(part.target.label) };
  const describe = (i) =>
    `${places[i].full}: ${series.map((s) => `${series.length > 1 ? `${s.name} ` : ''}${show(s.values[i], s.column)}`).join(', ')}`;
  return {
    data,
    show,
    open: open && query.ids.some((list) => list.length) ? openAt : undefined,
    target,
    describe,
    height: Math.min(480, Math.max(120, part.height ?? 220)),
  };
}

/** One tab stop for the whole chart; the arrow keys move from mark to mark. */
function useRoving(count, open) {
  const [active, setActive] = useState(null);
  const [stop, setStop] = useState(0);
  const root = useRef(null);
  const go = (i) => {
    setStop(i);
    root.current?.querySelector(`[data-place="${i}"]`)?.focus();
  };
  const mark = (i, label) => ({
    'data-place': i,
    tabIndex: i === Math.min(stop, count - 1) ? 0 : -1,
    role: open ? 'button' : 'img',
    'aria-label': label,
    onFocus: () => {
      setActive(i);
      setStop(i);
    },
    onBlur: () => setActive(null),
    onKeyDown: (e) => {
      const next = {
        ArrowRight: i + 1,
        ArrowDown: i + 1,
        ArrowLeft: i - 1,
        ArrowUp: i - 1,
        Home: 0,
        End: count - 1,
      }[e.key];
      if (next !== undefined) {
        e.preventDefault();
        go(Math.max(0, Math.min(count - 1, next)));
      } else if (open && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        open(i);
      }
    },
  });
  return { active, setActive, root, mark };
}

function Tooltip({ x, y, width, data, at, show, total, strong }) {
  const { series, places } = data;
  const several = series.length > 1;
  const right = x > width / 2;
  const sum = series.reduce((n, s) => n + (s.values[at] ?? 0), 0);
  return (
    <div
      role="presentation"
      className="dash-tip"
      style={{ top: Math.max(0, y), ...(right ? { right: width - x + 12 } : { left: x + 12 }) }}
    >
      {series.map((s, i) =>
        several && s.values[at] === null ? null : (
          <p key={s.name} className={cx(strong !== null && strong !== undefined && strong !== i && 'quiet')}>
            {several ? <i style={{ background: s.color }} /> : null}
            <b>{show(s.values[at], s.column)}</b>
            {several ? <span>{s.name}</span> : null}
          </p>
        ),
      )}
      {total && several ? (
        <p className="sum">
          <b>{show(sum, series[0].column)}</b> <span>Total</span>
        </p>
      ) : null}
      <p className="where">{places[at].full}</p>
    </div>
  );
}

const isWhole = (data) =>
  data.series.every((s) => !s.column?.format && s.values.every((v) => v === null || Number.isInteger(v)));

/** A bar with a rounded end where the value is and a square one where it starts. */
function barPath(x, width, from, to, round) {
  const r = round ? Math.min(4, width / 2, Math.abs(to - from)) : 0;
  const d = to < from ? 1 : -1;
  return `M${x} ${from}V${to + d * r}Q${x} ${to} ${x + r} ${to}H${x + width - r}Q${x + width} ${to} ${x + width} ${to + d * r}V${from}Z`;
}

function Scale({ ticks, y, left, right, label }) {
  return (
    <g aria-hidden="true">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} className={t === 0 ? 'base' : 'rule'} />
          <text x={left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num">
            {label(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

function PlaceLabels({ places, x, width, y, room }) {
  const widest = Math.max(0, ...places.map((p) => textWidth(p.label, SMALL)));
  const every = Math.max(1, Math.ceil((widest + 10) / Math.max(1, room)));
  return (
    <g aria-hidden="true">
      {places.map((p, i) => {
        if (i % every) return null;
        const half = Math.min(textWidth(p.label, SMALL), room * every) / 2;
        const long = every === 1 && widest + 6 > room;
        return (
          <text key={i} x={Math.max(half, Math.min(width - half, x(i)))} y={y} textAnchor="middle">
            {long ? `${p.label.slice(0, Math.max(2, Math.floor(room / 7)))}…` : p.label}
          </text>
        );
      })}
    </g>
  );
}

/** The name of a target line goes to the end where fewer marks are in its way. */
function quietEnd(blocked, width, label) {
  const near = Math.max(1, Math.ceil((label / Math.max(1, width)) * blocked.length));
  const count = (list) => list.filter(Boolean).length;
  return count(blocked.slice(0, near)) < count(blocked.slice(-near)) ? 'start' : 'end';
}

const targetWidth = (value, label) => textWidth(`${label ? `${label} ` : ''}${value}`, SMALL) + 8;

function Target({ value, label, y, left, right, side }) {
  return (
    <g aria-hidden="true" className="target">
      <line x1={left} x2={right} y1={y} y2={y} />
      <text x={side === 'end' ? right : left} y={y - 5} textAnchor={side}>
        {label ? `${label} ` : ''}
        <tspan>{value}</tspan>
      </text>
    </g>
  );
}

// ── Bars ────────────────────────────────────────────────────────────────────

export function BarChart({ part, query, root }) {
  const chart = useChart(part, query);
  const [ref, width] = useWidth();
  const { places, series, dates } = chart.data;
  const widest = Math.max(0, ...places.map((x) => textWidth(x.label, SMALL)));
  // Long names have no room under narrow columns, so the bars lie down.
  const flat =
    part.horizontal === true ||
    (part.horizontal === undefined &&
      !dates &&
      width > 0 &&
      widest + 8 > (width - 48) / Math.max(1, places.length));
  const Kind = flat ? FlatBars : Columns;
  return (
    <ChartFrame part={part} query={query} root={root} legend={series}>
      <div ref={ref} className="dash-plot" style={flat ? undefined : { minHeight: chart.height }}>
        {width > 0 ? <Kind part={part} chart={chart} width={width} /> : null}
      </div>
    </ChartFrame>
  );
}

function Columns({ part, chart, width }) {
  const { data, show, open, target, describe, height } = chart;
  const { places, series } = data;
  const { active, setActive, root, mark } = useRoving(places.length, open && ((i) => open(places[i])));
  const [strong, setStrong] = useState(null);
  const stacked = part.stacked === true && series.length > 1;
  // What adds up above and below zero at every place.
  const sums = places.map((_, i) =>
    series.reduce(
      ([up, down], { values: { [i]: v } }) => (v >= 0 ? [up + (v ?? 0), down] : [up, down + v]),
      [0, 0],
    ),
  );
  const scale = scaleFor(
    [
      ...(stacked ? sums.flat() : series.flatMap((s) => s.values.filter((v) => v !== null))),
      ...(target ? [target.value] : []),
    ],
    { zero: true, whole: isWhole(data), count: height < 160 ? 2 : 4 },
  );
  const column = series[0]?.column;
  const tick = (v) => compact(v, column);
  const left = Math.max(...scale.ticks.map((t) => textWidth(tick(t), SMALL))) + 10;
  const top = part.labels || target ? 18 : 8;
  const bottom = height - 22;
  const y = (v) => bottom - ((v - scale.min) / (scale.max - scale.min)) * (bottom - top);
  const band = (width - left) / Math.max(1, places.length);
  const across = stacked ? 1 : series.length;
  const thick = Math.max(2, Math.min(24, (band * (across > 1 ? 0.84 : 0.66) - 2 * (across - 1)) / across));
  const center = (i) => left + band * (i + 0.5);
  const highest = (i) => (stacked ? sums[i][0] : Math.max(0, ...series.map((s) => s.values[i] ?? 0)));
  const point = (i, n) => (e) => {
    if (e.pointerType !== 'touch') setActive(i);
    setStrong(n);
  };
  return (
    <>
      <svg
        ref={root}
        width={width}
        height={height}
        role="group"
        aria-label={`Column chart, ${places.length} ${places.length === 1 ? 'column' : 'columns'}`}
        className={cx(open && 'opens')}
        onPointerLeave={() => {
          setActive(null);
          setStrong(null);
        }}
      >
        <Scale ticks={scale.ticks} y={y} left={left} right={width} label={tick} />
        <PlaceLabels places={places} x={center} width={width} y={height - 5} room={band} />
        {places.map((place, i) => {
          const drawn = series.map((s, n) => ({ s, n, v: s.values[i] ?? 0 })).filter(({ v }) => v !== 0);
          const group = stacked ? thick : thick * drawn.length + 2 * (drawn.length - 1);
          const text = part.labels && (stacked ? sums[i][0] : series.length === 1 && series[0].values[i]);
          let [up, down] = [0, 0];
          return (
            <g key={i} {...mark(i, describe(i))}>
              <rect
                className={cx('band', active === i && 'on')}
                x={left + band * i + 1}
                y={top - 6}
                width={Math.max(0, band - 2)}
                height={bottom - top + 6}
                rx={4}
                onPointerMove={point(i, null)}
                onClick={() => open?.(place)}
              />
              {drawn.map(({ s, n, v }, nth) => {
                const from = stacked ? (v >= 0 ? up : down) : 0;
                const to = from + v;
                if (stacked && v >= 0) up = to;
                else if (stacked) down = to;
                const last = !stacked || !drawn.some((o) => o.n > n && o.v >= 0 === v >= 0);
                const x = center(i) - group / 2 + (stacked ? 0 : nth * (thick + 2));
                const end = y(to);
                const tiny = stacked && Math.abs(y(from) - end) < 2.5;
                // The gap between stacked parts is cut out of the lower end, so the total stays exact.
                const start = y(from) - (stacked && from !== 0 && !tiny ? Math.sign(v) * 2 : 0);
                return (
                  <path
                    key={n}
                    d={barPath(x, thick, start, end, last && !tiny)}
                    fill={s.color}
                    className={cx(active === i && strong !== null && strong !== n && 'quiet')}
                    onPointerMove={point(i, n)}
                    onClick={() => open?.(place, s, i)}
                  />
                );
              })}
              {typeof text === 'number' && textWidth(show(text, column), SMALL) < band + 6 ? (
                <text x={center(i)} y={y(Math.max(0, text)) - 5} textAnchor="middle" className="value">
                  {show(text, column)}
                </text>
              ) : null}
            </g>
          );
        })}
        {target ? (
          <Target
            value={show(target.value, column)}
            label={target.label}
            y={y(target.value)}
            left={left}
            right={width}
            side={quietEnd(
              places.map((_, i) => highest(i) >= target.value),
              width - left,
              targetWidth(show(target.value, column), target.label),
            )}
          />
        ) : null}
      </svg>
      {active !== null && places[active] ? (
        <Tooltip
          x={center(active)}
          y={y(highest(active)) - 12}
          width={width}
          data={data}
          at={active}
          show={show}
          total={stacked}
          strong={strong}
        />
      ) : null}
    </>
  );
}

function FlatBars({ part, chart, width }) {
  const { data, show, open, target, describe } = chart;
  const { places, series } = data;
  const several = series.length > 1;
  const stacked = part.stacked === true && several;
  const total = (i) => series.reduce((n, s) => n + (s.values[i] ?? 0), 0);
  const all = [
    0,
    ...(target ? [target.value] : []),
    ...places.flatMap((_, i) => (stacked ? [total(i)] : series.map((s) => s.values[i] ?? 0))),
  ];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const share = (v) => (high === low ? 0 : ((v - low) / (high - low)) * 100);
  const column = series[0]?.column;
  const written = (i) =>
    stacked ? show(total(i), column) : series[0].values[i] === null ? '' : show(series[0].values[i], column);
  const names = Math.min(width * 0.4, Math.max(...places.map((x) => textWidth(x.label, 13))) + 8);
  const values = stacked || !several ? Math.max(...places.map((_, i) => textWidth(written(i), 13))) + 6 : 0;
  const [all20, setAll] = useState(false);
  const shown = all20 ? places : places.slice(0, 20);
  const Row = open ? 'button' : 'div';
  return (
    <div className="dash-bars" role="group" aria-label="Bar chart">
      {shown.map((place, i) => (
        <Row
          key={i}
          {...(open ? { type: 'button', onClick: () => open(place) } : {})}
          aria-label={describe(i)}
          title={several ? describe(i) : place.full}
          className="dash-bar"
          style={{ gridTemplateColumns: `${names}px minmax(0, 1fr)${values ? ` ${values}px` : ''}` }}
        >
          <span className="name">{place.label}</span>
          <span className="track" aria-hidden="true">
            {stacked ? (
              <span className="pile" style={{ width: `${share(total(i))}%` }}>
                {series.map((s) =>
                  s.values[i] ? (
                    <span key={s.name} style={{ background: s.color, flexGrow: s.values[i] }} />
                  ) : null,
                )}
              </span>
            ) : (
              series.map((s) => {
                const v = s.values[i] ?? 0;
                const [a, b] = [share(Math.min(0, v)), share(Math.max(0, v))];
                return (
                  <span
                    key={s.name}
                    className={cx('bar', v < 0 && 'below', several && 'thin')}
                    style={{
                      background: s.color,
                      marginLeft: `${a}%`,
                      width: `${b - a}%`,
                      minWidth: v ? 2 : 0,
                    }}
                  />
                );
              })
            )}
            {target ? <span className="goal" style={{ left: `${share(target.value)}%` }} /> : null}
          </span>
          {values ? <span className="value">{written(i)}</span> : null}
        </Row>
      ))}
      {places.length > shown.length ? (
        <p className="dash-more">
          <button type="button" className="linkish" onClick={() => setAll(true)}>
            Show all {places.length}
          </button>
        </p>
      ) : null}
      {target ? (
        <p className="dash-goal">
          <i />
          {target.label ? `${target.label} ` : ''}
          <b>{show(target.value, column)}</b>
        </p>
      ) : null}
    </div>
  );
}

// ── Lines ───────────────────────────────────────────────────────────────────

export function LineChart({ part, query, root }) {
  const chart = useChart(part, query);
  const [ref, width] = useWidth();
  return (
    <ChartFrame part={part} query={query} root={root} legend={chart.data.series}>
      <div ref={ref} className="dash-plot" style={{ minHeight: chart.height }}>
        {width > 0 ? <Lines part={part} chart={chart} width={width} /> : null}
      </div>
    </ChartFrame>
  );
}

function Lines({ part, chart, width }) {
  const { data, show, open, target, describe, height } = chart;
  const { places, series, dates } = data;
  const id = useId();
  const { active, setActive, root, mark } = useRoving(places.length, open && ((i) => open(places[i])));
  const values = series.flatMap((s) => s.values.filter((v) => v !== null));
  const scale = scaleFor([...values, ...(target ? [target.value] : [])], {
    zero: part.area === true,
    whole: isWhole(data),
    count: height < 160 ? 2 : 4,
  });
  const column = series[0]?.column;
  const tick = (v) => compact(v, column);
  const left = Math.max(...scale.ticks.map((t) => textWidth(tick(t), SMALL))) + 10;
  const top = target ? 18 : 10;
  const bottom = height - 22;
  const y = (v) => bottom - ((v - scale.min) / (scale.max - scale.min)) * (bottom - top);
  const lastOf = (s) => s.values.findLastIndex((v) => v !== null);
  // Up to four lines carry their name at the end, when there is room and the ends stand apart.
  const named =
    series.length > 1 &&
    series.length <= 4 &&
    width > 460 &&
    series.every((s) => lastOf(s) === places.length - 1);
  const ends = named
    ? spread(
        series.map((s) => y(s.values.at(-1))),
        14,
        12,
        top,
        bottom,
      )
    : null;
  const right =
    width - (ends ? Math.min(110, Math.max(...series.map((s) => textWidth(s.name, SMALL))) + 14) : 10);
  const at = linePositions(places, dates);
  const x = (i) => left + 8 + at[i] * (right - left - 8);
  const nearest = (e) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    return at.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0);
  };
  // A missing number breaks the line instead of drawing it through zero.
  const runs = series.map((s) => {
    const list = [[]];
    s.values.forEach((v, i) => {
      if (v !== null) list.at(-1).push([x(i), y(v)]);
      else if (list.at(-1).length) list.push([]);
    });
    return list.filter((run) => run.length);
  });
  const draw = (run) => run.map(([a, b], i) => `${i ? 'L' : 'M'}${a} ${b}`).join('');
  const floor = y(Math.max(scale.min, 0));
  const room = places.length > 1 ? (right - left) / (places.length - 1) : right - left;
  return (
    <>
      <svg
        ref={root}
        width={width}
        height={height}
        role="group"
        aria-label={`Line chart, ${places.length} ${places.length === 1 ? 'point' : 'points'}`}
        className={cx('lines', open && 'opens')}
        onPointerMove={(e) => setActive(nearest(e))}
        onPointerLeave={() => setActive(null)}
        onClick={(e) => open?.(places[nearest(e)])}
      >
        <Scale ticks={scale.ticks} y={y} left={left} right={right} label={tick} />
        <PlaceLabels places={places} x={x} width={width} y={height - 5} room={room} />
        {part.area
          ? series.map((s, n) =>
              runs[n].map((run, i) => (
                <path
                  key={`${id}${n}-${i}`}
                  d={`${draw(run)}L${run.at(-1)[0]} ${floor}L${run[0][0]} ${floor}Z`}
                  fill={s.color}
                  fillOpacity={0.1}
                />
              )),
            )
          : null}
        {active !== null && places[active] ? (
          <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} className="cross" />
        ) : null}
        {series.map((s, n) => (
          <g key={s.name}>
            {runs[n].map((run, i) =>
              run.length > 1 ? (
                <path key={i} d={draw(run)} className="line" stroke={s.color} />
              ) : (
                <circle key={i} cx={run[0][0]} cy={run[0][1]} r={4} fill={s.color} />
              ),
            )}
            {lastOf(s) >= 0 ? (
              <circle cx={x(lastOf(s))} cy={y(s.values[lastOf(s)])} r={4} fill={s.color} className="dot" />
            ) : null}
            {ends ? (
              <text x={right + 10} y={ends[n]} dy="0.32em">
                {s.name}
              </text>
            ) : null}
          </g>
        ))}
        {places.map((_, i) => (
          <g key={i} {...mark(i, describe(i))}>
            <rect className="band" x={x(i) - 6} y={top - 4} width={12} height={bottom - top + 4} rx={4} />
            {active === i
              ? series.map((s) =>
                  s.values[i] === null ? null : (
                    <circle key={s.name} cx={x(i)} cy={y(s.values[i])} r={5} fill={s.color} className="dot" />
                  ),
                )
              : null}
          </g>
        ))}
        {target ? (
          <Target
            value={show(target.value, column)}
            label={target.label}
            y={y(target.value)}
            left={left}
            right={right}
            side={quietEnd(
              places.map((_, i) =>
                series.some(
                  (s) => s.values[i] !== null && Math.abs(y(s.values[i]) - y(target.value) + 9) < 16,
                ),
              ),
              right - left,
              targetWidth(show(target.value, column), target.label),
            )}
          />
        ) : null}
      </svg>
      {active !== null && places[active] ? (
        <Tooltip x={x(active)} y={top} width={width} data={data} at={active} show={show} />
      ) : null}
    </>
  );
}

// ── Parts of a whole ────────────────────────────────────────────────────────

export function ShareBar({ part, query, root }) {
  const { say, open } = useDash();
  const [active, setActive] = useState(null);
  const labels = columnOf(query, part.label);
  const column = columnOf(query, part.value);
  const byName = new Map();
  for (const [i, row] of query.rows.entries()) {
    const name = showValue(row[part.label], labels) || 'None';
    if (!byName.has(name)) byName.set(name, { name, rows: [], value: 0 });
    const one = byName.get(name);
    one.rows.push(i);
    one.value += Math.max(0, row[part.value] ?? 0);
  }
  const counted = [...byName.values()];
  const colors = colorsFor(labels, [...byName.keys()]);
  const own = counted.filter((c) => colors.has(c.name)).map((c) => ({ ...c, color: colors.get(c.name) }));
  const rest = counted.filter((c) => !colors.has(c.name));
  const parts = [
    ...own,
    ...(rest.length
      ? [
          {
            name: 'Other',
            rows: rest.flatMap((c) => c.rows),
            value: rest.reduce((n, c) => n + c.value, 0),
            color: OTHER,
          },
        ]
      : []),
  ];
  const total = parts.reduce((n, s) => n + s.value, 0);
  const canOpen = Boolean(open) && query.ids.some((list) => list.length);
  const openPart = (s) =>
    open({ data: part.data, rows: s.rows, field: part.value, title: `${say(part.title)}, ${s.name}` });
  const Row = canOpen ? 'button' : 'div';
  return (
    <figure {...root} className="card dash-card">
      <div className="dash-head">
        <div>
          <h3>{say(part.title)}</h3>
          {part.note ? <p>{say(part.note)}</p> : null}
        </div>
      </div>
      {!total ? (
        <p className="dash-empty">{say(part.empty ?? 'Nothing to show.')}</p>
      ) : (
        <>
          <div aria-hidden="true" className="dash-share" onPointerLeave={() => setActive(null)}>
            {parts.map((s, i) =>
              s.value ? (
                <span
                  key={i}
                  className={cx(active !== null && active !== i && 'quiet', canOpen && 'opens')}
                  style={{ background: s.color, flexGrow: s.value }}
                  onPointerEnter={() => setActive(i)}
                  onClick={canOpen ? () => openPart(s) : undefined}
                />
              ) : null,
            )}
          </div>
          <ul className="dash-shares">
            {parts.map((s, i) => (
              <li key={i} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
                <Row {...(canOpen ? { type: 'button', onClick: () => openPart(s) } : {})}>
                  <i style={{ background: s.color }} />
                  <span className="name">{s.name}</span>
                  <span className="value">{showValue(s.value, column)}</span>
                  <span className="share">{Math.round((s.value / total) * 100)}%</span>
                </Row>
              </li>
            ))}
          </ul>
        </>
      )}
    </figure>
  );
}
