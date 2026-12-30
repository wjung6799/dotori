'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { ChevronRight, Close, Dots, Plus, Search, Sparkle, Trash } from '@/components/workspace/icons';
import { cx, Menu } from '@/components/workspace/ui';
import { useNoteActions } from './noteActions';
import { useNotes } from './NotesShell';

const OPEN_KEY = 'dotori:notes:open';

/** The pane on the left: search, starred notes, the tree and the trash. */
export default function NotesTree({ openId, problem }) {
  const { notes, loading, create, openTrash, reload } = useNotes();
  const [query, setQuery] = useState('');
  const field = useRef(null);

  // Ctrl/⌘ K, as in most programs.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        // In the editor the same keys make a link out of selected words.
        if (!window.getSelection()?.isCollapsed && e.target.closest?.('.note-editor')) return;
        e.preventDefault();
        field.current?.focus();
        field.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const starred = notes.filter((n) => n.starred);
  return (
    <nav className="notes-tree" aria-label="Notes">
      <div className="notes-tree-head">
        <Link href="/admin/notes" className="home">
          Notes
        </Link>
        <button
          type="button"
          className="icon-btn"
          aria-label="New note"
          title="New note"
          onClick={() => create()}
        >
          <Plus />
        </button>
      </div>
      <div className="notes-search">
        <Search size={15} />
        <input
          ref={field}
          type="text"
          inputMode="search"
          placeholder="Search notes"
          aria-label="Search notes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('');
              e.currentTarget.blur();
            }
          }}
        />
        {query ? (
          <button
            type="button"
            className="icon-btn small"
            aria-label="Clear search"
            onClick={() => setQuery('')}
          >
            <Close size={13} />
          </button>
        ) : null}
      </div>
      <div className="notes-tree-body">
        {query.trim() ? (
          <Results query={query} openId={openId} onOpen={() => setQuery('')} />
        ) : (
          <>
            {starred.length ? (
              <section>
                <h2>Starred</h2>
                <ul>
                  {starred.map((note) => (
                    <li key={note.id}>
                      <div className={cx('note-row plain', note.id === openId && 'on')}>
                        <NoteName note={note} openId={openId} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {starred.length ? <h2>All notes</h2> : null}
            {problem && loading ? (
              <p className="notes-tree-say">
                {problem.message}{' '}
                <button type="button" className="linkish" onClick={() => void reload()}>
                  Try again
                </button>
              </p>
            ) : null}
            {!loading && !notes.length ? <p className="notes-tree-say">No notes yet.</p> : null}
            <Tree openId={openId} />
          </>
        )}
      </div>
      <button type="button" className="notes-trash" onClick={openTrash}>
        <Trash size={15} /> Trash
      </button>
    </nav>
  );
}

function NoteName({ note, openId, ...props }) {
  return (
    <Link
      href={`/admin/notes/${note.id}`}
      prefetch={false} // or opening the console would ask the server for every note in the list
      className="note-name"
      aria-current={note.id === openId ? 'page' : undefined}
      {...props}
    >
      <span className="ico" aria-hidden="true">
        {note.icon || '📄'}
      </span>
      <span className="name">{note.title || 'Untitled'}</span>
    </Link>
  );
}

function Tree({ openId }) {
  const { byId, childrenOf, create, move } = useNotes();
  const actionsFor = useNoteActions();
  const [open, setOpen] = useState(() => new Set());
  const [dragging, setDragging] = useState(null);
  const [drop, setDrop] = useState(null); // { id, where: 'before' | 'inside' | 'after' }

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]');
      setOpen((now) => new Set([...now, ...saved]));
    } catch {
      // Storage is blocked. Everything starts closed.
    }
  }, []);
  const change = useCallback((run) => {
    setOpen((now) => {
      const next = new Set(now);
      run(next);
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify([...next].slice(-300)));
      } catch {
        // Only the memory of what was open is lost.
      }
      return next;
    });
  }, []);

  // Always show where the open note is.
  const parents = useMemo(() => {
    const path = [];
    for (
      let at = byId.get(byId.get(openId)?.parentId);
      at && !path.includes(at.id);
      at = byId.get(at.parentId)
    )
      path.push(at.id);
    return path.join(' ');
  }, [openId, byId]);
  useEffect(() => {
    if (parents) change((set) => parents.split(' ').forEach((id) => set.add(id)));
  }, [parents, change]);

  const isInside = (id, ancestor) => {
    for (let at = byId.get(id); at; at = byId.get(at.parentId)) if (at.id === ancestor) return true;
    return false;
  };
  const over = (e, note) => {
    if (!dragging || isInside(note.id, dragging)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    const where = y < 0.28 ? 'before' : y > 0.72 && !open.has(note.id) ? 'after' : 'inside';
    if (drop?.id !== note.id || drop.where !== where) setDrop({ id: note.id, where });
  };
  const dropped = (e, note) => {
    e.preventDefault();
    const id = dragging;
    const where = drop?.where;
    setDragging(null);
    setDrop(null);
    if (!id || !where || isInside(note.id, id)) return;
    if (where === 'inside') {
      change((set) => set.add(note.id));
      void move(id, { parentId: note.id });
      return;
    }
    const parentId = byId.has(note.parentId) ? note.parentId : null;
    const siblings = (childrenOf.get(parentId) ?? []).filter((n) => n.id !== id);
    const at = siblings.findIndex((n) => n.id === note.id);
    void move(id, { parentId, beforeId: siblings[where === 'before' ? at : at + 1]?.id ?? null });
  };

  const branch = (parentId, depth) => {
    const list = childrenOf.get(parentId) ?? [];
    if (!list.length) return null;
    return (
      <ul>
        {list.map((note) => {
          const inside = childrenOf.get(note.id) ?? [];
          const isOpen = open.has(note.id);
          const title = note.title || 'Untitled';
          return (
            <li key={note.id}>
              <div
                className={cx(
                  'note-row',
                  note.id === openId && 'on',
                  dragging === note.id && 'dragging',
                  drop?.id === note.id && `drop-${drop.where}`,
                )}
                style={{ '--depth': depth }}
                onDragOver={(e) => over(e, note)}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget))
                    setDrop((d) => (d?.id === note.id ? null : d));
                }}
                onDrop={(e) => dropped(e, note)}
              >
                <button
                  type="button"
                  className={cx('twist', isOpen && 'open', !inside.length && 'none')}
                  aria-label={isOpen ? `Close ${title}` : `Open ${title}`}
                  aria-expanded={inside.length ? isOpen : undefined}
                  tabIndex={inside.length ? 0 : -1}
                  onClick={() => change((set) => (isOpen ? set.delete(note.id) : set.add(note.id)))}
                >
                  <ChevronRight size={14} />
                </button>
                <NoteName
                  note={note}
                  openId={openId}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', title);
                    setDragging(note.id);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setDrop(null);
                  }}
                />
                <span className="acts">
                  <Menu label={`Actions for ${title}`} className="icon-btn small" items={actionsFor(note)}>
                    <Dots size={14} />
                  </Menu>
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={`New note inside ${title}`}
                    title="New note inside"
                    onClick={() => {
                      change((set) => set.add(note.id));
                      void create({ parentId: note.id });
                    }}
                  >
                    <Plus size={14} />
                  </button>
                </span>
              </div>
              {isOpen ? branch(note.id, depth + 1) : null}
            </li>
          );
        })}
      </ul>
    );
  };
  return branch(null, 0);
}

