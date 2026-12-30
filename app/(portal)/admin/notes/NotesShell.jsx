'use client';

import { useParams, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { attempt, cx, toast, Toaster } from '@/components/workspace/ui';
import NotesTree from './NotesTree';
import { PickNote } from './Pickers';
import TrashDialog from './TrashDialog';

// The list of notes, shared by the tree, the open note and the pickers, and kept fresh: another
// person or an AI may be working in the same notes.

const NotesContext = createContext(null);
export const useNotes = () => useContext(NotesContext);

const BUSY_FOR = 2 * 60_000; // after the last click or key press
const OFTEN = 4_000;
const SELDOM = 20_000;

export default function NotesShell({ me, children }) {
  const { id: openId = null } = useParams();
  const router = useRouter();
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState(null);
  const [beat, setBeat] = useState(null); // what the server last said about the open note
  const [moving, setMoving] = useState(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const stamp = useRef(null);
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await api('notes');
      // A slower, older answer must not replace a newer one.
      if (mine !== turn.current) return;
      stamp.current = next.stamp;
      setNotes(next.notes);
      setProblem(null);
      setLoading(false);
    } catch (error) {
      if (mine === turn.current) setProblem(error);
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  // The editor is the largest part of this screen. Fetched early, it is there when a note opens.
  useEffect(() => void import('./Editor').catch(() => {}), []);

  // Ask often while somebody is working here, seldom when the window just stands open, and not at
  // all when it is hidden.
  useEffect(() => {
    let timer;
    let stopped = false;
    let lastActive = Date.now();
    const ask = async () => {
      clearTimeout(timer);
      if (stopped || document.visibilityState === 'hidden') return;
      try {
        const next = await api(`notes/pulse${openId ? `?note=${openId}` : ''}`);
        if (stopped) return;
        if (stamp.current !== null && next.stamp !== stamp.current) void reload();
        setBeat({ id: openId, note: next.note });
      } catch (error) {
        // Signed out: ask again when somebody comes back to this window. Anything else, such as no
        // connection for a moment: the next round tries again.
        if (error.code === 'signed_out') return;
      }
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(ask, Date.now() - lastActive < BUSY_FOR ? OFTEN : SELDOM);
    };
    const active = () => {
      const was = lastActive;
      lastActive = Date.now();
      if (lastActive - was > BUSY_FOR) void ask();
    };
    const back = () => {
      if (document.visibilityState === 'hidden') return;
      lastActive = Date.now();
      void ask();
    };
    timer = setTimeout(ask, OFTEN);
    window.addEventListener('pointerdown', active);
    window.addEventListener('keydown', active);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [openId, reload]);

  /** Shows a change in the tree right away; the server's list follows. */
  const patch = useCallback(
    (id, change) => setNotes((list) => list.map((n) => (n.id === id ? { ...n, ...change } : n))),
    [],
  );

  const byId = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const childrenOf = useMemo(() => {
    const map = new Map();
    for (const note of notes) {
      // A note whose parent is missing still has to be reachable somewhere.
      const parent = byId.has(note.parentId) ? note.parentId : null;
      if (!map.has(parent)) map.set(parent, []);
      map.get(parent).push(note);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [notes, byId]);

  const create = useCallback(
    ({ open = true, ...note } = {}) =>
      attempt(async () => {
        const made = await api('notes', { method: 'POST', body: note });
        await reload();
        if (open) router.push(`/admin/notes/${made.id}`);
        return made;
      }),
    [reload, router],
  );

  const move = useCallback(
    (id, { parentId = null, beforeId = null }) => {
      // The tree shows the new place at once. The server's own numbers follow with the reload.
      const siblings = (childrenOf.get(parentId) ?? []).filter((n) => n.id !== id);
      const at = beforeId ? siblings.findIndex((n) => n.id === beforeId) : -1;
      const next = siblings[at]?.position;
      const before = at === -1 ? siblings.at(-1)?.position : siblings[at - 1]?.position;
      patch(id, {
        parentId,
        position: next === undefined ? (before ?? 0) + 1024 : ((before ?? next - 2048) + next) / 2,
      });
      return attempt(async () => {
        try {
          await api(`notes/${id}`, { method: 'PATCH', body: { move: { parentId, beforeId } } });
        } finally {
          await reload();
        }
        return true;
      });
    },
    [childrenOf, patch, reload],
  );

  const star = useCallback(
    (note) => {
      patch(note.id, { starred: !note.starred });
      return attempt(async () => {
        try {
          await api(`notes/${note.id}`, { method: 'PATCH', body: { starred: !note.starred } });
        } finally {
          await reload();
        }
      });
    },
    [patch, reload],
  );

  const duplicate = useCallback(
    (note) =>
      attempt(async () => {
        const made = await api(`notes/${note.id}/duplicate`, { method: 'POST' });
        await reload();
        router.push(`/admin/notes/${made.id}`);
      }),
    [reload, router],
  );

  const restore = useCallback(
    (id) =>
      attempt(async () => {
        const { movedToTop } = await api(`notes/${id}/restore`, { method: 'POST' });
        await reload();
        if (movedToTop) toast('Restored to the top level. The note it was in is not there any more.');
        return true;
      }),
    [reload],
  );

  const trash = useCallback(
    (note) =>
      attempt(async () => {
        const { count } = await api(`notes/${note.id}`, { method: 'DELETE' });
        // Leave the page when the open note went with it.
        let at = byId.get(openId);
        while (at && at.id !== note.id) at = byId.get(at.parentId);
        if (at) router.push(note.parentId ? `/admin/notes/${note.parentId}` : '/admin/notes');
        await reload();
        toast(count > 1 ? `Moved to the trash with ${count - 1} more inside it.` : 'Moved to the trash.', {
          action: { label: 'Undo', run: () => void restore(note.id) },
        });
      }),
    [byId, openId, reload, restore, router],
  );

  const value = {
    me,
    notes,
    byId,
    childrenOf,
    loading,
    beat,
    reload,
    patch,
    create,
    move,
    star,
    duplicate,
    trash,
    restore,
    askWhere: setMoving,
    openTrash: () => setTrashOpen(true),
  };

  return (
    <NotesContext.Provider value={value}>
      <div className={cx('ws notes', openId && 'has-note')}>
        <NotesTree openId={openId} problem={problem} />
        <div className="notes-main">{children}</div>
      </div>
      <PickNote
        open={Boolean(moving)}
        title={`Move “${moving?.title || 'Untitled'}” into`}
        top="Top level"
        without={moving?.id}
        onClose={() => setMoving(null)}
        onPick={(parentId) => void move(moving.id, { parentId })}
      />
      <TrashDialog open={trashOpen} onClose={() => setTrashOpen(false)} />
      <Toaster />
    </NotesContext.Provider>
  );
}
