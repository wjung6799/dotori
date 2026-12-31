'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { ChevronLeft } from '@/components/workspace/icons';
import { attempt, cx, toast } from '@/components/workspace/ui';
import { encodePath } from '@/lib/website/model';
import Frame from './Frame';

const KINDS = {
  added: ['New', 'ok'],
  changed: ['Changed', 'mute'],
  removed: ['Gone', 'err'],
  moved: ['Moved', 'warn'],
};
const PREVIEW = '/admin/website/preview';

/**
 * The last look before visitors see it: what differs, which photos and rows become public, and the pages
 * side by side. Publishing names exactly what is shown here.
 */
export default function Review({ initial }) {
  const [review, setReview] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState('desktop');
  const [path, setPath] = useState(
    () => initial.changes.find((c) => c.path && c.kind !== 'removed')?.path ?? '/',
  );
  const router = useRouter();
  const { id, live, changes, status } = review;
  const waiting = status === 'review';
  const stops = review.problems.filter((p) => p.level === 'stop');
  const here = `website/releases/${id}`;
  const act = async (work) => {
    setBusy(true);
    const done = await attempt(async () => {
      await work();
      return true;
    });
    // Whatever went wrong, the page should say how things stand now.
    if (!done) await api(here).then(setReview, () => router.push('/admin/website'));
    setBusy(false);
  };
  const publish = () =>
    act(async () => {
      await api(here, { method: 'POST', body: { hash: review.hash } });
      toast('Published. Visitors see it now.');
      router.push('/admin/website');
    });
  const again = () =>
    act(async () => {
      const body = review.restoredFrom ? { restore: review.restoredFrom } : { summary: review.summary };
      const next = await api('website/releases', { method: 'POST', body });
      setReview(await api(`website/releases/${next.id}`));
      router.replace(`/admin/website/review/${next.id}`);
    });
  const drop = () =>
    act(async () => {
      await api(here, { method: 'DELETE' });
      router.push('/admin/website');
    });
  const at = path === '/' ? '' : encodePath(path);
  const both = live && status !== 'live';
  const fresh = review.photos.filter((p) => p.isNew);
  const lists = review.lists.filter(
    (l) => l.removed.length || l.fields.some((f) => f.isNew) || l.entries.some((e) => e.isNew),
  );
  return (
    <div className="st-review">
      <header className="st-top">
        <Link
          href="/admin/website"
          className="icon-btn"
          aria-label="Back to the editor"
          title="Back to the editor"
        >
          <ChevronLeft />
        </Link>
        <h1>
          {!waiting
            ? `Release ${review.number}`
            : review.restoredFrom
              ? `Go back to release ${review.restoredFrom}`
              : 'Review before publishing'}
        </h1>
        <span className="grow" />
        {waiting && (
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => void drop()}
            >
              Not now
            </button>
            {review.stale ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void again()}
              >
                Review again
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || stops.length > 0}
                onClick={() => void publish()}
              >
                Publish
              </button>
            )}
          </>
        )}
      </header>
      <main>
        <p className="lede">
          {review.with ? `Prepared by ${review.with} for ${review.by}. ` : `Prepared by ${review.by}. `}
          {review.summary && `“${review.summary}” `}
          {live
            ? `Visitors now see release ${live.number}, published ${ago(live.at)}.`
            : 'Visitors now see the pages built into the app. Publishing puts this website in their place, and you can switch back under Settings.'}
        </p>
        {waiting && review.stale && (
          <p className="notice warn">
            Something changed after this was prepared. Look at it again to publish.
          </p>
        )}
        {!waiting && (
          <p className="notice info">
            {status === 'live' ? 'This is what visitors see now.' : 'An earlier release.'}
          </p>
        )}
        {live && !review.on && waiting && (
          <p className="notice warn">The website is switched off. Publishing switches it on again.</p>
        )}
        {review.problems.map((p, i) => (
          <p key={i} className={cx('notice', p.level === 'stop' ? 'err' : 'warn')}>
            {p.message}
          </p>
        ))}
        {status !== 'past' && !review.first && (
          <section>
            <h2>What changes for visitors ({changes.length})</h2>
            {!changes.length && <p className="st-help">Nothing. Visitors already see this.</p>}
            <ul className="st-changes">
              {changes.map((c, i) => (
                <li key={i}>
                  <span className={cx('pill', KINDS[c.kind][1])}>{KINDS[c.kind][0]}</span>
                  <div>
                    {c.path && c.kind !== 'removed' ? (
                      <button
                        type="button"
                        className="linkish"
                        onClick={() => {
                          setPath(c.path);
                          document.getElementById('compare').scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        {c.title}
                      </button>
                    ) : (
                      <strong>{c.title}</strong>
                    )}{' '}
                    <small>
                      {c.from ? `${c.from} → ` : ''}
                      {c.path}
                    </small>
                    <ul>
                      {c.details.map((d, j) => (
                        <li key={j}>
                          {d.label}
                          {(d.before || d.after) && ': '}
                          {d.before && <del>{d.before}</del>} {d.after && <ins>{d.after}</ins>}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {fresh.length > 0 && (
          <section>
            <h2>New photos ({fresh.length})</h2>
            <p className="st-help">
              Look for faces of children, addresses and papers before everyone can see them.
            </p>
            <ul className="st-photos large">
              {fresh.map((p) => (
                <li key={p.id}>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    <img src={p.url} alt={p.alt} />
                  </a>
                  <small>{p.alt || 'No description for people who cannot see it'}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
        {review.documents.some((d) => d.isNew) && (
          <section>
            <h2>New documents</h2>
            <ul>
              {review.documents
                .filter((d) => d.isNew)
                .map((d) => (
                  <li key={d.id}>
                    <a href={d.url} target="_blank" rel="noreferrer">
                      {d.name}
                    </a>
                  </li>
                ))}
            </ul>
          </section>
        )}
        {!review.first && lists.length > 0 && (
          <section>
            <h2>Rows from your tables</h2>
            <ul className="st-lists">
              {lists.map((l) => (
                <li key={l.id} className="card">
                  <strong>{l.name}</strong>
                  {l.fields.some((f) => f.isNew) && (
                    <p>
                      Visitors can now also read:{' '}
                      {l.fields
                        .filter((f) => f.isNew)
                        .map((f) => f.label)
                        .join(', ')}
                    </p>
                  )}
                  <ul>
                    {l.entries
                      .filter((e) => e.isNew)
                      .map((e, i) => (
                        <li key={i}>New: {e.title}</li>
                      ))}
                    {l.removed.map((title, i) => (
                      <li key={`gone${i}`}>
                        Gone: <del>{title}</del>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section id="compare">
          <div className="st-line">
            <h2>{both ? 'Side by side' : 'How it looks'}</h2>
            <select
              aria-label="Page to look at"
              className="st-input"
              value={path}
              onChange={(e) => setPath(e.target.value)}
            >
              {[...new Set([path, ...review.pages.map((p) => p.path)])].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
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
          </div>
          <div className={cx('st-stage', both && 'two')}>
            {both && (
              <figure>
                <figcaption>Live now</figcaption>
                <Frame src={`${PREVIEW}/live${at}`} device={device} title="Live website" />
              </figure>
            )}
            <figure>
              <figcaption>{waiting ? 'After publishing' : `Release ${review.number}`}</figcaption>
              <Frame src={`${PREVIEW}/${id}${at}`} device={device} title="This release" />
            </figure>
          </div>
        </section>
      </main>
    </div>
  );
}
