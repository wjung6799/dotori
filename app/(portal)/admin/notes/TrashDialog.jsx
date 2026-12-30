'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { attempt, Dialog, toast } from '@/components/workspace/ui';
import { useNotes } from './NotesShell';

export default function TrashDialog({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title="Trash" size="md">
      {open ? <TrashList onClose={onClose} /> : null}
    </Dialog>
  );
}

function TrashList({ onClose }) {
  const router = useRouter();
  const { restore } = useNotes();
  const [notes, setNotes] = useState(null);
  const [failed, setFailed] = useState('');
  const [sure, setSure] = useState(null); // the note whose "Delete" was pressed once
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api('notes/trash').then(
        (data) => setNotes(data.notes),
        (error) => setFailed(error.message),
      ),
    [],
  );
  useEffect(() => void load(), [load]);

  const bringBack = async (note) => {
    setBusy(true);
    const done = await restore(note.id);
    setBusy(false);
    if (!done) return;
    onClose();
    router.push(`/admin/notes/${note.id}`);
  };
  const remove = async (note) => {
    if (sure !== note.id) {
      setSure(note.id);
      return;
    }
    setBusy(true);
    await attempt(async () => {
      await api(`notes/${note.id}?forever=1`, { method: 'DELETE' });
      toast('Deleted for good.');
      await load();
    });
    setBusy(false);
    setSure(null);
  };

  if (failed) return <p className="notice err">{failed}</p>;
  if (!notes) return <p className="muted">Loading…</p>;
  if (!notes.length) return <p className="muted">The trash is empty.</p>;
  return (
    <ul className="notes-trashed">
      {notes.map((note) => (
        <li key={note.id}>
          <span className="ico" aria-hidden="true">
            {note.icon || '📄'}
          </span>
          <span className="grow">
            <b>{note.title || 'Untitled'}</b>
            <small>
              {note.inside ? `with ${note.inside} inside, ` : ''}
              {note.trashedBy || 'Someone'}, {ago(note.trashedAt)}
            </small>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => bringBack(note)}
          >
            Restore
          </button>
          <button
            type="button"
            className={sure === note.id ? 'btn btn-sm danger sure' : 'btn btn-sm danger'}
            disabled={busy}
            onClick={() => remove(note)}
            onBlur={() => setSure((s) => (s === note.id ? null : s))}
          >
            {sure === note.id ? 'Delete for good?' : 'Delete'}
          </button>
        </li>
      ))}
    </ul>
  );
}
