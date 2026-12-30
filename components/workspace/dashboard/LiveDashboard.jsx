'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fill } from '@/lib/workspace/dashboard/show';
import { api } from '../api';
import { Refresh } from '../icons';
import { cx } from '../ui';
import { DashContext, idsBehind } from './context';
import Filters from './Filters';
import { dashboardNames } from './names';
import { Parts } from './parts';
import RecordsDialog from './RecordsDialog';

const STALE = 60_000;
const clock = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * One version of a dashboard on the records as they are now, with its filters and the records
 * behind every number. `show` is 'live', 'draft' or the id of a version; `marks` point out what a
 * draft changes; `still` is for looking only; `named` puts its name on top, for inside a note.
 */
export default function LiveDashboard({ id, show = 'live', marks, still = false, named = false }) {
  const [view, setView] = useState(null);
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(true);
  const [set, setSet] = useState({}); // what the person has changed the controls to
  const [asked, setAsked] = useState(null);
  const latest = useRef(null); // marks the newest request, whose answer is the one that counts
  const at = useRef(0);

  const load = useCallback(async () => {
    const turn = {};
    latest.current = turn;
    setBusy(true);
    const query = new URLSearchParams({ show });
    if (Object.keys(set).length) query.set('set', JSON.stringify(set));
    try {
      const next = await api(`dashboards/${id}/view?${query}`);
      if (turn !== latest.current) return; // a newer choice is on its way
      at.current = Date.now();
      dashboardNames.set(id, next.name);
      setView({ ...next, show, at: at.current });
      setFailed(null);
    } catch (error) {
      if (turn !== latest.current) return;
      setFailed(error);
    }
    setBusy(false);
  }, [id, show, set]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(
    () => () => {
      latest.current = null;
    },
    [],
  );

  // Somebody comes back to a page that was open for a while: show today's numbers.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && at.current && Date.now() - at.current > STALE)
        void load();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load]);

  const context = useMemo(() => {
    if (!view) return null;
    const { data } = view;
    return {
      data,
      marks: view.show === show ? marks : undefined,
      say: (text) => fill(text, data),
      open: still
        ? undefined
        : ({ data: name, rows, field, title }) => {
            const query = data.queries[name];
            const ids = idsBehind(query, rows, field);
            if (ids.length) setAsked({ source: query.source, ids, title });
          },
    };
  }, [view, show, marks, still]);
  const close = useCallback(() => setAsked(null), []);

  if (!view) {
    if (!failed) return <Waiting />;
    const { trashed } = failed.details ?? {};
    return failed.code === 'not_found' ? (
      <div className="notice dash-gone">
        {trashed ? 'This dashboard is in the trash. ' : failed.message}
        {trashed && named ? <Link href={`/admin/dashboards/${id}`}>Open it to restore it</Link> : null}
      </div>
    ) : (
      <div className="notice err dash-failed">
        <span>{failed.message}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
          Try again
        </button>
      </div>
    );
  }
  const { definition, data } = view;
  // A control shows what was chosen at once. The numbers follow when they arrive.
  const params = data.params.map((p) => (Object.hasOwn(set, p.name) ? { ...p, value: set[p.name] } : p));
  return (
    <div className="dash" aria-busy={busy}>
      {named ? (
        <Link href={`/admin/dashboards/${id}`} className="dash-name">
          {view.name}
        </Link>
      ) : null}
      <div className="dash-top">
        <Filters
          params={params}
          today={data.today}
          onChange={(more) => setSet((now) => ({ ...now, ...more }))}
        />
        <span className="when">
          {failed ? `Not updated: ${failed.message}` : `As of ${clock(view.at)}`}
          <button
            type="button"
            className="icon-btn small"
            aria-label="Update the numbers"
            title="Update the numbers"
            disabled={busy}
            onClick={load}
          >
            <Refresh size={14} />
          </button>
        </span>
      </div>
      <DashContext value={context}>
        <div className={cx('dash-parts', busy && 'busy')}>
          <Parts list={definition.layout} />
        </div>
      </DashContext>
      <RecordsDialog asked={asked} onClose={close} />
    </div>
  );
}

const Waiting = () => (
  <div className="dash-waiting" role="status" aria-label="Loading the dashboard">
    <div>
      <i />
      <i />
      <i />
    </div>
    <i className="tall" />
  </div>
);
