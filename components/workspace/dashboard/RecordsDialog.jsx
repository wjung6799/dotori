'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { titled } from '@/lib/workspace/dashboard/show';
import { api } from '../api';
import { Dialog } from '../ui';
import DataTable, { Value } from './DataTable';

/** The records a number was made from. `asked` is { source, ids, title }, or null when closed. */
export default function RecordsDialog({ asked, onClose }) {
  if (!asked) return null;
  // Outside of everything else, so that a note's editor does not take the keys pressed in here.
  return createPortal(
    <Dialog
      open
      onClose={onClose}
      title={asked.title || 'Records'}
      size={asked.ids.length === 1 ? 'sm' : 'lg'}
    >
      <Records asked={asked} />
    </Dialog>,
    document.body,
  );
}

function Records({ asked }) {
  const { source, ids } = asked;
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    api('dashboards/records', { method: 'POST', body: { source, ids }, signal: stop.signal }).then(
      setFound,
      (error) => !stop.signal.aborted && setFailed(error.message),
    );
    return () => stop.abort();
  }, [source, ids]);
  const about = useCallback((field) => found?.columns.find((c) => c.name === field), [found]);
  if (failed) return <p className="notice err">{failed}</p>;
  if (!found) return <p className="muted">Loading…</p>;
  const { name, page, columns, rows, total } = found;
  if (!rows.length) return <p className="muted">These records do not exist any more.</p>;
  return (
    <div className="dash-records">
      {ids.length === 1 ? (
        <dl>
          {columns.map((c) => (
            <div key={c.name}>
              <dt>{titled(c.name)}</dt>
              <dd>
                <Value value={rows[0][c.name]} column={c} />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <>
          <p className="muted small">
            {total} {name.toLowerCase()}
          </p>
          <DataTable
            rows={rows}
            columns={columns.map((c) => ({ field: c.name, label: titled(c.name) }))}
            about={about}
            limit={50}
            total={total}
          />
        </>
      )}
      <p className="small">
        To change something, go to <Link href={page.href}>{page.name}</Link>.
      </p>
    </div>
  );
}