function Results({ query, openId, onOpen }) {
  const router = useRouter();
  const [results, setResults] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const found = await api(`notes/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        setResults(found.results);
        setFailed('');
      } catch (error) {
        if (!controller.signal.aborted) setFailed(error.message);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  if (failed) return <p className="notes-tree-say">{failed}</p>;
  if (!results) return <p className="notes-tree-say">Searching…</p>;
  if (!results.length) return <p className="notes-tree-say">Nothing found for “{query.trim()}”.</p>;
  return (
    <ul className="notes-results" aria-label="Search results">
      {results.map((note) => (
        <li key={note.id}>
          <Link
            href={`/admin/notes/${note.id}`}
            prefetch={false}
            aria-current={note.id === openId ? 'page' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey) return;
              e.preventDefault();
              router.push(`/admin/notes/${note.id}`);
              onOpen();
            }}
          >
            <span className="top">
              <span className="ico" aria-hidden="true">
                {note.icon || '📄'}
              </span>
              <span className="name">{note.title || 'Untitled'}</span>
            </span>
            {note.path.length ? <span className="path">{note.path.join(' / ')}</span> : null}
            {note.snippet ? <span className="snippet">{note.snippet}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Ms. Kim, 5 min ago", with a mark when it was an AI. */
export function LastChange({ note }) {
  const ai = note.updatedVia === 'mcp';
  return (
    <span className="last-change">
      {ai ? <Sparkle size={12} /> : null}
      {ai ? note.updatedWith || 'An AI' : note.updatedBy || 'Someone'}, {ago(note.updatedAt)}
    </span>
  );
}
