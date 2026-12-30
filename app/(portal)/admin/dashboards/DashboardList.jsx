'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { Plus, Sparkle, Trash } from '@/components/workspace/icons';
import { attempt, Dialog } from '@/components/workspace/ui';
import AskAi from './AskAi';
import TrashDialog from './TrashDialog';

export default function DashboardList() {
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState('');
  const [open, setOpen] = useState(null); // 'new' or 'trash'
  const load = useCallback(
    () =>
      api('dashboards').then(setFound, (error) => {
        setFailed(error.message);
      }),
    [],
  );
  useEffect(() => void load(), [load]);

  const { dashboards = [], readyMade = [] } = found ?? {};
  const unused = readyMade.filter((r) => !dashboards.some((d) => d.name === r.name));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboards</h1>
          <p className="lede">The school’s numbers, taken from the records each time you look.</p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-ghost" onClick={() => setOpen('trash')}>
            <Trash size={15} /> Trash
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>
            <Plus size={15} /> New dashboard
          </button>
        </div>
      </div>
      {failed ? <p className="notice err">{failed}</p> : null}
      {!found && !failed ? <p className="muted">Loading…</p> : null}

      {dashboards.length ? (
        <ul className="dash-list">
          {dashboards.map((d) => (
            <li key={d.id}>
              <Link href={`/admin/dashboards/${d.id}`} className="card">
                <b>{d.name}</b>
                {d.description ? <span className="about">{d.description}</span> : null}
                <span className="foot">
                  {!d.published ? <span className="pill mute">Not published yet</span> : null}
                  {d.draft ? (
                    <span className="pill info">
                      <Sparkle size={11} /> {d.published ? 'A change is waiting' : 'Waiting for a look'}
                    </span>
                  ) : (
                    <span className="muted small">
                      Changed {ago(d.updatedAt)}
                      {d.updatedBy ? ` by ${d.updatedBy}` : ''}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {found && !dashboards.length ? (
        <section className="dash-start">
          <h2>Start with one of these</h2>
          <ReadyMade list={readyMade} />
          <h2>Or have one made</h2>
          <NewWithAi />
        </section>
      ) : null}

      <Dialog open={open === 'new'} onClose={() => setOpen(null)} title="New dashboard" size="md">
        <div className="dash-new">
          {unused.length ? (
            <>
              <h3>Ready-made</h3>
              <ReadyMade list={unused} />
            </>
          ) : null}
          <h3>Made for you by an AI app</h3>
          <NewWithAi />
        </div>
      </Dialog>
      <TrashDialog open={open === 'trash'} onClose={() => setOpen(null)} />
    </>
  );
}

const NewWithAi = () => (
  <AskAi prompt="Make a dashboard in Dotori that shows how many students each class had in the last three terms.">
    Tell Claude what you want to know, in your own words. For example:
  </AskAi>
);

function ReadyMade({ list }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const add = async (id) => {
    setBusy(id);
    const made = await attempt(() => api('dashboards', { method: 'POST', body: { readyMade: id } }));
    if (made) router.push(`/admin/dashboards/${made.id}`);
    else setBusy(null);
  };
  return (
    <ul className="dash-ready">
      {list.map((r) => (
        <li key={r.id}>
          <span>
            <b>{r.name}</b>
            <small>{r.about}</small>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Add ${r.name}`}
            disabled={busy !== null}
            onClick={() => add(r.id)}
          >
            {busy === r.id ? 'Adding…' : 'Add'}
          </button>
        </li>
      ))}
    </ul>
  );
}
