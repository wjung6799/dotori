'use client';

import { useState } from 'react';
import {
  Chart,
  ChevronRight,
  Download,
  Gauge,
  Heading as Lines,
  History,
  List,
  Page,
  Pencil,
  Picture,
  Plus,
  Quote,
  Table,
  Text,
} from '@/components/workspace/icons';
import { cx, Dialog, Menu } from '@/components/workspace/ui';
import { SITE_BLOCKS } from '@/lib/website/blocks';
import { slugify } from '@/lib/website/model';
import { plainText } from '@/lib/website/text';
import { Moves, Select } from './fields';
import { tidyPath, useOpenPage, useSite } from './useSite';

const wordsOf = (block) =>
  plainText(String(block.props.title ?? block.props.body ?? block.props.text ?? '')).slice(0, 40);

const SETTINGS = [
  { kind: 'files', label: 'Photos and documents', icon: Picture },
  { kind: 'inquiries', label: 'Inquiries', icon: Download },
  { kind: 'popup', label: 'Popup', icon: Quote },
  { kind: 'menu', label: 'Header and footer', icon: Lines },
  { kind: 'design', label: 'Design', icon: Gauge },
  { kind: 'releases', label: 'Releases and history', icon: History },
  { kind: 'settings', label: 'Settings', icon: Chart },
];

/** Everything the website is made of: pages with their sections, tables, lists, forms and settings. */
export default function Contents({ onPick }) {
  const { site, path, go, panel, show, inquiries } = useSite();
  const { pages, tables, lists, forms } = site.draft;
  const open = useOpenPage();
  const [adding, setAdding] = useState(null);
  // Where on the website a list or a form can be seen.
  const pageWith = (prop, id) => pages.find((p) => p.blocks.some((b) => b.props[prop] === id))?.path;
  const pick = (next, to) => {
    if (to) go(to);
    show(next);
    onPick(next);
  };
  const Item = ({ to, at, icon: Icon, label, note, faint, badge }) => {
    const active = panel.kind === to.kind && (to.id ? panel.id === to.id : !at || at === path);
    return (
      <button
        type="button"
        className={cx('st-item', active && 'on', faint && 'faint')}
        aria-current={active ? 'true' : undefined}
        onClick={() => pick(to, at)}
      >
        <Icon size={14} />
        <span className="grow">{label}</span>
        {note && <small>{note}</small>}
        {badge ? <span className="pill warn">{badge}</span> : null}
      </button>
    );
  };
  return (
    <nav aria-label="Website contents" className="st-contents">
      <Group title="Pages" addLabel="Add a page" onAdd={() => setAdding('page')}>
        {pages.map((page) => (
          <li key={page.id}>
            {Item({
              to: { kind: 'page' },
              at: page.path,
              icon: Page,
              label: page.title,
              note: page.hidden ? 'off' : page.path,
              faint: page.hidden,
            })}
            {open?.id === page.id && <Sections onPick={onPick} />}
          </li>
        ))}
      </Group>
      <Group title="Tables" addLabel="Add a table" onAdd={() => setAdding('table')}>
        {tables.map((table) => (
          <li key={table.id}>
            {Item({
              to: { kind: 'table', id: table.id },
              icon: Table,
              label: table.name,
              note: String(table.rows.length),
            })}
          </li>
        ))}
      </Group>
      <Group
        folds
        title={`Lists shown on pages (${lists.length})`}
        addLabel="Add a list"
        onAdd={() => setAdding('list')}
        open={panel.kind === 'list' || open?.kind === 'list'}
      >
        {lists.map((list) => {
          const [first] = site.entries[list.id] ?? [];
          return (
            <li key={list.id}>
              {Item({
                to: { kind: 'list', id: list.id },
                at: list.detail && first ? `${list.path}/${first.slug}` : pageWith('list', list.id),
                icon: List,
                label: list.name,
              })}
              {open?.id === list.id && <Sections onPick={onPick} />}
            </li>
          );
        })}
      </Group>
      <Group title="Forms" addLabel="Add a form" onAdd={() => setAdding('form')}>
        {forms.map((form) => (
          <li key={form.id}>{Item({ to: { kind: 'form', id: form.id }, icon: Pencil, label: form.name })}</li>
        ))}
      </Group>
      <ul className="st-settings">
        {SETTINGS.map(({ kind, label, icon }) => (
          <li key={kind}>
            {Item({ to: { kind }, icon, label, badge: kind === 'inquiries' ? inquiries : 0 })}
          </li>
        ))}
      </ul>
      {adding && <Adding key={adding} what={adding} onClose={() => setAdding(null)} pick={pick} />}
    </nav>
  );
}

