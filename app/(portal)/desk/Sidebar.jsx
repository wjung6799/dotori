'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Globe,
  Plug,
  Plus,
  Search,
  SidebarIcon,
  Trash,
  UpDown,
  Write,
} from '@/components/workspace/icons';
import { cx, Menu } from '@/components/workspace/ui';
import { useNotes } from '../admin/notes/NotesShell';
import { NoteName, NoteTree } from '../admin/notes/NotesTree';
import { useDesk } from './useDesk';

const OPEN_KEY = 'dotori:desk:open';

export default function Sidebar() {
  const { me, email, folders, place, toggleSide, openSearch } = useDesk();
  const { notes, create, openTrash, openId, loading, problem, reload } = useNotes();
  const path = usePathname();
  const starred = notes.filter((n) => n.starred);
  // A long tree can hide where you are.
  const tree = useRef(null);
  useEffect(() => {
    tree.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [path, loading]);
  return (
    <aside className="desk-side" aria-label="Sidebar">
      <div className="desk-side-top">
        <Menu
          label={`Dotori School, signed in as ${me.name}`}
          title={me.name}
          className="desk-who"
          align="left"
          items={[
            { label: email || me.name, disabled: true },
            'line',
            { label: 'Open the public website', icon: '↗', onSelect: () => window.open('/', '_blank') },
            { label: 'Sign out', icon: '⏻', onSelect: () => void signOut({ callbackUrl: '/' }) },
          ]}
        >
          <img src="/assets/images/logo.png" alt="" />
          <b>Dotori School</b>
          <UpDown size={14} />
        </Menu>
        <button
          type="button"
          className="icon-btn small"
          aria-label="Hide the sidebar"
          title="Hide the sidebar"
          onClick={toggleSide}
        >
          <SidebarIcon size={17} />
        </button>
      </div>
      <button type="button" className="desk-row desk-search" onClick={openSearch}>
        <Search size={16} />
        <span className="grow">Search</span>
        <kbd>⌘K</kbd>
      </button>
      <nav ref={tree} className="desk-tree" aria-label="Pages">
        {starred.length ? (
          <section>
            <div className="desk-tree-head">
              <h2>Starred</h2>
            </div>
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
        <section>
          <div className="desk-tree-head">
            <h2>
              <Link href="/admin/notes" title="All notes, and templates to start from">
                Pages
              </Link>
            </h2>
            <button
              type="button"
              className="icon-btn small"
              aria-label="New page"
              title="New page"
              onClick={() => void create()}
            >
              <Plus size={15} />
            </button>
          </div>
          {problem && loading ? (
            <p className="desk-tree-say">
              {problem.message}{' '}
              <button type="button" className="linkish" onClick={() => void reload()}>
                Try again
              </button>
            </p>
          ) : null}
          <NoteTree openId={openId} />
          <Folders folders={folders} place={place} path={path} />
        </section>
      </nav>
      <div className="desk-side-foot">
        <button type="button" className="desk-row" onClick={() => void create()}>
          <Write size={16} /> New page
        </button>
        <Link href="/admin/website" className="desk-row" prefetch={false}>
          <Globe size={16} /> Website
        </Link>
        <Link
          href="/admin/connections"
          className={cx('desk-row', path.startsWith('/admin/connections') && 'on')}
          aria-current={path.startsWith('/admin/connections') ? 'page' : undefined}
        >
          <Plug size={16} /> AI connections
        </Link>
        <button type="button" className="desk-row" onClick={openTrash}>
          <Trash size={16} /> Trash
        </button>
      </div>
    </aside>
  );
}

function Folders({ folders, place, path }) {
  // { [folder]: open }, for the folders somebody opened or closed. The others start open.
  const [chosen, setChosen] = useState({});
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}');
      setChosen((now) => ({ ...saved, ...now }));
    } catch {
      // Storage is blocked.
    }
  }, []);
  const set = (key, open) =>
    setChosen((now) => {
      const next = { ...now, [key]: open };
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {
        // Only the memory of it is lost.
      }
      return next;
    });
  // Going somewhere opens the folder it is in, also when it was closed before.
  const here = place.folder?.key;
  useEffect(() => {
    if (here) setChosen((now) => (now[here] === false ? { ...now, [here]: true } : now));
  }, [here, path]);

  return (
    <ul>
      {folders.map((folder) => {
        if (folder.flat && folder.items.length === 1)
          return (
            <li key={folder.key}>
              <Leaf item={folder.items[0]} lit={place.item === folder.items[0]} depth={0} />
            </li>
          );
        const open = chosen[folder.key] ?? true;
        const waiting = folder.items.reduce((sum, i) => sum + (i.count ?? 0), 0);
        const lit = here === folder.key && !place.item;
        const twist = folder.items.length > 0;
        const face = (
          <>
            <span className="ico" aria-hidden="true">
              {folder.icon}
            </span>
            <span className="name">{folder.name}</span>
            {!open && waiting ? <Waiting n={waiting} /> : null}
          </>
        );
        return (
          <li key={folder.key}>
            <div className={cx('note-row', lit && 'on')}>
              <button
                type="button"
                className={cx('twist', open && 'open', !twist && 'none')}
                aria-label={open ? `Close ${folder.name}` : `Open ${folder.name}`}
                aria-expanded={twist ? open : undefined}
                tabIndex={twist && folder.href ? 0 : -1}
                onClick={() => set(folder.key, !open)}
              >
                <ChevronRight size={17} />
              </button>
              {folder.href ? (
                <Link href={folder.href} className="note-name" aria-current={lit ? 'page' : undefined}>
                  {face}
                </Link>
              ) : (
                <button
                  type="button"
                  className="note-name"
                  aria-expanded={open}
                  onClick={() => set(folder.key, !open)}
                >
                  {face}
                </button>
              )}
            </div>
            {open && twist ? (
              <ul>
                {folder.items.map((item) => (
                  <li key={item.href}>
                    <Leaf item={item} lit={place.item === item} depth={1} />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Leaf({ item, lit, depth }) {
  return (
    <div className={cx('note-row', lit && 'on')} style={{ '--depth': depth }}>
      <span className="twist none" aria-hidden="true" />
      <Link href={item.href} prefetch={false} className="note-name" aria-current={lit ? 'page' : undefined}>
        <span className="ico" aria-hidden="true">
          {item.icon}
        </span>
        <span className="name">{item.name}</span>
        {item.count ? <Waiting n={item.count} /> : null}
      </Link>
    </div>
  );
}

const Waiting = ({ n }) => (
  <span className="desk-count" aria-label={`${n} waiting`}>
    {n}
  </span>
);
