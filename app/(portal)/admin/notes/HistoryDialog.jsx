'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { ChevronLeft, Sparkle } from '@/components/workspace/icons';
import { attempt, cx, Dialog, toast } from '@/components/workspace/ui';

const ReadOnlyDoc = dynamic(() => import('./ReadOnlyDoc'), { ssr: false });

/** `start` picks the version shown first: 'latest' to see what was just changed, else the one before. */
export default function HistoryDialog({ note, open, start, onClose, onRestored }) {
  return (
    <Dialog open={open} onClose={onClose} title="History" size="lg">
      {open ? <History note={note} start={start} onClose={onClose} onRestored={onRestored} /> : null}
    </Dialog>
  );
}

function History({ note, start, onClose, onRestored }) {
  const [versions, setVersions] = useState(null);
  const [failed, setFailed] = useState('');
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api(`notes/${note.id}/versions`).then(
      ({ versions: list }) => {
        setVersions(list);
        // On a phone the list comes first and nothing is open yet.
        if (window.matchMedia('(max-width: 900px)').matches && start !== 'latest') return;
        const first = start === 'latest' ? list[0] : (list.find((v) => !v.now) ?? list[0]);
        setChosen(first?.id ?? null);
      },
      (error) => setFailed(error.message),
    );
  }, [note.id, start]);

  if (failed) return <p className="notice err">{failed}</p>;
  if (!versions) return <p className="muted">Loading…</p>;
  if (!versions.length)
    return <p className="muted">Nothing here yet. Earlier versions appear after the first changes.</p>;

  const version = versions.find((v) => v.id === chosen);
  const restore = async () => {
    setBusy(true);
    const next = await attempt(() => api(`notes/${note.id}/versions/${version.id}`, { method: 'POST' }));
    setBusy(false);
    if (!next) return;
    onRestored(next);
    toast('Restored. The version you replaced is still in the history.');
    onClose();
  };
  return (
    <div className={cx('note-history', version && 'picked')}>
      <ol>
        {versions.map((v) => (
          <li key={v.id}>
            <button type="button" aria-current={v.id === chosen} onClick={() => setChosen(v.id)}>
              <span className="what">
                {v.via === 'mcp' ? <Sparkle size={13} /> : null}
                {v.summary || 'Edited'}
              </span>
              <span className="who">
                {v.via === 'mcp' ? v.with || 'An AI' : v.by || 'Someone'}, {ago(v.at)}
                {v.now ? ' · now' : ''}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="note-version">
        {version ? (
          <>
            <div className="bar">
              <button type="button" className="btn btn-ghost btn-sm back" onClick={() => setChosen(null)}>
                <ChevronLeft size={14} /> All versions
              </button>
              <span className="muted small when">
                {new Date(version.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || version.now || note.trashed}
                onClick={restore}
              >
                {version.now ? 'This is the note now' : 'Restore this version'}
              </button>
            </div>
            <Preview key={version.id} noteId={note.id} versionId={version.id} />
          </>
        ) : (
          <p className="muted small">Choose a version to look at it.</p>
        )}
      </div>
    </div>
  );
}

const count = (n, word) => `${n} ${word}`;

function Preview({ noteId, versionId }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let gone = false;
    api(`notes/${noteId}/versions/${versionId}`).then(
      (next) => !gone && setData(next),
      (error) => !gone && setFailed(error.message),
    );
    return () => {
      gone = true;
    };
  }, [noteId, versionId]);
  const marks = useMemo(
    () =>
      new Map([
        ...(data?.changes?.changed ?? []).map((id) => [id, 'changed']),
        ...(data?.changes?.added ?? []).map((id) => [id, 'added']),
      ]),
    [data],
  );
  if (failed) return <p className="notice err">{failed}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const { changes } = data;
  const said = changes && [
    changes.added.length && count(changes.added.length, 'added'),
    changes.changed.length && count(changes.changed.length, 'changed'),
    changes.removed && count(changes.removed, 'removed'),
  ];
  return (
    <div className="note-version-body">
      {changes ? (
        <p className="note-changes">
          {said.some(Boolean)
            ? `Compared with the version before: ${said.filter(Boolean).join(', ')}.`
            : 'The text is the same as in the version before.'}
        </p>
      ) : null}
      <h3>
        {data.icon ? <span aria-hidden="true">{data.icon} </span> : null}
        {data.title || 'Untitled'}
      </h3>
      {data.blocks.length ? (
        <ReadOnlyDoc blocks={data.blocks} marks={marks} />
      ) : (
        <p className="muted">No text.</p>
      )}
    </div>
  );
}
