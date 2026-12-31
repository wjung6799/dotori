'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from '@/components/workspace/icons';
import { useNotes } from './NotesShell';
import { LastChange } from './NotesTree';
import { TEMPLATES, templateBlocks } from './templates';

export default function NotesHome() {
  const { notes, loading, create } = useNotes();
  const [busy, setBusy] = useState(false);
  const start = async (note) => {
    setBusy(true);
    await create(note);
    setBusy(false);
  };
  const recent = [...notes].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 10);
  return (
    <div className="notes-home">
      <div className="page-head">
        <div>
          <h1>Notes</h1>
          <p className="lede">
            Meeting notes, plans and to-dos for the office. Only office accounts can open them.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => start({})}>
          <Plus size={15} /> New page
        </button>
      </div>

      {recent.length ? (
        <section className="card">
          <div className="card-head">
            <h2>Changed last</h2>
          </div>
          <ul className="notes-recent">
            {recent.map((note) => (
              <li key={note.id}>
                <Link href={`/admin/notes/${note.id}`} prefetch={false}>
                  <span className="ico" aria-hidden="true">
                    {note.icon || '📄'}
                  </span>
                  <span className="name">{note.title || 'Untitled'}</span>
                  <LastChange note={note} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!loading ? (
        <section>
          <h2 className="notes-home-h">
            {recent.length ? 'Start from a template' : 'Start with one of these'}
          </h2>
          <div className="notes-templates">
            {TEMPLATES.map((t) => (
              <button
                key={t.key}
                type="button"
                disabled={busy}
                onClick={() => start({ title: t.title, icon: t.icon, blocks: templateBlocks(t) })}
              >
                <span className="ico" aria-hidden="true">
                  {t.icon}
                </span>
                <b>{t.title}</b>
                <span>{t.about}</span>
              </button>
            ))}
          </div>
          <p className="muted small notes-home-ai">
            Claude and other AI apps can read and write these notes too.{' '}
            <Link href="/admin/connections">Connect one</Link>
          </p>
        </section>
      ) : null}
    </div>
  );
}
