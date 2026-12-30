'use client';

import { useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import LiveDashboard from '@/components/workspace/dashboard/LiveDashboard';
import { Sparkle } from '@/components/workspace/icons';
import { cx, toast } from '@/components/workspace/ui';
import { authorOf } from './DashboardPage';

/** A draft beside what is live, both on today's records, and the decision about it. */
export default function Review({ dashboard, onDone, onStale }) {
  const { id, name, published, revision } = dashboard;
  const [review, setReview] = useState(null);
  const [side, setSide] = useState('draft');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    api(`dashboards/${id}/draft`).then(
      (next) => {
        if (gone) return;
        // Only what is on the screen may be published, and that is this revision.
        if (next.revision === revision) setReview(next);
        else void onStale();
      },
      () => !gone && void onStale(),
    );
    return () => {
      gone = true;
    };
  }, [id, revision, onStale]);

  const decide = async (options, said) => {
    setBusy(true);
    try {
      await api(`dashboards/${id}/draft${options.query ?? ''}`, options);
      await onDone(said);
    } catch (error) {
      toast(error.message, { tone: 'err' });
      if (['version_conflict', 'not_found'].includes(error.code)) await onStale();
    }
    setBusy(false);
  };
  const { draft } = dashboard;
  const changes = review?.changes;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="dash-by">
            <Sparkle size={13} /> {published ? 'Suggested change' : 'New dashboard'} by {authorOf(draft)},{' '}
            {ago(draft.at)}
          </p>
          <h1>{name}</h1>
          <p className="lede">{draft.summary}</p>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() =>
              decide(
                { method: 'DELETE', query: `?revision=${revision}` },
                published ? 'Not used. It is still in the history.' : 'Moved to the trash.',
              )
            }
          >
            Discard
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !review}
            onClick={() =>
              decide({ method: 'POST', body: { revision } }, 'Published. The whole office sees it now.')
            }
          >
            Publish
          </button>
        </div>
      </div>
      {changes ? <Changes changes={changes} /> : null}
      {published ? (
        <div className="dash-sides" role="group" aria-label="Which one to look at">
          {[
            ['draft', 'With the change'],
            ['live', 'As it is now'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={side === key}
              className={cx(side === key && 'on')}
              onClick={() => setSide(key)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <p className="notice info">
          This is a preview with today’s numbers. Check a few of them before the office relies on it.
        </p>
      )}
      <LiveDashboard id={id} show={side} marks={side === 'draft' ? changes?.marks : undefined} />
    </>
  );
}

function Changes({ changes }) {
  const { added, changed, removed, moved } = changes;
  const lines = [
    ['New', added],
    ['Changed', changed],
    ['Removed', removed],
  ].filter(([, names]) => names.length);
  if (!lines.length)
    return (
      <p className="dash-changes">
        {moved
          ? 'Only the order is different.'
          : 'It shows the same as now. Only settings behind it changed.'}
      </p>
    );
  return (
    <dl className="dash-changes">
      {lines.map(([what, names]) => (
        <div key={what}>
          <dt>{what}</dt>
          <dd>{names.join(' · ')}</dd>
        </div>
      ))}
    </dl>
  );
}
