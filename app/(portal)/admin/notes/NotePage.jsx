'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { dashboardNames } from '@/components/workspace/dashboard/names';
import { ChevronLeft, Close, Copy, Dots, History, Sparkle, Star, Wide } from '@/components/workspace/icons';
import { attempt, cx, Menu, toast, useTabTitle } from '@/components/workspace/ui';
import { blocksToMarkdown } from '@/lib/workspace/markdown';
import HistoryDialog from './HistoryDialog';
import { useNoteActions } from './noteActions';
import NoteHeading from './NoteHeading';
import { useNotes } from './NotesShell';

const Editor = dynamic(() => import('./Editor'), { ssr: false, loading: () => <Waiting /> });

const Waiting = () => (
  <div className="note-waiting" aria-label="Loading">
    <i style={{ width: '92%' }} />
    <i style={{ width: '78%' }} />
    <i style={{ width: '85%' }} />
  </div>
);

export default function NotePage({ id }) {
  const { me, beat, byId, childrenOf, patch, reload, create, restore, star } = useNotes();
  const actionsFor = useNoteActions();
  const [note, setNote] = useState(null);
  const [problem, setProblem] = useState(null);
  const [save, setSave] = useState({ state: 'saved', retry: () => {} });
  const [history, setHistory] = useState(null); // null | 'latest' | 'before'
  const editor = useRef(null);
  const focusWhenReady = useRef(false);

  /** Takes over what the server sent, in the heading and, unless it is being edited, the text. */
  const take = useCallback(
    (next) => {
      setNote(next);
      patch(next.id, {
        title: next.title,
        icon: next.icon,
        updatedAt: next.updatedAt,
        updatedBy: next.updatedBy,
        updatedVia: next.updatedVia,
        updatedWith: next.updatedWith,
      });
      editor.current?.receive(next);
    },
    [patch],
  );
  const load = useCallback(
    () =>
      api(`notes/${id}`).then(
        (next) => {
          take(next);
          setProblem(null);
        },
        (error) => setProblem((known) => (error.code === 'offline' && known === null ? null : error)),
      ),
    [id, take],
  );
  useEffect(() => void load(), [load]);

  // Another person, another window or an AI changed this note.
  useEffect(() => {
    if (!note || beat?.id !== id) return;
    if (!beat.note) {
      setProblem({ code: 'not_found' });
      return;
    }
    const known = editor.current?.known() ?? note.version;
    if (
      beat.note.version > known ||
      beat.note.trashed !== note.trashed ||
      (save.state === 'saved' && beat.note.updatedAt !== note.updatedAt)
    ) {
      void load();
    }
    // Only when the server has said something new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);

  useTabTitle(note?.title);

  const ready = useCallback((handle) => {
    editor.current = handle;
    if (handle && focusWhenReady.current) {
      focusWhenReady.current = false;
      handle.focusStart();
    }
  }, []);
  const onState = useCallback((state, retry) => setSave({ state, retry }), []);

  if (problem?.code === 'not_found') {
    return (
      <div className="notes-empty">
        <h1>This note is not here any more</h1>
        <p>It may have been deleted for good.</p>
        <Link className="btn btn-ghost" href="/admin/notes">
          All notes
        </Link>
      </div>
    );
  }
  if (!note) {
    return (
      <div className="note-page">
        {problem ? (
          <p className="notice err">
            {problem.message}{' '}
            <button type="button" className="linkish" onClick={() => void load()}>
              Try again
            </button>
          </p>
        ) : (
          <Waiting />
        )}
      </div>
    );
  }

  const editable = !note.trashed;
  const listed = byId.get(id);
  const crumbs = [];
  for (let at = byId.get(note.parentId); at && crumbs.length < 20; at = byId.get(at.parentId))
    crumbs.unshift(at);
  const inside = childrenOf.get(id) ?? [];

  const copyText = () =>
    attempt(async () => {
      const origin = window.location.origin;
      const text = blocksToMarkdown(editor.current?.read() ?? note.blocks, {
        note: (noteId) =>
          byId.has(noteId) && { title: byId.get(noteId).title, url: `${origin}/admin/notes/${noteId}` },
        dashboard: (dashboardId) => ({
          title: dashboardNames.get(dashboardId) ?? 'Dashboard',
          url: `${origin}/admin/dashboards/${dashboardId}`,
        }),
      });
      await navigator.clipboard.writeText(`# ${note.title || 'Untitled'}\n\n${text}\n`);
      toast('Copied as Markdown. Paste it into an email, a document or a chat.');
    });
  const setWide = () =>
    attempt(async () => {
      setNote((n) => ({ ...n, wide: !n.wide }));
      await api(`notes/${id}`, { method: 'PATCH', body: { wide: !note.wide } });
    });
  const undoAi = () =>
    attempt(async () => {
      take(await api(`notes/${id}/versions/${note.ai.undoTo}`, { method: 'POST' }));
      void reload();
      toast(`Undone. What ${note.ai.with || 'the AI'} wrote is still in the history.`);
    });

  return (
    <>
      <div className="note-bar">
        <Link href="/admin/notes" className="icon-btn all" aria-label="All notes">
          <ChevronLeft />
        </Link>
        <ol className="crumbs" aria-label="Where this note is">
          {crumbs.map((n) => (
            <li key={n.id}>
              <Link href={`/admin/notes/${n.id}`}>
                {n.icon ? `${n.icon} ` : ''}
                {n.title || 'Untitled'}
              </Link>
            </li>
          ))}
          <li aria-current="page">
            {note.icon ? `${note.icon} ` : ''}
            {note.title || 'Untitled'}
          </li>
        </ol>
        {editable ? (
          <>
            <SaveState {...save} />
            <button
              type="button"
              className={cx('icon-btn', listed?.starred && 'lit')}
              aria-pressed={Boolean(listed?.starred)}
              aria-label="Star this note"
              title={listed?.starred ? 'Remove star' : 'Add star'}
              onClick={() => void star(listed ?? note)}
            >
              <Star filled={listed?.starred} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="History"
              title="History"
              onClick={() => setHistory('before')}
            >
              <History />
            </button>
            <Menu
              label="Note actions"
              items={[
                { label: 'Copy as Markdown', icon: <Copy />, onSelect: () => void copyText() },
                { label: 'Full width', icon: <Wide />, checked: note.wide, onSelect: () => void setWide() },
                'line',
                ...actionsFor(note),
              ]}
            >
              <Dots />
            </Menu>
          </>
        ) : null}
      </div>
      <article className={cx('note-page', note.wide && 'wide')}>
        {note.trashed ? (
          <div className="note-says warn">
            <span>This note is in the trash.</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                if (await restore(id)) await load();
              }}
            >
              Restore
            </button>
          </div>
        ) : (
          <AiChange note={note} onSee={() => setHistory('latest')} onUndo={undoAi} />
        )}
        <NoteHeading
          key={`heading-${id}`}
          note={note}
          editable={editable}
          onSaved={take}
          onEnter={() => {
            if (editor.current) editor.current.focusStart();
            else focusWhenReady.current = true;
          }}
        />
        <Editor
          key={`${id}-${note.trashed}`}
          note={note}
          meId={me.id}
          editable={editable}
          onState={onState}
          onNewNote={async (place) => {
            const made = await create({ parentId: id, open: false });
            if (made) place(made.id);
          }}
          handle={ready}
        />
        {inside.length ? (
          <section className="note-inside">
            <h2>Notes inside</h2>
            <ul>
              {inside.map((n) => (
                <li key={n.id}>
                  <Link href={`/admin/notes/${n.id}`}>
                    <span aria-hidden="true">{n.icon || '📄'}</span> {n.title || 'Untitled'}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </article>
      <HistoryDialog
        note={note}
        open={history !== null}
        start={history}
        onClose={() => setHistory(null)}
        onRestored={(next) => {
          take(next);
          void reload();
        }}
      />
    </>
  );
}

const SAYS = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline. Kept on this device',
  error: 'Not saved. Try again',
  signed_out: 'Signed out. Kept on this device',
  conflict: 'Waiting for your choice',
};

function SaveState({ state, retry }) {
  // "Saving…" for a blink is noise, so it only shows when a save takes a while.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (state !== 'saving') return undefined;
    const timer = setTimeout(() => setSlow(true), 1_200);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [state]);
  const shown = state === 'saving' && !slow ? 'saved' : state;
  if (shown === 'signed_out') {
    return (
      <a
        className="save-state bad"
        href={`/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`}
      >
        {SAYS[shown]}. Sign in
      </a>
    );
  }
  const bad = shown !== 'saved' && shown !== 'saving';
  return (
    <button
      type="button"
      className={cx('save-state', bad && 'bad')}
      data-state={state}
      aria-live="polite"
      disabled={shown !== 'error' && shown !== 'offline'}
      onClick={retry}
    >
      {SAYS[shown]}
    </button>
  );
}

/** Says that an AI was the last to change the note, with a way to look and a way back. */
function AiChange({ note, onSee, onUndo }) {
  const key = `dotori:note-ai:${note.id}`;
  const [hidden, setHidden] = useState(null);
  const [busy, setBusy] = useState(false);
  // Before anything is painted, or a line that was hidden would flash up with every visit.
  useLayoutEffect(() => {
    try {
      setHidden(localStorage.getItem(key));
    } catch {
      // Storage is blocked, so the line shows every time.
    }
  }, [key]);
  const { ai } = note;
  if (!ai || hidden === ai.at) return null;
  const who = ai.with || 'An AI';
  return (
    <div className="note-says ai" role="status">
      <Sparkle />
      <span>
        <b>{who}</b> {ai.undoTo ? 'changed' : 'wrote'} this note {ago(ai.at)}
        {ai.undoTo && ai.summary ? `: ${ai.summary}` : '.'}
      </span>
      {ai.undoTo ? (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onSee}>
            See changes
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onUndo();
              setBusy(false);
            }}
          >
            Undo
          </button>
        </>
      ) : null}
      <button
        type="button"
        className="icon-btn small"
        aria-label="Hide this line"
        title="Hide"
        onClick={() => {
          setHidden(ai.at);
          try {
            localStorage.setItem(key, ai.at);
          } catch {
            // It comes back the next time the note is opened.
          }
        }}
      >
        <Close size={13} />
      </button>
    </div>
  );
}
