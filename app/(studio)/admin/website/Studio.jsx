'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { ChevronLeft, Close, Dots, Page, Pencil, Refresh, Sparkle, Wide } from '@/components/workspace/icons';
import { attempt, cx, Dialog, Menu, toast } from '@/components/workspace/ui';
import { SITE_BLOCKS } from '@/lib/website/blocks';
import { encodePath } from '@/lib/website/model';
import Contents from './Contents';
import Frame from './Frame';
import FormPanel from './panels/FormPanel';
import { FilesView, InquiriesView, ReleasesPanel } from './panels/Inside';
import ListPanel from './panels/ListPanel';
import { DesignPanel, MenuPanel, PopupPanel, SettingsPanel } from './panels/LookPanels';
import { BlockPanel, PagePanel } from './panels/PagePanel';
import { RowPanel, TablePanel, TableView } from './panels/TableView';
import { SiteProvider, useOpenPage, useSite } from './useSite';

const TITLES = {
  page: 'Page',
  list: 'List',
  table: 'Table',
  row: 'Row',
  form: 'Form',
  design: 'Design',
  menu: 'Header and footer',
  popup: 'Popup',
  releases: 'Releases and history',
  settings: 'Settings',
  files: 'Photos and documents',
  inquiries: 'Inquiries',
};
const PANELS = {
  page: PagePanel,
  block: BlockPanel,
  list: ListPanel,
  table: TablePanel,
  row: RowPanel,
  form: FormPanel,
  design: DesignPanel,
  menu: MenuPanel,
  popup: PopupPanel,
  releases: ReleasesPanel,
  settings: SettingsPanel,
};
const PREVIEW = '/admin/website/preview';
const at = (path) => (path === '/' ? '' : encodePath(path));

export default function Studio({ initial, start }) {
  return (
    <SiteProvider initial={initial} start={start}>
      <Screen />
    </SiteProvider>
  );
}

