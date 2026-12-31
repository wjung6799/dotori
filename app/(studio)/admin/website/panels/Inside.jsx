'use client';

// What takes the place of the page in the middle: the answers families sent, and all files. And the
// releases, beside the page.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ago, api } from '@/components/workspace/api';
import { FileUp, Page } from '@/components/workspace/icons';
import { attempt, cx, useSure } from '@/components/workspace/ui';
import { act, Heading, TextInput, thumbOf, uploadWebsiteFile } from '../fields';
import { useSite } from '../useSite';

/** Reads something from the server, again whenever `again` changes. */
function useRead(path, again) {
  const [data, setData] = useState(null);
  const load = useCallback(() => attempt(async () => setData(await api(path))), [path]);
  useEffect(() => void load(), [load, again]);
  return [data, load];
}

export function InquiriesView() {
  const { inquiries, setInquiries } = useSite();
  return <Inquiries waiting={inquiries} onWaiting={setInquiries} />;
}

/** `onWaiting` hears how the number of open ones changes. Needs no website around it. */
export function Inquiries({ waiting, onWaiting, Title = 'h2' }) {
  const [found, load] = useRead('website/inquiries', waiting);
  const [all, setAll] = useState(false);
  const [sure, setSure] = useSure();
  if (!found) return <p className="st-empty">Loading…</p>;
  const shown = found.filter((i) => all || !i.doneAt);
  const mark = async (i) => {
    const done = await act(() =>
      api(`website/inquiries/${i.id}`, { method: 'PATCH', body: { done: !i.doneAt } }),
    );
    if (done) onWaiting((n) => Math.max(0, n + (i.doneAt ? 1 : -1)));
    void load();
  };
  return (
    <div className="st-table">
      <header>
        <div>
          <Title>Inquiries</Title>
          <p className="st-help">
            What families sent through the forms of the website. AI apps cannot see any of it.
          </p>
        </div>
        <label className="st-check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show finished
          ones
        </label>
      </header>
      {!shown.length && (
        <p className="st-empty">{found.length ? 'Everything here is done.' : 'Nothing has come in yet.'}</p>
      )}
      <ul className="st-inquiries">
        {shown.map((i) => (
          <li key={i.id} className={cx('card', i.doneAt && 'off')}>
            <div className="st-line">
              <strong className="grow">{i.form}</strong>
              <small>{ago(i.at)}</small>
            </div>
            <dl>
              {i.answers.map((a) => (
                <div key={a.label}>
                  <dt>{a.label}</dt>
                  <dd>{a.as === 'email' ? <a href={`mailto:${a.value}`}>{a.value}</a> : a.value}</dd>
                </div>
              ))}
            </dl>
            {i.kind !== 'waitlist' && !i.emailed && (
              <p className="notice warn">
                The email about this could not be sent. The family was told to write to you.
              </p>
            )}
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void mark(i)}>
                {i.doneAt ? `Done by ${i.doneBy}. Open again` : 'Mark as done'}
              </button>
              <button
                type="button"
                className={`btn danger btn-sm${sure === i.id ? ' sure' : ''}`}
                onClick={() => {
                  if (sure !== i.id) return setSure(i.id);
                  setSure(null);
                  return void act(() => api(`website/inquiries/${i.id}`, { method: 'DELETE' })).then(
                    (done) => {
                      if (done && !i.doneAt) onWaiting((n) => Math.max(0, n - 1));
                      void load();
                    },
                  );
                }}
              >
                {sure === i.id ? 'Press again to delete' : 'Delete'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FilesView() {
  const { site, change } = useSite();
  const [files, load] = useRead('website/files');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useSure();
  const input = useRef(null);
  const upload = async (chosen) => {
    setBusy(true);
    await attempt(async () => {
      for (const file of chosen) await uploadWebsiteFile(file);
    });
    setBusy(false);
    void load();
  };
  return (
    <div className="st-table">
      <header>
        <div>
          <h2>Photos and documents</h2>
          <p className="st-help">
            Anyone with its address can open a file uploaded here, even before it is on a page. Photos lose
            the place and camera details they carry.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => input.current.click()}
        >
          <FileUp size={15} /> {busy ? 'Uploading…' : 'Upload'}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept="image/*,application/pdf"
          onChange={(e) => {
            void upload([...e.target.files]);
            e.target.value = '';
          }}
        />
      </header>
      {!files && <p className="st-empty">Loading…</p>}
      <ul className="st-files">
        {(files ?? []).map((f) => (
          <li key={f.id} className="card">
            <a href={f.url} target="_blank" rel="noreferrer" title={`Open ${f.name}`}>
              {f.mime === 'application/pdf' ? (
                <Page size={40} />
              ) : (
                <img src={thumbOf(f)} alt="" loading="lazy" />
              )}
            </a>
            <strong title={f.name}>{f.name}</strong>
            <TextInput
              hideLabel
              label={`What ${f.name} shows`}
              placeholder={f.mime === 'application/pdf' ? 'Name visitors see' : 'What it shows'}
              value={site.draft.alts[f.id]}
              onChange={(text) => void change([{ op: 'alt.set', fileId: f.id, text }])}
            />
            {f.at && (
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  if (sure !== f.id) return setSure(f.id);
                  setSure(null);
                  return void act(() => api(`website/files/${f.id}`, { method: 'DELETE' }), 'Deleted.').then(
                    load,
                  );
                }}
              >
                {sure === f.id ? 'Press again to delete' : 'Delete'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATUS = { live: 'Visitors see this', past: 'Earlier', review: 'Waiting for you' };
const byWhom = ({ by, via, with: app }) => (via === 'mcp' || app ? `${app || 'An AI app'}, for ${by}` : by);

export function ReleasesPanel() {
  const { site, read, redraw } = useSite();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [releases, loadReleases] = useRead('website/releases', site.version);
  const [versions, loadVersions] = useRead('website/versions', site.version);
  const bring = async (body, said) => {
    setBusy(true);
    await act(async () => {
      await api('website/versions', { method: 'POST', body });
      await read();
      redraw();
      await Promise.all([loadReleases(), loadVersions()]);
    }, said);
    setBusy(false);
  };
  const back = async (number) => {
    setBusy(true);
    await attempt(async () => {
      const { id } = await api('website/releases', { method: 'POST', body: { restore: number } });
      router.push(`/admin/website/review/${id}`);
    });
    setBusy(false);
  };
  return (
    <div className="st-stack loose">
      <section>
        <Heading>What was published</Heading>
        {releases && !releases.length && <p className="st-help">Nothing has been published yet.</p>}
        <ul className="st-history">
          {(releases ?? []).map((r) => (
            <li key={r.id}>
              <div className="st-line">
                <strong className="grow">Release {r.number}</strong>
                <span className={cx('pill', { live: 'ok', review: 'warn' }[r.status] ?? 'mute')}>
                  {STATUS[r.status]}
                </span>
              </div>
              <p className="st-help">
                {byWhom(r)}, {ago(r.at)}
                {r.restoredFrom ? `, back to release ${r.restoredFrom}` : ''}
                {r.summary ? `. ${r.summary}` : ''}
              </p>
              <div className="btn-row">
                <Link className="linkish" href={`/admin/website/review/${r.id}`}>
                  {r.status === 'review' ? 'Review' : 'Look at it'}
                </Link>
                {r.status === 'past' && (
                  <button
                    type="button"
                    className="linkish"
                    disabled={busy}
                    onClick={() => void back(r.number)}
                  >
                    Go back to this
                  </button>
                )}
                {r.status !== 'review' && (
                  <button
                    type="button"
                    className="linkish"
                    disabled={busy}
                    onClick={() =>
                      void bring({ release: r.number }, `The draft is back to release ${r.number}.`)
                    }
                  >
                    Use as the draft
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <Heading>Changes to the draft</Heading>
        <ul className="st-history">
          {(versions ?? []).map((v) => (
            <li key={v.version}>
              <div className="st-line">
                <span className="grow">{v.summary}</span>
                {v.current ? (
                  <small>Now</small>
                ) : (
                  <button
                    type="button"
                    className="linkish"
                    disabled={busy}
                    onClick={() => void bring({ version: v.version }, 'The draft is back to that version.')}
                  >
                    Restore
                  </button>
                )}
              </div>
              <p className="st-help">
                {byWhom(v)}, {ago(v.at)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
