'use client';

import { useState } from 'react';
import { Gauge } from '@/components/workspace/icons';
import { DATE_STYLES, FIELD_LOOKS, isPhotoColumn } from '@/lib/website/model';
import { columnOf } from '@/lib/website/tables';
import {
  Check,
  ColorInput,
  Heading,
  IconButton,
  NumberInput,
  Picker,
  Row,
  Select,
  SwitchRow,
  TextInput,
} from '../fields';
import { useSite } from '../useSite';
import { Remove } from './PagePanel';

const DATES = {
  short: 'Sept. 7–18',
  year: 'Sept 21 – Dec 19, 2026',
  long: 'June 22 – July 3',
  full: 'November 4, 2026',
};

/** Which rows of a table a list shows, in which order, and what of them visitors read. */
export default function ListPanel({ id }) {
  const { site, change, go, show } = useSite();
  const [styling, setStyling] = useState(null);
  const list = site.draft.lists.find((l) => l.id === id);
  const table = site.draft.tables.find((t) => t.id === list?.table);
  if (!list || !table) return <p className="st-help">This list is gone.</p>;
  const update = (patch) => change([{ op: 'list.update', listId: id, ...patch }]);
  const { columns } = table;
  const of = (...types) =>
    columns.filter((c) => types.includes(c.type)).map(({ id: c, name }) => ({ id: c, name }));
  const where = (column) => list.where?.find((w) => w.column === column)?.is ?? [];
  const setWhere = (column, value, on) =>
    void change(({ draft }) => {
      const now = draft.lists.find((l) => l.id === id)?.where ?? [];
      const old = now.find((w) => w.column === column)?.is ?? [];
      const is = on ? [...old, value] : old.filter((v) => v !== value);
      const rest = now.filter((w) => w.column !== column);
      return [{ op: 'list.update', listId: id, where: is.length ? [...rest, { column, is }] : rest }];
    });
  // Sent whole. A column that is only named keeps everything else that was chosen for it.
  const setFields = (edit) =>
    void change(({ draft }) => {
      const now = draft.lists.find((l) => l.id === id)?.fields ?? [];
      return [{ op: 'list.update', listId: id, fields: edit(now.map((f) => ({ column: f.column }))) }];
    });
  const [sort] = list.sorts ?? [];
  const shown = site.entries[id] ?? [];
  return (
    <div className="st-stack loose">
      <TextInput label="Name" value={list.name} onChange={(name) => name.trim() && void update({ name })} />
      <div className="st-stack st-box">
        <p className="st-help">
          Shows {shown.length} of the {table.rows.length} rows of {table.name}.
        </p>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => show({ kind: 'table', id: table.id })}
        >
          Edit the rows
        </button>
      </div>
      <section className="st-stack">
        <Heading>Which rows</Heading>
        <p className="st-help">Without a choice here, every row of the table.</p>
        {columns
          .filter((c) => c.type === 'choice' || c.type === 'switch')
          .map((c) => (
            <fieldset key={c.id} className="st-checks">
              <legend>{c.name}</legend>
              {(c.type === 'switch' ? [true, false] : c.options).map((value) => (
                <Check
                  key={String(value)}
                  label={value === true ? 'Yes' : value === false ? 'No' : value}
                  checked={where(c.id).includes(value)}
                  onChange={(on) => setWhere(c.id, value, on)}
                />
              ))}
            </fieldset>
          ))}
        <Picker
          label="In the order of"
          value={sort?.column}
          onChange={(column) =>
            void update({ sorts: column ? [{ column, direction: sort?.direction ?? 'asc' }] : [] })
          }
          options={columns.filter((c) => !isPhotoColumn(c)).map(({ id: c, name }) => ({ id: c, name }))}
          none="The table"
        />
        {sort && (
          <Row label="Direction">
            <Select
              label="Direction"
              value={sort.direction}
              onChange={(direction) => void update({ sorts: [{ column: sort.column, direction }] })}
              options={[
                { value: 'asc', label: 'First to last' },
                { value: 'desc', label: 'Last to first' },
              ]}
            />
          </Row>
        )}
      </section>
      <section className="st-stack">
        <Heading>What visitors read</Heading>
        <Picker
          label="Title"
          value={list.title}
          onChange={(title) => void update({ title })}
          options={of('text', 'choice')}
          none={columns[0].name}
        />
        <Picker
          label="Words under the title"
          value={list.summary}
          onChange={(summary) => void update({ summary })}
          options={of('text', 'long')}
          none="Nothing"
        />
        {of('photo').length > 0 && (
          <Picker
            label="Photo"
            value={list.cover}
            onChange={(cover) => void update({ cover })}
            options={of('photo')}
            none="No photo"
          />
        )}
        {of('photos').length > 0 && (
          <Picker
            label="More photos"
            value={list.gallery}
            onChange={(gallery) => void update({ gallery })}
            options={of('photos')}
            none="None"
          />
        )}
        <p className="st-help">Other columns visitors may read. What is not chosen stays in the table.</p>
        <ul className="st-fields">
          {columns
            .filter((c) => !isPhotoColumn(c) && c.id !== columns[0].id)
            .map((c) => {
              const field = list.fields.find((f) => f.column === c.id);
              const set = (patch) =>
                setFields((now) => now.map((f) => (f.column === c.id ? { ...f, ...patch } : f)));
              return (
                <li key={c.id}>
                  <div className="st-line">
                    <Check
                      className="st-check grow"
                      label={c.name}
                      checked={Boolean(field)}
                      onChange={(on) =>
                        setFields((now) => {
                          const rest = now.filter((f) => f.column !== c.id);
                          return on ? [...rest, { column: c.id }] : rest;
                        })
                      }
                    />
                    {field && (
                      <IconButton
                        icon={Gauge}
                        label={`How ${c.name} looks`}
                        aria-expanded={styling === c.id}
                        onClick={() => setStyling(styling === c.id ? null : c.id)}
                      />
                    )}
                  </div>
                  {field && styling === c.id && (
                    <FieldLooks field={field} column={columnOf(table, c.id)} set={set} />
                  )}
                </li>
              );
            })}
        </ul>
      </section>
      <section className="st-stack">
        <SwitchRow
          label="Each row has its own page"
          checked={list.detail}
          onChange={(detail) => void update({ detail })}
        />
        {list.detail && (
          <>
            <TextInput
              label="Address of those pages"
              value={list.path}
              onChange={(path) => void update({ path })}
              help="Pages of single rows open under it."
            />
            <NumberInput
              label="Widest that page gets, in pixels"
              value={list.width}
              min={320}
              max={1600}
              placeholder="As wide as the design"
              onChange={(width) => void update({ width })}
            />
            <ul className="ws-picks">
              {shown.map((e) => (
                <li key={e.row}>
                  <button type="button" onClick={() => go(`${list.path}/${e.slug}`)}>
                    {e.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <Remove
        label="Remove this list"
        note="The table and its rows stay as they are."
        onSure={async () => {
          if (!(await change([{ op: 'list.remove', listId: id }]))) return;
          go('/');
          show({ kind: 'page' });
        }}
      />
    </div>
  );
}

/** Where one column stands on an item and how it looks. */
function FieldLooks({ field, column, set }) {
  return (
    <div className="st-stack st-box">
      <TextInput label="Its name for visitors" value={field.label} onChange={(label) => set({ label })} />
      <Row label="On an item">
        <Select
          label={`${field.label} on an item`}
          value={field.look ?? 'plain'}
          onChange={(look) => set({ look })}
          options={Object.entries(FIELD_LOOKS).map(([value, label]) => ({ value, label }))}
        />
      </Row>
      <ColorInput label="Color" value={field.color} onChange={(color) => set({ color })} />
      {column.type === 'date' && (
        <Row label="Dates read">
          <Select
            label={`How dates of ${field.label} read`}
            value={field.dates ?? ''}
            onChange={(dates) => set({ dates: dates || null })}
            options={[
              { value: '', label: 'As usual' },
              ...DATE_STYLES.map((value) => ({ value, label: DATES[value] })),
            ]}
          />
        </Row>
      )}
      {column.options?.map((option) => (
        <ColorInput
          key={option}
          label={option}
          value={field.colors?.[option]}
          onChange={(color) => {
            const { [option]: _, ...rest } = field.colors ?? {};
            set({ colors: color ? { ...rest, [option]: color } : rest });
          }}
        />
      ))}
    </div>
  );
}