function Screen() {
  const { site, saving, path, go, panel, show, drawn } = useSite();
  const open = useOpenPage();
  const router = useRouter();
  const [device, setDevice] = useState('desktop');
  const [mode, setMode] = useState('edit');
  // On a phone one of the three parts is on the screen at a time.
  const [tab, setTab] = useState('page');
  const [asking, setAsking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [small, setSmall] = useState(false);
  const frame = useRef(null);
  const block = panel.kind === 'block' ? panel.id : null;
  const src = `${PREVIEW}/draft${at(path)}${mode === 'edit' ? '?edit=1' : ''}`;
  // A page that is still loading does not hear that it should draw itself again. It is told once it is there.
  const missed = useRef(false);
  const tell = (message) =>
    frame.current?.contentWindow?.postMessage({ to: 'site-preview', ...message }, location.origin);

  useEffect(() => {
    const narrow = matchMedia('(max-width: 860px)');
    const set = () => setSmall(narrow.matches);
    set();
    narrow.addEventListener('change', set);
    return () => narrow.removeEventListener('change', set);
  }, []);
  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.from !== 'site-preview') return;
      const message = event.data;
      if (message.type === 'at') {
        if (missed.current) tell({ type: 'refresh' });
        missed.current = false;
        tell({ type: 'mark', block });
      }
      if (message.type === 'open') {
        go(message.path);
        show({ kind: 'page' });
      }
      if (message.type === 'select') {
        show(message.block ? { kind: 'block', id: message.block } : { kind: message.area ? 'menu' : 'page' });
        if (message.block) setTab('panel');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [go, show, block]);
  useEffect(() => {
    missed.current = false;
  }, [src]);
  useEffect(() => {
    missed.current = true;
    tell({ type: 'refresh' });
  }, [drawn]);
  useEffect(() => tell({ type: 'mark', block }), [block]);

  const review = async () => {
    setPreparing(true);
    await attempt(async () => {
      const { id } = await api('website/releases', { method: 'POST', body: {} });
      router.push(`/admin/website/review/${id}`);
    });
    setPreparing(false);
  };

  const { changes, waiting } = site;
  const blocks = [
    ...site.draft.pages.map((p) => p.blocks),
    ...site.draft.lists.map((l) => l.template),
  ].flat();
  const title =
    panel.kind === 'block'
      ? (SITE_BLOCKS[blocks.find((b) => b.id === block)?.type]?.label ?? 'Section')
      : panel.kind === 'page' && open?.kind === 'list'
        ? 'Page of one row'
        : TITLES[panel.kind];
  const Panel = PANELS[panel.kind];
  const inside =
    panel.kind === 'table' ? (
      <TableView id={panel.id} />
    ) : panel.kind === 'row' ? (
      <TableView id={panel.table} row={panel.id} />
    ) : panel.kind === 'files' ? (
      <FilesView />
    ) : panel.kind === 'inquiries' ? (
      <InquiriesView />
    ) : null;
  const compare = mode === 'compare' && !small;
  return (
    <div className="studio" data-tab={tab}>
      <header className="st-top">
        <Link
          href="/admin/office"
          className="icon-btn"
          aria-label="Back to the console"
          title="Back to the console"
        >
          <ChevronLeft />
        </Link>
        <h1>{site.draft.name}</h1>
        <span className={cx('pill', site.on ? 'ok' : 'mute')}>
          {site.on ? 'Live' : site.live ? 'Switched off' : 'Not published'}
        </span>
        <span role="status" className={cx('st-state', saving === 'failed' && 'bad')}>
          {saving === 'saving' ? 'Saving…' : saving === 'failed' ? 'Last change not saved' : 'Draft saved'}
        </span>
        <span className="grow" />
        <div role="group" aria-label="What to look at" className="st-toggle">
          {[
            ['edit', 'Edit'],
            ['visitor', 'As a visitor'],
            ['compare', 'Beside the live one'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={value === 'compare' && !site.live}
              onClick={() => {
                setMode(value);
                if (inside) show({ kind: 'page' });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Screen size" className="st-toggle">
          {[
            ['desktop', 'Computer'],
            ['mobile', 'Phone'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={device === value}
              onClick={() => setDevice(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm st-ask" onClick={() => setAsking(true)}>
          <Sparkle size={14} /> Ask your AI
        </button>
        <Menu
          label="More for the website"
          items={[
            { label: 'Ask your AI', icon: <Sparkle size={15} />, onSelect: () => setAsking(true) },
            {
              label: 'Open the preview',
              icon: <Page size={15} />,
              onSelect: () => window.open(`${PREVIEW}/draft${at(path)}`, '_blank'),
            },
            site.on && {
              label: 'Open the live website',
              icon: <Wide size={15} />,
              onSelect: () => window.open(at(path) || '/', '_blank'),
            },
            {
              label: 'Load the preview again',
              icon: <Refresh size={15} />,
              onSelect: () => frame.current?.contentWindow?.location.reload(),
            },
            small && {
              label: mode === 'visitor' ? 'Edit' : 'As a visitor',
              icon: <Pencil size={15} />,
              onSelect: () => setMode(mode === 'visitor' ? 'edit' : 'visitor'),
            },
          ]}
        >
          <Dots />
        </Menu>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={preparing || saving === 'saving' || changes === 0}
          onClick={() => void review()}
        >
          {changes ? `Review ${changes} ${changes === 1 ? 'change' : 'changes'}` : 'Up to date'}
        </button>
      </header>
      {waiting && waiting.with && (
        <Link className="st-waiting" href={`/admin/website/review/${waiting.id}`}>
          <Sparkle size={14} /> {waiting.with} asks to publish its changes. Look at them
        </Link>
      )}
      <div className="st-body">
        <aside aria-label="Contents">
          <Contents
            onPick={(next) =>
              setTab(small && !['files', 'inquiries', 'table'].includes(next.kind) ? 'panel' : 'page')
            }
          />
        </aside>
        <main>
          {inside}
          <div className={cx('st-stage', compare && 'two')} hidden={Boolean(inside)}>
            {compare && (
              <figure>
                <figcaption>Live now</figcaption>
                <Frame src={`${PREVIEW}/live${at(path)}`} device={device} title="Live website" />
              </figure>
            )}
            <figure>
              {compare && <figcaption>Draft</figcaption>}
              <Frame src={src} device={small ? 'mobile' : device} title="Website preview" frame={frame} />
            </figure>
          </div>
          {site.problems.length > 0 && !inside && <Problems />}
        </main>
        {Panel && mode === 'edit' && (
          <aside aria-label={title} className="st-panel">
            <header>
              <h2>{title}</h2>
              {panel.kind !== 'page' && (
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label="Close"
                  onClick={() =>
                    show(panel.kind === 'row' ? { kind: 'table', id: panel.table } : { kind: 'page' })
                  }
                >
                  <Close />
                </button>
              )}
            </header>
            <div key={`${panel.kind}:${panel.id ?? ''}`}>
              <Panel {...panel} />
            </div>
          </aside>
        )}
      </div>
      <nav aria-label="Editor" className="st-tabs">
        {[
          ['contents', 'Contents'],
          ['page', panel.kind === 'row' ? 'Table' : inside ? title : 'Preview'],
          ['panel', Panel ? title : 'Page'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value ? 'true' : undefined}
            onClick={() => {
              setTab(value);
              if (value === 'panel') setMode('edit');
              if (value === 'panel' && !Panel) show({ kind: 'page' });
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <AskAi open={asking} onClose={() => setAsking(false)} page={open} path={path} />
    </div>
  );
}

/** What keeps the website from being published, or deserves a look first. */
function Problems() {
  const { site, show, go } = useSite();
  const { problems, draft } = site;
  const visit = (where) => {
    const page = draft.pages.find((p) => p.id === where || p.blocks.some((b) => b.id === where));
    if (page) go(page.path);
    for (const [kind, all] of [
      ['list', draft.lists],
      ['form', draft.forms],
      ['table', draft.tables],
    ])
      if (all.some((x) => x.id === where)) return show({ kind, id: where });
    if (where?.startsWith('sk_')) return show({ kind: 'block', id: where });
    return page && show({ kind: 'page' });
  };
  return (
    <details className="st-problems">
      <summary>
        {problems.some((p) => p.level === 'stop')
          ? 'Something keeps this from being published'
          : `${problems.length} ${problems.length === 1 ? 'thing' : 'things'} to check before publishing`}
      </summary>
      <ul>
        {problems.map((p, i) => (
          <li key={i}>
            <button type="button" className={cx(p.level === 'stop' && 'bad')} onClick={() => visit(p.where)}>
              {p.message}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

const IDEAS = [
  'Change the popup: registration for Spring Quarter opens March 22.',
  'Add a row to the Summer camp sessions table, and show it on the Summer Camp page.',
  'Write a short blog post about what we did in class this week, in English.',
  'Translate this page into Korean and link the two.',
];

/** Hands the request over to the AI app the person already uses. */
function AskAi({ open, onClose, page, path }) {
  const [wish, setWish] = useState('');
  const text = [
    'Using the Dotori connector, change the school website:',
    ...(page ? [`- I am looking at “${page.title}” (${path})`] : []),
    '',
    wish.trim() || 'What I want: ',
    '',
    'Read website_guide and get_website first. Change only what I asked for and keep the rest. When you are done, show me what changed and ask to publish. I look at it in Dotori and publish it myself.',
  ].join('\n');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ask your AI to change the website"
      footer={
        <>
          <Link href="/admin/connections" className="btn btn-ghost">
            Connect an AI app
          </Link>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              attempt(async () => {
                await navigator.clipboard.writeText(text);
                toast('Copied. Paste it into ChatGPT or Claude.');
              })
            }
          >
            Copy this text
          </button>
        </>
      }
    >
      <div className="st-stack">
        <p className="st-help">
          ChatGPT or Claude can change the draft directly once it is connected. Visitors see nothing of it
          until one of you publishes.
        </p>
        <label className="st-field">
          What should it do?
          <textarea className="st-input" rows={3} value={wish} onChange={(e) => setWish(e.target.value)} />
        </label>
        <div className="st-ideas">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" onClick={() => setWish(idea)}>
              {idea}
            </button>
          ))}
        </div>
        <pre>{text}</pre>
      </div>
    </Dialog>
  );
}
