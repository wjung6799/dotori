'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ago } from '@/components/workspace/api';
import { ChevronRight, Dots, Plus, Sparkle } from '@/components/workspace/icons';
import { cx, Menu } from '@/components/workspace/ui';
import { useNoteActions } from './noteActions';
import { useNotes } from './NotesShell';

const OPEN_KEY = 'dotori:notes:open';

export function NoteName({ note, openId, ...props }) {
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

/** The notes as they lie in each other. They can be dragged, and each has a menu. */
export function NoteTree({ openId }) {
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
                  <ChevronRight size={17} />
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
                    aria-label={`New page inside ${title}`}
                    title="New page inside"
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
