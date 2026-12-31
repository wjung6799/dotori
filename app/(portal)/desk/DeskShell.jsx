'use client';

import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { cx, Toaster } from '@/components/workspace/ui';
import { NotesProvider } from '../admin/notes/NotesShell';
import { QUEUES_CHANGED } from '../queues';
import { foldersFor, placeOf } from './nav';
import SearchDialog from './SearchDialog';
import Sidebar from './Sidebar';
import { DeskContext, ShowSidebar, useDesk } from './useDesk';

// The staff console: one tree of everything on the left, one page on the right. Families and
// instructors have ../PortalShell.jsx instead.

const SHUT_KEY = 'dotori:desk:shut';
const NOT_AGAIN_FOR = 10_000;
const NARROW = '(max-width: 900px)';

/** `initial`: the answer of /api/admin/desk, so the tree is whole from the start. Null if that failed. */
export default function DeskShell({ me, email, initial, children }) {
  const path = usePathname();
  const [desk, setDesk] = useState(initial);
  const [shut, setShut] = useState(false); // the sidebar on a wide screen
  const [drawer, setDrawer] = useState(false); // and on a phone
  const [searching, setSearching] = useState(false);
  const readAt = useRef(initial ? Date.now() : 0);
  const turn = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    readAt.current = Date.now();
    try {
      const next = await api('desk');
      if (mine === turn.current) setDesk(next);
    } catch {
      // What was there stays. The next page or the next look at this window asks again.
    }
  }, []);
  // Something may have come in since, or an AI may have added a table.
  useEffect(() => {
    if (Date.now() - readAt.current > NOT_AGAIN_FOR) void refresh();
  }, [path, refresh]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - readAt.current > NOT_AGAIN_FOR)
        void refresh();
    };
    const now = () => void refresh();
    window.addEventListener(QUEUES_CHANGED, now);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      window.removeEventListener(QUEUES_CHANGED, now);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [refresh]);

  useEffect(() => {
    try {
      setShut(localStorage.getItem(SHUT_KEY) === '1');
    } catch {
      // Storage is blocked. It starts open.
    }
  }, []);
  const toggleSide = useCallback(() => {
    if (window.matchMedia(NARROW).matches) {
      setDrawer((on) => !on);
      return;
    }
    setShut((was) => {
      try {
        localStorage.setItem(SHUT_KEY, was ? '0' : '1');
      } catch {
        // Only the memory of it is lost.
      }
      return !was;
    });
  }, []);
  useEffect(() => setDrawer(false), [path]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawer(false);
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
      // In a note the same keys make a link out of selected words.
      if (!window.getSelection()?.isCollapsed && e.target.closest?.('.note-editor')) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const folders = useMemo(() => foldersFor(desk ?? {}), [desk]);
  const place = useMemo(() => placeOf(folders, path), [folders, path]);
  const value = useMemo(
    () => ({
      me,
      email,
      loaded: desk !== null,
      counts: desk?.counts ?? {},
      folders,
      place,
      refresh,
      toggleSide,
      openSearch: () => setSearching(true),
    }),
    [me, email, desk, folders, place, refresh, toggleSide],
  );
  // A note has a line of its own at the top, with the way to it and its buttons.
  const isNote = /^\/admin\/notes\/./.test(path);
  return (
    <DeskContext.Provider value={value}>
      <NotesProvider me={me}>
        <div className={cx('desk-app', shut && 'side-shut', drawer && 'side-over')}>
          <div className="desk-scrim" aria-hidden="true" onClick={() => setDrawer(false)} />
          <Sidebar />
          <div className="desk-main">
            {isNote ? null : <DeskBar />}
            <main className="portal-content desk-content">{children}</main>
          </div>
        </div>
        <SearchDialog open={searching} onClose={() => setSearching(false)} />
        <Toaster />
      </NotesProvider>
    </DeskContext.Provider>
  );
}

function DeskBar() {
  const { place } = useDesk();
  const { folder, item } = place;
  const way = [folder && !(folder.flat && folder.items.length === 1) && folder, item].filter(Boolean);
  return (
    <div className="desk-bar">
      <ShowSidebar />
      <ol className="crumbs" aria-label="Where you are">
        {way.map((p, i) => (
          <li key={p.href ?? p.key} aria-current={i === way.length - 1 ? 'page' : undefined}>
            <span aria-hidden="true">{p.icon}</span> {p.name}
          </li>
        ))}
      </ol>
    </div>
  );
}
