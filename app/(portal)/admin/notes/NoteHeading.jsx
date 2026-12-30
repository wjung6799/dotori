'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { attempt, cx } from '@/components/workspace/ui';

const ICONS = [
  '📄',
  '📌',
  '📝',
  '✅',
  '📅',
  '💬',
  '👪',
  '🎓',
  '📚',
  '✏️',
  '🧮',
  '🎨',
  '🌱',
  '🌰',
  '🏫',
  '🚌',
  '🧾',
  '💳',
  '📊',
  '📈',
  '🔑',
  '📷',
  '💡',
  '⭐️',
];

/** The icon and the name of a note. Both save by themselves. */
export default function NoteHeading({ note, editable, onSaved, onEnter }) {
  const [draft, setDraft] = useState(null);
  const field = useRef(null);
  const timer = useRef(undefined);
  const pending = useRef(null);
  const title = draft ?? note.title;
  const id = note.id;

  const save = useCallback(
    (change, keepalive) =>
      attempt(async () => {
        onSaved(await api(`notes/${id}`, { method: 'PATCH', body: change, keepalive }));
        return true;
      }),
    [id, onSaved],
  );
  const commit = useCallback(async () => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (next === null) return;
    pending.current = null;
    const saved = await save({ title: next }, true);
    // Somebody may have typed on while this was being saved.
    if (saved && pending.current === null) setDraft(null);
  }, [save]);
  useEffect(() => () => void commit(), [commit]);

  // A new note starts with the cursor in its name.
  useEffect(() => {
    if (editable && !note.title && !note.blocks.length) field.current?.focus({ preventScroll: true });
    // Only when the note is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <header className={cx('note-heading', note.icon && 'has-icon')}>
      {note.icon || editable ? (
        <IconPicker icon={note.icon} editable={editable} onPick={(icon) => save({ icon })} />
      ) : null}
      <h1>
        <span className="grow-text">
          {/* The hidden copy gives the field its height, so a long name wraps instead of scrolling. */}
          <span aria-hidden="true">{title || 'Untitled'} </span>
          <textarea
            ref={field}
            rows={1}
            maxLength={300}
            aria-label="Name of the note"
            placeholder="Untitled"
            readOnly={!editable}
            value={title}
            onChange={(e) => {
              const value = e.target.value.replace(/\n/g, ' ');
              setDraft(value);
              pending.current = value;
              clearTimeout(timer.current);
              timer.current = setTimeout(commit, 600);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              const atEnd = e.currentTarget.selectionStart === title.length;
              if (e.key === 'Enter' || (e.key === 'ArrowDown' && atEnd)) {
                e.preventDefault();
                void commit();
                onEnter();
              }
            }}
          />
        </span>
      </h1>
    </header>
  );
}

function IconPicker({ icon, editable, onPick }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const pick = (next) => {
    setOpen(false);
    void onPick(next);
  };
  const first = (text) => [...new Intl.Segmenter().segment(text.trim())][0]?.segment ?? '';
  return (
    <div
      ref={root}
      className="note-icon"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button
        type="button"
        className={icon ? 'shown' : 'add'}
        disabled={!editable}
        aria-label={icon ? 'Change the icon' : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icon || 'Add icon'}
      </button>
      {open ? (
        <div className="note-icon-list">
          <div className="grid-icons">
            {ICONS.map((i) => (
              <button key={i} type="button" aria-label={`Icon ${i}`} onClick={() => pick(i)}>
                {i}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const own = first(new FormData(e.currentTarget).get('own'));
              if (own) pick(own);
            }}
          >
            <input
              name="own"
              className="input"
              placeholder="Any other emoji"
              aria-label="Any other emoji"
              maxLength={16}
            />
            {icon ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick('')}>
                Remove
              </button>
            ) : null}
          </form>
        </div>
      ) : null}
    </div>
  );
}