/** `folds`: a long group that stays closed until it is opened, or until something in it is chosen. */
function Group({ title, addLabel, onAdd, folds, open, children }) {
  const [shown, setShown] = useState(false);
  const visible = !folds || shown || open;
  return (
    <section>
      <div className="st-group-head">
        <h2>
          {folds ? (
            <button type="button" aria-expanded={visible} onClick={() => setShown(!visible)}>
              <ChevronRight size={12} /> {title}
            </button>
          ) : (
            title
          )}
        </h2>
        <button
          type="button"
          className="icon-btn small"
          aria-label={addLabel}
          title={addLabel}
          onClick={onAdd}
        >
          <Plus size={14} />
        </button>
      </div>
      {visible && <ul>{children}</ul>}
    </section>
  );
}

/** The sections of the open page, in order. */
function Sections({ onPick }) {
  const { panel, show, change } = useSite();
  const { blocks, id, kind } = useOpenPage();
  const chosen = panel.kind === 'block' && blocks.some((b) => b.id === panel.id) ? panel.id : undefined;
  const add = async (type) => {
    const saved = await change([
      { op: 'block.add', in: id, ...(chosen ? { after: chosen } : {}), key: 'block', block: { type } },
    ]);
    if (!saved?.ids.block) return;
    show({ kind: 'block', id: saved.ids.block });
    onPick({ kind: 'block' });
  };
  const move = (i, by) => {
    const after = by < 0 ? (blocks[i - 2]?.id ?? null) : blocks[i + 1].id;
    void change([{ op: 'block.move', blockId: blocks[i].id, after }]);
  };
  return (
    <div className="st-sections">
      <ul>
        {blocks.map((block, i) => {
          const label = SITE_BLOCKS[block.type]?.label ?? block.type;
          return (
            <li key={block.id} className="st-section">
              <button
                type="button"
                className={cx('st-item', chosen === block.id && 'on')}
                aria-current={chosen === block.id ? 'true' : undefined}
                onClick={() => {
                  show({ kind: 'block', id: block.id });
                  onPick({ kind: 'block' });
                }}
              >
                <span>{label}</span>
                <small className="grow">{wordsOf(block)}</small>
              </button>
              <Moves name={label} first={!i} last={i === blocks.length - 1} onMove={(by) => move(i, by)} />
            </li>
          );
        })}
      </ul>
      <Menu
        label={chosen ? 'Add a section below the chosen one' : 'Add a section'}
        className="st-item faint"
        items={Object.entries(SITE_BLOCKS)
          .filter(([, spec]) => !spec.entryOnly || kind === 'list')
          .map(([type, spec]) => ({
            label: spec.label,
            icon: <Text size={14} />,
            onSelect: () => void add(type),
          }))}
      >
        <Plus size={14} /> Add a section
      </Menu>
    </div>
  );
}

const TITLES = { page: 'Add a page', table: 'Add a table', list: 'Add a list', form: 'Add a form' };

function Adding({ what, onClose, pick }) {
  const { site, change } = useSite();
  const { tables } = site.draft;
  const [name, setName] = useState('');
  const [address, setAddress] = useState(null);
  const [menu, setMenu] = useState(true);
  const [table, setTable] = useState(tables[0]?.id ?? '');
  const path = address ?? `/${slugify(name, '')}`;
  const add = async () => {
    const title = name.trim();
    const operation = {
      page: {
        op: 'page.add',
        path,
        title,
        menu,
        blocks: [{ type: 'hero', props: { title, layout: 'box' } }, { type: 'text' }],
      },
      table: { op: 'table.add', name: title, columns: [{ name: 'Name', type: 'text' }], rows: [] },
      list: { op: 'list.add', name: title, table },
      form: {
        op: 'form.add',
        name: title,
        kind: 'message',
        fields: [
          { label: 'Name', type: 'text', required: true, as: 'name' },
          { label: 'Email', type: 'email', required: true, as: 'email' },
          { label: 'Message', type: 'long', as: 'note' },
        ],
      },
    }[what];
    const saved = await change([{ ...operation, key: 'made' }]);
    if (!saved) return;
    onClose();
    if (what === 'page') pick({ kind: 'page' }, tidyPath(path));
    else pick({ kind: what, id: saved.ids.made });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={TITLES[what]}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="st-adding"
            className="btn btn-primary"
            disabled={!name.trim() || (what === 'list' && !table)}
          >
            Add
          </button>
        </>
      }
    >
      <form
        id="st-adding"
        className="st-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="field">
          <label htmlFor="st-name">{what === 'page' ? 'Title' : 'Name'}</label>
          <input id="st-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {what === 'page' && (
          <>
            <div className="field">
              <label htmlFor="st-address">Address</label>
              <input id="st-address" value={path} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <label className="st-check">
              <input type="checkbox" checked={menu} onChange={(e) => setMenu(e.target.checked)} /> Show it in
              the menu
            </label>
          </>
        )}
        {what === 'list' && (
          <div className="field">
            <span className="flabel">Shows rows of</span>
            <Select
              label="Shows rows of"
              value={table}
              onChange={setTable}
              options={tables.map((t) => ({ value: t.id, label: t.name }))}
            />
          </div>
        )}
      </form>
    </Dialog>
  );
}
