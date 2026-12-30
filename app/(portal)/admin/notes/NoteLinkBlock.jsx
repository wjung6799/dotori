'use client';

import Link from 'next/link';
import { useNotes } from './NotesShell';

export default function NoteLinkBlock({ noteId }) {
  const { byId, loading } = useNotes();
  const note = byId.get(noteId);
  if (!note)
    return <p className="note-link gone">{loading ? ' ' : 'This note is in the trash or was deleted.'}</p>;
  return (
    <Link href={`/admin/notes/${noteId}`} contentEditable={false} draggable={false} className="note-link">
      <span className="ico">{note.icon || '📄'}</span>
      <span className="name">{note.title || 'Untitled'}</span>
    </Link>
  );
}
