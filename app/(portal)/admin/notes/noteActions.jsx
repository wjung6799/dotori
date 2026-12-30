'use client';

import { Copy, LinkIcon, Move, Plus, Star, Trash } from '@/components/workspace/icons';
import { attempt, toast } from '@/components/workspace/ui';
import { useNotes } from './NotesShell';

/** What can be done with a note, the same in the tree and on its page. */
export function useNoteActions() {
  const { byId, childrenOf, create, move, star, duplicate, trash, askWhere } = useNotes();
  return (note) => {
    const parent = byId.has(note.parentId) ? note.parentId : null;
    const siblings = childrenOf.get(parent) ?? [];
    const at = siblings.findIndex((n) => n.id === note.id);
    const listed = byId.get(note.id) ?? note;
    return [
      {
        label: listed.starred ? 'Remove star' : 'Add star',
        icon: <Star filled={listed.starred} />,
        onSelect: () => void star(listed),
      },
      { label: 'New note inside', icon: <Plus />, onSelect: () => void create({ parentId: note.id }) },
      { label: 'Duplicate', icon: <Copy />, onSelect: () => void duplicate(note) },
      {
        label: 'Copy link',
        icon: <LinkIcon />,
        onSelect: () =>
          void attempt(async () => {
            await navigator.clipboard.writeText(`${window.location.origin}/admin/notes/${note.id}`);
            toast('Link copied. It opens for office accounts.');
          }),
      },
      'line',
      { label: 'Move to…', icon: <Move />, onSelect: () => askWhere(listed) },
      at > 0 && {
        label: 'Move up',
        icon: '↑',
        onSelect: () => void move(note.id, { parentId: parent, beforeId: siblings[at - 1].id }),
      },
      at >= 0 &&
        at < siblings.length - 1 && {
          label: 'Move down',
          icon: '↓',
          onSelect: () => void move(note.id, { parentId: parent, beforeId: siblings[at + 2]?.id ?? null }),
        },
      'line',
      { label: 'Move to trash', icon: <Trash />, danger: true, onSelect: () => void trash(listed) },
    ].filter(Boolean);
  };
}
