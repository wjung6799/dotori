'use client';

import { useState } from 'react';
import { Plus } from '@/components/workspace/icons';
import { cx } from '@/components/workspace/ui';
import { COLUMN_TYPES, linkedPage } from '@/lib/website/model';
import { cellText } from '@/lib/website/tables';
import { stringsFor } from '@/lib/website/strings';
import { plainText } from '@/lib/website/text';
import {
  AddButton,
  Field,
  Heading,
  LinkInput,
  LongInput,
  Moves,
  NumberInput,
  PhotoInput,
  PhotosInput,
  Row,
  Select,
  SwitchRow,
  TextInput,
  thumbOf,
} from '../fields';
import { useSite } from '../useSite';
import { Remove, TakeDown } from './PagePanel';

const useTable = (id) => useSite().site.draft.tables.find((t) => t.id === id);
/** Words for the empty name of a new row: a row cannot be saved without one. */
const NEW_ROW = 'New row';

/** The rows of a table, in the middle of the screen. A click opens one beside it. */
export function TableView({ id, row: open, Title = 'h2' }) {
  const { site, change, show } = useSite();
  const table = useTable(id);
  if (!table) return <p className="st-empty">This table is gone.</p>;
  const words = stringsFor('en');
  const add = async () => {
    const saved = await change([
      { op: 'row.add', tableId: id, key: 'row', cells: { [table.columns[0].id]: NEW_ROW } },
    ]);
    if (saved?.ids.row) show({ kind: 'row', id: saved.ids.row, table: id });
  };
  const inWords = (column, value) => {
    if (value === undefined) return '';
    if (column.type === 'photo') return <img src={thumbOf(site.files[value])} alt="" />;
    if (column.type === 'photos') return `${value.length} photos`;
    if (column.type === 'link') {
      const page = linkedPage(value);
      return page ? site.draft.pages.find((p) => p.id === page)?.path : value.replace(/^(mailto|tel):/, '');
    }
    return plainText(cellText(column, value, { words })).slice(0, 120);
  };
  return (
    <div className="st-table">
      <header>
        <div>
          <Title>{table.name}</Title>
          <p className="st-help">
            {table.about || 'Click a row to change it. Visitors see it after you publish.'}
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => show({ kind: 'table', id })}>
            Columns
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void add()}>
            <Plus size={14} /> Add a row
          </button>
        </div>
      </header>
      <div className="st-grid">
        <table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c.id} scope="col">
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr
                key={row.id}
                className={cx(open === row.id && 'on', row.off && 'off')}
                onClick={() => show({ kind: 'row', id: row.id, table: id })}
              >
                {table.columns.map((c, i) => (
                  <td key={c.id}>
                    {i ? (
                      <div className="st-cell">{inWords(c, row.cells[c.id])}</div>
                    ) : (
                      <button type="button">
                        {inWords(c, row.cells[c.id])}
                        {row.off && <small> (off the website)</small>}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.rows.length && <p className="st-empty">No rows yet.</p>}
      </div>
    </div>
  );
}

/** One row, a field for each column. */
export function RowPanel({ id, table: tableId }) {
  const { site, change, show } = useSite();
  const table = useTable(tableId);
  const at = table?.rows.findIndex((r) => r.id === id) ?? -1;
  const row = table?.rows[at];
  if (!row) return <p className="st-help">This row is gone.</p>;
  const update = (patch) => void change([{ op: 'row.update', tableId, rowId: id, ...patch }]);
  const set = (column, value) => update({ cells: { [column]: value } });
  const paged = site.draft.lists.some((l) => l.table === tableId && l.detail);
  const move = (by) => {
    const after = by < 0 ? (table.rows[at - 2]?.id ?? null) : table.rows[at + 1].id;
    void change([{ op: 'row.move', tableId, rowId: id, after }]);
  };
  return (
    <div className="st-stack loose">
      <div className="st-line">
        <small className="grow">
          Row {at + 1} of {table.rows.length}
        </small>
        <Moves name="this row" first={!at} last={at === table.rows.length - 1} onMove={move} />
      </div>
      <SwitchRow label="On the website" checked={!row.off} onChange={(on) => update({ off: !on })} />
      {table.columns.map((column, i) => (
        <Cell
          key={column.id}
          column={column}
          value={row.cells[column.id]}
          needed={!i}
          onChange={(value) => set(column.id, value)}
          onEdit={(edit) =>
            void change(({ draft }) => {
              const now = draft.tables.find((t) => t.id === tableId)?.rows.find((r) => r.id === id);
              return now
                ? [
                    {
                      op: 'row.update',
                      tableId,
                      rowId: id,
                      cells: { [column.id]: edit(now.cells[column.id] ?? []) },
                    },
                  ]
                : [];
            })
          }
        />
      ))}
      {paged && (
        <TextInput
          label="Last part of its address"
          value={row.slug}
          placeholder="Made from its title"
          onChange={(slug) => update({ slug: slug || null })}
        />
      )}
      {!row.off && <TakeDown what="this row" target={{ tableId, rowId: id }} />}
      <Remove
        label="Remove this row"
        note="Visitors keep seeing it until you publish."
        onSure={async () => {
          if (await change([{ op: 'row.remove', tableId, rowId: id }])) show({ kind: 'table', id: tableId });
        }}
      />
    </div>
  );
}

function Cell({ column, value, needed, onChange, onEdit }) {
  const { name: label, help, type } = column;
  const empty = (v) => (v === '' ? null : v);
  switch (type) {
    case 'long':
      return (
        <LongInput label={label} help={help} rows={5} value={value} onChange={(v) => onChange(empty(v))} />
      );
    case 'number':
      return <NumberInput any label={label} help={help} value={value} onChange={onChange} />;
    case 'switch':
      return <SwitchRow label={label} checked={value === true} onChange={onChange} />;
    case 'choice':
      return (
        <Field label={label} help={help}>
          <Select
            label={label}
            value={value ?? ''}
            onChange={(v) => onChange(empty(v))}
            options={[
              { value: '', label: 'Nothing' },
              ...column.options.map((o) => ({ value: o, label: o })),
            ]}
          />
        </Field>
      );
    case 'date':
      return <DateInput label={label} help={help} value={value} onChange={onChange} />;
    case 'link':
      return (
        <Field label={label} help={help}>
          <LinkInput label={label} value={value ?? ''} none="Nowhere" onChange={(v) => onChange(empty(v))} />
        </Field>
      );
    case 'photo':
      return <PhotoInput label={label} value={value} onChange={onChange} />;
    case 'photos':
      return <PhotosInput label={label} value={value ?? []} onEdit={onEdit} />;
    default:
      return (
        <TextInput
          label={label}
          help={help}
          value={value}
          onChange={(v) => (v.trim() || !needed) && onChange(empty(v))}
        />
      );
  }
}

/** A day, or the first and last of several. */
function DateInput({ label, help, value, onChange }) {
  const { start = '', end = '' } = value ?? {};
  const save = (next) => {
    if (next.start === start && next.end === end) return;
    // An end before the start is somebody still typing the other one.
    if (next.end && (!next.start || next.end < next.start)) return;
    onChange(next.start ? { start: next.start, ...(next.end ? { end: next.end } : {}) } : null);
  };
  return (
    <Field label={label} help={help}>
      <div className="st-line" key={`${start}:${end}`}>
        <input
          type="date"
          className="st-input"
          aria-label={`${label}: first day`}
          defaultValue={start}
          onBlur={(e) => save({ start: e.target.value, end })}
        />
        <span>to</span>
        <input
          type="date"
          className="st-input"
          aria-label={`${label}: last day, if there are several`}
          defaultValue={end}
          onBlur={(e) => save({ start, end: e.target.value })}
        />
      </div>
    </Field>
  );
}

/** The table itself: its name and its columns. */
export function TablePanel({ id }) {
  const { site, change, show } = useSite();
  const table = useTable(id);
  const [name, setName] = useState('');
  const [type, setType] = useState('text');
  if (!table) return <p className="st-help">This table is gone.</p>;
  const lists = site.draft.lists.filter((l) => l.table === id);
  const edit = (column, patch) =>
    void change([{ op: 'column.update', tableId: id, column: column.id, ...patch }]);
  const add = async () => {
    const column = { name: name.trim(), type, ...(type === 'choice' ? { options: ['Option'] } : {}) };
    if (await change([{ op: 'column.add', tableId: id, column }])) setName('');
  };
  return (
    <div className="st-stack loose">
      <TextInput
        label="Name"
        value={table.name}
        onChange={(v) => v.trim() && void change([{ op: 'table.update', tableId: id, name: v }])}
      />
      <LongInput
        label="Note for the office"
        rows={2}
        value={table.about}
        onChange={(about) => void change([{ op: 'table.update', tableId: id, about }])}
        help="Never public."
      />
      {lists.length > 0 && (
        <section className="st-stack">
          <Heading>Shown by</Heading>
          <ul className="ws-picks">
            {lists.map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => show({ kind: 'list', id: l.id })}>
                  {l.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="st-stack">
        <Heading>Columns</Heading>
        <ul className="st-items">
          {table.columns.map((c, i) => (
            <li key={c.id}>
              <div className="st-line">
                <TextInput
                  hideLabel
                  label={`Name of ${c.name}`}
                  value={c.name}
                  onChange={(v) => v.trim() && edit(c, { name: v })}
                />
                <small>{COLUMN_TYPES[c.type]}</small>
              </div>
              {c.type === 'choice' && <Options column={c} tableId={id} />}
              {i > 0 && (
                <Remove
                  label={`Remove ${c.name}`}
                  onSure={() => change([{ op: 'column.remove', tableId: id, column: c.id }])}
                />
              )}
            </li>
          ))}
        </ul>
        <div className="st-stack st-box">
          <input
            className="st-input"
            aria-label="Name of the new column"
            placeholder="Name of a new column"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Row label="Holds">
            <Select
              label="What the new column holds"
              value={type}
              onChange={setType}
              options={Object.entries(COLUMN_TYPES).map(([value, label]) => ({ value, label }))}
            />
          </Row>
          <AddButton disabled={!name.trim()} onClick={() => void add()}>
            Add the column
          </AddButton>
        </div>
      </section>
      <Remove
        label="Remove this table"
        note={lists.length ? 'Remove the lists that show it first.' : undefined}
        onSure={async () => {
          if (await change([{ op: 'table.remove', tableId: id }])) show({ kind: 'page' });
        }}
      />
    </div>
  );
}

function Options({ column, tableId }) {
  const { change } = useSite();
  const [name, setName] = useState('');
  const set = (options) => change([{ op: 'column.update', tableId, column: column.id, options }]);
  return (
    <div className="st-stack">
      {column.options.map((option) => (
        <div key={option} className="st-line">
          <TextInput
            hideLabel
            label={`Option ${option}`}
            value={option}
            onChange={(to) =>
              to.trim() &&
              void change([{ op: 'option.rename', tableId, column: column.id, from: option, to }])
            }
          />
          <button
            type="button"
            className="linkish"
            onClick={() => void set(column.options.filter((o) => o !== option))}
          >
            Remove
          </button>
        </div>
      ))}
      <form
        className="st-line"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void set([...column.options, name.trim()]).then((saved) => saved && setName(''));
        }}
      >
        <input
          className="st-input"
          aria-label={`New option of ${column.name}`}
          placeholder="New option"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="linkish" disabled={!name.trim()}>
          Add
        </button>
      </form>
    </div>
  );
}
