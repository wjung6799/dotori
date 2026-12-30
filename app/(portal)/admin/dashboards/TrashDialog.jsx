'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { attempt, Dialog, toast, useSure } from '@/components/workspace/ui';

export default function TrashDialog({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title="Trash" size="md">
      {open ? <TrashList /> : null}
    </Dialog>
  );
}

function TrashList() {
  const router = useRouter();
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState('');
  const [sure, setSure] = useSure(); // the one whose "Delete" was pressed once
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api('dashboards/trash').then(
        (data) => setFound(data.dashboards),
        (error) => setFailed(error.message),
      ),
    [],
  );
  useEffect(() => void load(), [load]);

  const restore = async (d) => {
    setBusy(true);
    const done = await attempt(() => api(`dashboards/${d.id}/restore`, { method: 'POST' }));
    if (done) router.push(`/admin/dashboards/${d.id}`);
    else setBusy(false);
  };
  const remove = async (d) => {
    if (sure !== d.id) {
      setSure(d.id);
      return;
    }
    setBusy(true);
    await attempt(async () => {
      await api(`dashboards/${d.id}?forever=1`, { method: 'DELETE' });
      toast('Deleted for good.');
      await load();
    });
    setBusy(false);
    setSure(null);
  };

  if (failed) return <p className="notice err">{failed}</p>;
  if (!found) return <p className="muted">Loading…</p>;
  if (!found.length) return <p className="muted">The trash is empty.</p>;
  return (
    <ul className="dash-ready">
      {found.map((d) => (
        <li key={d.id}>
          <span>
            <b>{d.name}</b>
            <small>
              {d.trashedBy || 'Someone'}, {ago(d.trashedAt)}
            </small>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => restore(d)}>
            Restore
          </button>
          <button
            type="button"
            className={sure === d.id ? 'btn btn-sm danger sure' : 'btn btn-sm danger'}
            disabled={busy}
            onClick={() => remove(d)}
          >
            {sure === d.id ? 'Delete for good?' : 'Delete'}
          </button>
        </li>
      ))}
    </ul>
  );
}
