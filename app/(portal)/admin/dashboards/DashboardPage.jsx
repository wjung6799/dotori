'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import LiveDashboard from '@/components/workspace/dashboard/LiveDashboard';
import {
  ChevronLeft,
  Copy,
  Dots,
  History,
  LinkIcon,
  Pencil,
  Sparkle,
  Trash,
} from '@/components/workspace/icons';
import { attempt, Dialog, Menu, toast, useTabTitle } from '@/components/workspace/ui';
import AskAi from './AskAi';
import HistoryDialog from './HistoryDialog';
import Review from './Review';

export const authorOf = ({ by, via, with: app }) =>
  via === 'mcp' ? `${app || 'An AI'}${by ? `, for ${by}` : ''}` : by || 'Someone';

export default function DashboardPage({ id }) {
  const router = useRouter();
  const wantsReview = useSearchParams().get('review') === '1';
  const [dashboard, setDashboard] = useState(null);
  const [failed, setFailed] = useState('');
  const [open, setOpen] = useState(null); // 'rename', 'history' or 'ai'
  const [shown, setShown] = useState(0); // counts up when another version has gone live
  const load = useCallback(
    () => api(`dashboards/${id}`).then(setDashboard, (error) => setFailed(error.message)),
    [id],
  );
  useEffect(() => void load(), [load]);
  useTabTitle(dashboard?.name);

  if (failed)
    return (
      <>
        <Back />
        <p className="notice err">{failed}</p>
      </>
    );
  if (!dashboard) return <Back />;

  const { name, description, published, draft, trashed } = dashboard;
  const change = async (path, options, said) => {
    const next = await attempt(() => api(`dashboards/${id}${path}`, options));
    if (next) toast(said);
    return next;
  };
  const changedVersion = async (said) => {
    toast(said);
    window.history.replaceState(null, '', `/admin/dashboards/${id}`);
    await load();
    setShown((n) => n + 1);
  };

  if (trashed) {
    const restore = async () => {
      const next = await change('/restore', { method: 'POST' }, 'Restored.');
      if (next) await load();
    };
    return (
      <>
        <Back />
        <h1>{name}</h1>
        <div className="notice warn dash-note">
          <span>This dashboard is in the trash.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={restore}>
            Restore
          </button>
        </div>
      </>
    );
  }

  if (draft && (wantsReview || !published))
    return (
      <>
        <Back href={published ? `/admin/dashboards/${id}` : undefined}>{published ? name : undefined}</Back>
        <Review key={dashboard.revision} dashboard={dashboard} onDone={changedVersion} onStale={load} />
      </>
    );

  const items = [
    { label: 'Rename', icon: <Pencil size={15} />, onSelect: () => setOpen('rename') },
    {
      label: 'Duplicate',
      icon: <Copy size={15} />,
      onSelect: async () => {
        const made = await change('/duplicate', { method: 'POST' }, 'This is the copy.');
        if (made) router.push(`/admin/dashboards/${made.id}`);
      },
    },
    {
      label: 'Copy link',
      icon: <LinkIcon size={15} />,
      onSelect: () =>
        attempt(async () => {
          await navigator.clipboard.writeText(`${window.location.origin}/admin/dashboards/${id}`);
          toast('Link copied. It works for office accounts.');
        }),
    },
    { label: 'History', icon: <History size={15} />, onSelect: () => setOpen('history') },
    'line',
    {
      label: 'Move to trash',
      icon: <Trash size={15} />,
      danger: true,
      onSelect: async () => {
        const done = await attempt(() => api(`dashboards/${id}`, { method: 'DELETE' }));
        if (!done) return;
        router.push('/admin/dashboards');
        toast(`“${name}” is in the trash.`);
      },
    },
  ];
  return (
    <>
      <Back />
      <div className="page-head">
        <div>
          <h1>{name}</h1>
          {description ? <p className="lede">{description}</p> : null}
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen('ai')}>
            <Sparkle size={14} /> Change with AI
          </button>
          <Menu label="More" items={items}>
            <Dots />
          </Menu>
        </div>
      </div>
      {draft ? (
        <div className="notice info dash-note">
          <span>
            <Sparkle size={14} /> Suggested change by {authorOf(draft)}, {ago(draft.at)}: “{draft.summary}”
          </span>
          <Link href={`/admin/dashboards/${id}?review=1`} className="btn btn-primary btn-sm">
            Look at it
          </Link>
        </div>
      ) : null}
      <LiveDashboard key={shown} id={id} />

      <RenameDialog
        key={open === 'rename' ? 'open' : 'closed'}
        open={open === 'rename'}
        dashboard={dashboard}
        onClose={() => setOpen(null)}
        onSave={async (next) => {
          if (await change('', { method: 'PATCH', body: next }, 'Saved.')) {
            setOpen(null);
            await load();
          }
        }}
      />
      <Dialog open={open === 'ai'} onClose={() => setOpen(null)} title="Change with AI" size="md">
        <AskAi prompt={`In Dotori, change the dashboard “${name}” (id ${id}): `}>
          Say what should be different, for example “add the number of new students per month”. Start with:
        </AskAi>
      </Dialog>
      <HistoryDialog
        open={open === 'history'}
        dashboard={dashboard}
        onClose={() => setOpen(null)}
        onRestored={(said) => {
          setOpen(null);
          return changedVersion(said);
        }}
      />
    </>
  );
}

const Back = ({ href = '/admin/dashboards', children = 'Dashboards' }) => (
  <Link href={href} className="dash-back">
    <ChevronLeft size={14} /> {children}
  </Link>
);

function RenameDialog({ open, dashboard, onClose, onSave }) {
  const [name, setName] = useState(dashboard.name);
  const [description, setDescription] = useState(dashboard.description);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onSave({ name, description });
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} title="Rename" size="sm">
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="dash-name">Name</label>
          <input
            id="dash-name"
            maxLength={120}
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="dash-about">What it is for</label>
          <input
            id="dash-about"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          Save
        </button>
      </form>
    </Dialog>
  );
}
