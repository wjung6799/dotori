'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Close } from '@/components/workspace/icons';
import { useTabTitle } from '@/components/workspace/ui';
import { RowPanel, TablePanel, TableView } from '@/app/(studio)/admin/website/panels/TableView';
import { SiteProvider, useSite } from '@/app/(studio)/admin/website/useSite';
import { useDesk } from '../../../desk/useDesk';

const PANELS = { row: ['Row', RowPanel], table: ['Columns', TablePanel] };
const CLOSED = { kind: 'page' };

export default function TablePage({ id, initial }) {
  return (
    <SiteProvider initial={initial}>
      <Screen id={id} />
    </SiteProvider>
  );
}

function Screen({ id }) {
  const { site, saving, panel, show } = useSite();
  const { refresh } = useDesk();
  const router = useRouter();
  const name = site.draft.tables.find((t) => t.id === id)?.name;
  useTabTitle(name || 'Table');

  // The sidebar shows its name too.
  const known = useRef(name);
  useEffect(() => {
    if (known.current === name) return;
    known.current = name;
    void refresh();
  }, [name, refresh]);
  // What shows the table on a page is changed in the website editor.
  useEffect(() => {
    if (panel.kind === 'list') router.push(`/admin/website?list=${encodeURIComponent(panel.id)}`);
  }, [panel, router]);
  // The panel covers the page on a phone, so Escape and going back to the table must be easy.
  const [title, Panel] = PANELS[panel.kind] ?? [];
  useEffect(() => {
    if (!title) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], .ws-menu'))
        show(CLOSED);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [title, show]);

  if (!name)
    return (
      <div className="ws office">
        <h1>This table is gone</h1>
        <p className="muted">
          Somebody removed it. The <Link href="/admin/website">website editor</Link> can bring back an earlier
          version under “Releases and history”.
        </p>
      </div>
    );
  const { changes } = site;
  return (
    <>
      {changes ? (
        <p className="desk-publish">
          <span>
            {changes === 1 ? '1 change' : `${changes} changes`} to the website{' '}
            {changes === 1 ? 'waits' : 'wait'} to be published. Visitors do not see{' '}
            {changes === 1 ? 'it' : 'them'} yet.
          </span>
          <Link href="/admin/website" className="btn btn-ghost btn-sm">
            Look and publish
          </Link>
        </p>
      ) : null}
      <div className="ws desk-table">
        <TableView id={id} row={panel.kind === 'row' ? panel.id : undefined} Title="h1" />
        {Panel ? (
          <aside aria-label={title}>
            <header>
              <h2>{title}</h2>
              <span role="status" className="st-state">
                {saving === 'saving' ? 'Saving…' : saving === 'failed' ? 'Last change not saved' : ''}
              </span>
              <button
                type="button"
                className="icon-btn small"
                aria-label="Close"
                onClick={() => show(CLOSED)}
              >
                <Close />
              </button>
            </header>
            <div key={`${panel.kind}:${panel.id}`}>
              <Panel {...panel} />
            </div>
          </aside>
        ) : null}
      </div>
    </>
  );
}
