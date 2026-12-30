'use client';

import { useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import LiveDashboard from '@/components/workspace/dashboard/LiveDashboard';
import { ChevronLeft, Sparkle } from '@/components/workspace/icons';
import { attempt, cx, Dialog } from '@/components/workspace/ui';

export default function HistoryDialog({ open, dashboard, onClose, onRestored }) {
  return (
    <Dialog open={open} onClose={onClose} title="History" size="lg">
      {open ? <History dashboard={dashboard} onRestored={onRestored} /> : null}
    </Dialog>
  );
}

const nameOf = (v) => (v.version ? `Version ${v.version}` : 'Not used');

function who(v) {
  const maker = v.via === 'mcp' ? v.with || 'An AI' : v.by || 'Someone';
  if (!v.version) return `${maker}, discarded by ${v.discardedBy || 'someone'}`;
  return v.publishedBy && v.publishedBy !== maker ? `${maker}, published by ${v.publishedBy}` : maker;
}

function History({ dashboard, onRestored }) {
  const [versions, setVersions] = useState(null);
  const [failed, setFailed] = useState('');
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api(`dashboards/${dashboard.id}/versions`).then(
      ({ versions: list }) => {
        setVersions(list);
        // On a phone the list comes first and nothing is open yet.
        if (!window.matchMedia('(max-width: 900px)').matches)
          setChosen((list.find((v) => !v.live) ?? list[0])?.id ?? null);
      },
      (error) => setFailed(error.message),
    );
  }, [dashboard.id]);

  if (failed) return <p className="notice err">{failed}</p>;
  if (!versions) return <p className="muted">Loading…</p>;
  const version = versions.find((v) => v.id === chosen);
  const restore = async () => {
    setBusy(true);
    const next = await attempt(() =>
      api(`dashboards/${dashboard.id}/versions/${version.id}`, { method: 'POST' }),
    );
    setBusy(false);
    if (next) await onRestored('Restored. The version you replaced is still in the history.');
  };
  return (
    <div className={cx('dash-history', version && 'picked')}>
      <ol>
        {versions.map((v) => (
          <li key={v.id}>
            <button type="button" aria-current={v.id === chosen} onClick={() => setChosen(v.id)}>
              <span className="what">
                {v.via === 'mcp' ? <Sparkle size={13} /> : null}
                {v.summary || nameOf(v)}
              </span>
              <span className="who">
                {nameOf(v)}
                {v.live ? ' · live now' : ''}
              </span>
              <span className="who">
                {who(v)}, {ago(v.at)}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="dash-version">
        {version ? (
          <>
            <div className="bar">
              <button type="button" className="btn btn-ghost btn-sm back" onClick={() => setChosen(null)}>
                <ChevronLeft size={14} /> All versions
              </button>
              <span className="muted small">With today’s numbers</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || version.live}
                onClick={restore}
              >
                {version.live ? 'This is live now' : 'Restore this version'}
              </button>
            </div>
            <div className="preview">
              <LiveDashboard key={version.id} id={dashboard.id} show={version.id} still />
            </div>
          </>
        ) : (
          <p className="muted small">Choose a version to look at it.</p>
        )}
      </div>
    </div>
  );
}
