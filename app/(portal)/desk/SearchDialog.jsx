'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { Dialog } from '@/components/workspace/ui';
import { useNotes } from '../admin/notes/NotesShell';
import { useDesk } from './useDesk';
import { OFFICE_TABS, OTHERS } from './nav';

/** Ctrl/⌘ K: every screen, table and dashboard by name, and the notes by what is written in them. */
export default function SearchDialog({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title="Search">
      {open ? <Finder onClose={onClose} /> : null}
    </Dialog>
  );
}

const plain = (text) => text.normalize('NFC').toLowerCase();

function Finder({ onClose }) {
  const router = useRouter();
  const { folders } = useDesk();
  const { notes } = useNotes();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null); // { query, results } from the notes
  const [failed, setFailed] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef(null);
  const wanted = query.trim();

  useEffect(() => {
    if (!wanted) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { results } = await api(`notes/search?q=${encodeURIComponent(wanted)}`, {
          signal: controller.signal,
        });
        setFound({ query: wanted, results });
        setFailed('');
      } catch (error) {
        if (!controller.signal.aborted) setFailed(error.message);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [wanted]);

  const screens = useMemo(
    () => [
      ...folders.flatMap((f) => [
        ...(f.href ? [{ href: f.href, name: f.name, icon: f.icon }] : []),
        ...f.items.map((i) => ({ ...i, path: f.flat ? '' : f.name })),
      ]),
      ...OFFICE_TABS.map((t) => ({
        href: `/admin/office?tab=${t.key}`,
        name: t.label,
        icon: '🗂',
        words: t.words,
        path: 'School office',
      })),
      ...OTHERS,
    ],
    [folders],
  );
  const words = plain(wanted).split(/\s+/).filter(Boolean);
  const matching = words.length
    ? screens.filter((s) => {
        const text = plain(`${s.name} ${s.path ?? ''} ${s.words ?? ''}`);
        return words.every((w) => text.includes(w));
      })
    : [];
  const pages = words.length
    ? (found?.results ?? [])
    : [...notes].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 8);
  const hits = [
    ...matching.map((s) => ({ key: s.href, href: s.href, icon: s.icon, name: s.name, path: s.path })),
    ...pages.map((n) => ({
      key: n.id,
      href: `/admin/notes/${n.id}`,
      icon: n.icon || '📄',
      name: n.title || 'Untitled',
      path: n.path?.join(' / '),
      snippet: words.length ? n.snippet : '',
    })),
  ];
  const chosen = Math.min(at, Math.max(0, hits.length - 1));
  const go = (hit) => {
    if (!hit) return;
    onClose();
    router.push(hit.href);
  };
  const move = (to) => {
    setAt(to);
    list.current?.children[to]?.scrollIntoView({ block: 'nearest' });
  };
  const waiting = words.length > 0 && found?.query !== wanted && !failed;
  return (
    <div className="desk-find">
      <input
        type="text"
        inputMode="search"
        className="input"
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls="desk-hits"
        aria-activedescendant={hits.length ? `desk-hit-${chosen}` : undefined}
        aria-label="Search pages, tables and dashboards"
        placeholder="Search pages, tables and dashboards"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          // While Hangul is being put together, Enter and the arrows belong to the keyboard.
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (hits.length) move((chosen + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            go(hits[chosen]);
          }
        }}
      />
      {!words.length && hits.length ? <p className="desk-find-say">Changed last</p> : null}
      <ul id="desk-hits" ref={list} role="listbox" aria-label="Results">
        {hits.map((hit, i) => (
          <li
            key={hit.key}
            id={`desk-hit-${i}`}
            role="option"
            aria-selected={i === chosen}
            onMouseMove={() => i !== chosen && setAt(i)}
            onClick={() => go(hit)}
          >
            <span className="ico" aria-hidden="true">
              {hit.icon}
            </span>
            <span className="grow">
              <b>{hit.name}</b>
              {hit.path ? <small>{hit.path}</small> : null}
              {hit.snippet ? <span className="snippet">{hit.snippet}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      {failed ? <p className="desk-find-say">{failed}</p> : null}
      {waiting && !hits.length ? <p className="desk-find-say">Searching…</p> : null}
      {!waiting && !failed && words.length && !hits.length ? (
        <p className="desk-find-say">Nothing found for “{wanted}”.</p>
      ) : null}
    </div>
  );
}
