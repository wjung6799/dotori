'use client';

import { useEffect, useRef, useState } from 'react';
import { resolveRange } from '@/lib/workspace/query/dates';

/** The controls of a dashboard, in one row above it. */
export default function Filters({ params, today, onChange }) {
  if (!params.length) return null;
  const changed = params.some((p) => p.value !== p.default);
  return (
    <div role="group" aria-label="Filters" className="dash-filters">
      {params.map((param) => (
        <Control
          key={param.name}
          param={param}
          today={today}
          onChange={(v) => onChange({ [param.name]: v })}
        />
      ))}
      {changed ? (
        <button
          type="button"
          className="linkish"
          onClick={() => onChange(Object.fromEntries(params.map((p) => [p.name, p.default])))}
        >
          Reset
        </button>
      ) : null}
    </div>
  );
}

function Control({ param, today, onChange }) {
  const { type, label, value, options } = param;
  if (type === 'checkbox')
    return (
      <label className="tick">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked || null)}
        />
        {label}
      </label>
    );
  if (type === 'range') return <Period param={param} today={today} onChange={onChange} />;
  if (type === 'select')
    return (
      <label>
        <span>{label}</span>
        <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">All</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  return <Typed param={param} onChange={onChange} />;
}

/** A named period, or two days of one's own, which are written 2026-10-01..2026-12-31. */
function Period({ param, today, onChange }) {
  const { label, value, options } = param;
  const own = value !== null && !options.some((o) => o.value === value);
  const { from, to } = resolveRange(value ?? 'this_month', today) ?? { from: today, to: today };
  const set = (a, b) => {
    if (a && b) onChange(a <= b ? `${a}..${b}` : `${b}..${a}`);
  };
  return (
    <div className="period">
      <label>
        <span>{label}</span>
        <select
          className="input"
          value={own ? 'own' : (value ?? '')}
          onChange={(e) => (e.target.value === 'own' ? set(from, to) : onChange(e.target.value || null))}
        >
          <option value="">All</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          <option value="own">Choose dates…</option>
        </select>
      </label>
      {own ? (
        <>
          <Typed param={{ type: 'date', label: 'From', value: from }} onChange={(day) => set(day, to)} />
          <Typed param={{ type: 'date', label: 'To', value: to }} onChange={(day) => set(from, day)} />
        </>
      ) : null}
    </div>
  );
}

/** Takes effect a moment after the last key, not with every letter. */
function Typed({ param, onChange }) {
  const { type, label } = param;
  const start = param.value ?? '';
  const [text, setText] = useState(String(start));
  const timer = useRef(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    setText(String(start));
  }, [start]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = (next) => {
    clearTimeout(timer.current);
    const value = next.trim() === '' ? null : type === 'number' ? Number(next) : next;
    // While somebody types 2026, the date passes through the year 202.
    if (Number.isNaN(value) || (type === 'date' && value !== null && value < '1900')) return;
    if (value !== param.value) onChange(value);
  };
  return (
    <label>
      <span>{label}</span>
      <input
        className="input"
        type={{ number: 'number', date: 'date' }[type] ?? 'search'}
        step={type === 'number' ? 'any' : undefined}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(next), 600);
        }}
        onBlur={() => apply(text)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && apply(text)}
      />
    </label>
  );
}
