'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/components/workspace/api';
import { Dialog } from '@/components/workspace/ui';
import { useNotes } from './NotesShell';

function Picker({ open, title, onClose, onPick, items, empty }) {
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);
  const words = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items?.filter((i) =>
    words.every((w) => `${i.path ?? ''} ${i.title}`.toLowerCase().includes(w)),
  );
  const pick = (id) => {
    onClose();
    onPick(id);
  };
  return (
    <Dialog open={open} onClose={onClose} title={title} size="sm">
      <input
        className="input"
        type="search"
        autoFocus
        aria-label="Search"
        placeholder="Search by name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && shown?.length) pick(shown[0].id);
        }}
      />
      <ul className="ws-picks">
        {(shown ?? []).slice(0, 100).map((item) => (
          <li key={item.id ?? 'top'}>
            <button type="button" onClick={() => pick(item.id)}>
              <span className="ico">{item.icon}</span>
              <span className="grow">
                {item.title}
                {item.path ? <small>{item.path}</small> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!items ? <p className="muted small">Loading…</p> : null}
      {shown && !shown.length ? (
        <p className="muted small">{items.length ? 'Nothing with that name.' : empty}</p>
      ) : null}
    </Dialog>
  );
}

/** `top` adds a first choice that means "in no other note". `without` leaves out a note and all inside it. */
export function PickNote({ open, title, top, without, onClose, onPick }) {
  const { notes, byId } = useNotes();
  const items = useMemo(() => {
    const pathOf = (note) => {
      const path = [];
      for (let at = byId.get(note.parentId); at && path.length < 20; at = byId.get(at.parentId))
        path.unshift(at);
      return path;
    };
    const list = notes
      .filter((n) => n.id !== without && !(top && pathOf(n).some((p) => p.id === without)))
      .map((n) => ({
        id: n.id,
        icon: n.icon || '📄',
        title: n.title || 'Untitled',
        path: pathOf(n)
          .map((p) => p.title || 'Untitled')
          .join(' / '),
      }));
    return top ? [{ id: null, icon: '⌂', title: top }, ...list] : list;
  }, [notes, byId, without, top]);
  return (
    <Picker
      open={open}
      title={title}
      onClose={onClose}
      onPick={onPick}
      items={items}
      empty="There are no other notes yet."
    />
  );
}

export function PickDashboard({ open, onClose, onPick }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    if (!open) return;
    api('dashboards')
      .then((d) =>
        setItems(
          d.dashboards.filter((x) => x.published).map((x) => ({ id: x.id, icon: '📊', title: x.name })),
        ),
      )
      .catch(() => setItems([]));
  }, [open]);
  return (
    <Picker
      open={open}
      title="Show a dashboard here"
      onClose={onClose}
      onPick={onPick}
      items={items}
      empty="There is no published dashboard yet. Make one under Dashboards first."
    />
  );
}
