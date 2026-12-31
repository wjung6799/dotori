'use client';

import { useEffect, useRef, useState } from 'react';

import { useDesk } from '../../desk/useDesk';
import LocalTime from '../../LocalTime';
import { QUEUES_CHANGED } from '../../queues';

// What families wrote to the office from their portal. Answering here keeps the
// reply with the question, shows it in the family's portal and emails it to
// every parent of the family. A message settled some other way (a phone call)
// can be closed without a written reply.

const FILTERS = [
  ['new', 'New'],
  ['answered', 'Answered'],
  ['closed', 'Closed'],
];

function statusPill(status) {
  if (status === 'answered') return 'pill ok';
  if (status === 'closed') return 'pill mute';
  return 'pill warn';
}

export default function Messages() {
  const { counts } = useDesk();
  const [filter, setFilter] = useState('new'); // new is the only status anyone acts on
  const [messages, setMessages] = useState(null); // null = still loading
  const [newCount, setNewCount] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState(null); // result of the last action: { type, text }
  const [reloadKey, setReloadKey] = useState(0);
  const [drafts, setDrafts] = useState({}); // id -> reply being written
  const [skipEmail, setSkipEmail] = useState({}); // id -> true: save the reply without emailing it
  const [editing, setEditing] = useState(''); // id of an answered message whose reply is being rewritten
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let alive = true;
    setLoadError('');

    async function load() {
      try {
        const res = await fetch(`/api/admin/messages?status=${filter}`);
        if (!res.ok) throw new Error('Could not load the messages.');
        const json = await res.json();
        if (!alive) return;
        setMessages(json.messages || []);
        setNewCount(json.newCount ?? 0);
      } catch (err) {
        if (!alive) return;
        setMessages((now) => now ?? []);
        setLoadError(err.message || 'Could not load the messages.');
      }
    }

    load();
    return () => {
      alive = false;
    };
  }, [filter, reloadKey]);

  // A message that comes in while this is open shows up by itself.
  const waiting = useRef(counts.messages);
  useEffect(() => {
    if (counts.messages === waiting.current) return;
    waiting.current = counts.messages;
    setReloadKey((k) => k + 1);
  }, [counts.messages]);

  async function act(m, body) {
    if (busyId) return;
    setBusyId(m.id);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/messages/${m.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // A 409 means another admin got to it first; reload rather than act twice.
        setMsg({ type: 'err', text: data.error || 'That did not go through.' });
        setReloadKey((k) => k + 1);
        return;
      }

      if (body.action === 'reply') {
        const told = data.emailed
          ? ' The family was emailed.'
          : data.notify
            ? ' The email did not go out, so let the family know another way. The reply is saved and shows in their portal.'
            : ' It was not emailed; it shows in their portal.';
        setMsg({ type: data.notify && !data.emailed ? 'warn' : 'ok', text: `Reply saved.${told}` });
        setDrafts((prev) => ({ ...prev, [m.id]: '' }));
        setEditing('');
      } else if (body.action === 'close') {
        setMsg({ type: 'ok', text: 'Closed without a reply. The family was not emailed.' });
      } else {
        setMsg({ type: 'ok', text: 'Reopened.' });
      }
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new Event(QUEUES_CHANGED));
    } catch {
      setMsg({ type: 'err', text: 'Network trouble — nothing was saved. Try again.' });
    } finally {
      setBusyId('');
    }
  }

  const loading = messages === null;
  const list = messages || [];

  return (
    <>
      <div className="office-line">
        <h2 className="office-h">Questions from families</h2>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                if (key !== filter) setMessages(null);
                setFilter(key);
                setMsg(null);
                setEditing('');
              }}
            >
              {label}
              {key === 'new' && newCount ? ` (${newCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      <p className="muted small" style={{ marginTop: 0, marginBottom: '1.1rem' }}>
        Your reply is saved with the message, shows under Messages in the family&rsquo;s portal, and
        is emailed to every parent on the family&rsquo;s account. A message gets one reply; if the
        family writes back, it arrives here as a new message.
      </p>

      {loadError ? <div className="notice err">{loadError}</div> : null}
      {msg ? <div className={`notice ${msg.type}`}>{msg.text}</div> : null}

      {loading ? (
        <div className="card">
          <div className="empty">
            <span className="ico">⏳</span>
            <p>Loading the messages…</p>
          </div>
        </div>
      ) : null}

      {!loading && list.length === 0 && !loadError ? (
        <div className="card">
          <div className="empty">
            <span className="ico">📭</span>
            <p>
              {filter === 'new'
                ? 'No new messages from families.'
                : `No ${filter} messages yet.`}
            </p>
          </div>
        </div>
      ) : null}

      {list.map((m) => {
        const busy = busyId === m.id;
        const draft = drafts[m.id] ?? '';
        const writing = m.status === 'new' || editing === m.id;
        const noEmail = skipEmail[m.id] === true;

        return (
          <div className="card" key={m.id}>
            <div className="card-head">
              <h2 style={{ overflowWrap: 'anywhere' }}>{m.subject}</h2>
              <span className={statusPill(m.status)}>{m.status}</span>
            </div>

            <div className="muted small" style={{ marginBottom: '0.7rem' }}>
              <span className="strong">{m.family.name}</span>
              {m.authorName && m.authorName !== m.family.name ? ` (written by ${m.authorName})` : ''}
              {' · '}
              <LocalTime iso={m.createdAt} />
              {m.family.email ? (
                <>
                  {' · '}
                  <a href={`mailto:${m.family.email}`}>{m.family.email}</a>
                </>
              ) : null}
              {m.family.phone ? (
                <>
                  {' · '}
                  <a href={`tel:${m.family.phone}`}>{m.family.phone}</a>
                </>
              ) : null}
            </div>

            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.body}</div>

            {m.reply && !writing ? (
              <div className="row" style={{ marginTop: '0.9rem', display: 'block' }}>
                <div className="muted small">
                  Reply{m.repliedBy ? ` by ${m.repliedBy}` : ''}
                  {m.repliedAt ? (
                    <>
                      {' · '}
                      <LocalTime iso={m.repliedAt} />
                    </>
                  ) : null}
                </div>
                <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '0.25rem' }}>{m.reply}</div>
              </div>
            ) : null}

            {m.status === 'closed' && m.closedAt ? (
              <div className="muted small" style={{ marginTop: '0.7rem' }}>
                Closed{m.closedBy ? ` by ${m.closedBy}` : ''} · <LocalTime iso={m.closedAt} format="date" />
              </div>
            ) : null}

            {writing ? (
              <div style={{ marginTop: '1rem' }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor={`reply-${m.id}`}>{m.reply ? 'New reply (replaces the one above)' : 'Reply'}</label>
                  <textarea
                    id={`reply-${m.id}`}
                    rows={4}
                    maxLength={4000}
                    value={draft}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    disabled={busy}
                  />
                  {m.reply && editing === m.id ? (
                    <div className="hint" style={{ whiteSpace: 'pre-wrap' }}>
                      Sent before: {m.reply}
                    </div>
                  ) : null}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem 1rem',
                    flexWrap: 'wrap',
                    marginTop: '0.6rem',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy || !draft.trim()}
                    onClick={() => act(m, { action: 'reply', reply: draft.trim(), notify: !noEmail })}
                  >
                    {busy ? 'Sending…' : 'Send reply'}
                  </button>
                  {m.status === 'new' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => act(m, { action: 'close' })}
                    >
                      Close without replying
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => setEditing('')}
                    >
                      Never mind
                    </button>
                  )}
                  {/* Outside .field: the portal's form styles stretch every
                      input in a field to full width, which a checkbox should not be. */}
                  <label
                    className="small muted"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={!noEmail}
                      disabled={busy}
                      onChange={(e) => setSkipEmail((prev) => ({ ...prev, [m.id]: !e.target.checked }))}
                    />
                    Email the reply to the family
                  </label>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                {m.status === 'answered' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={busy}
                      onClick={() => {
                        setEditing(m.id);
                        setMsg(null);
                      }}
                    >
                      Reply again
                    </button>
                ) : null}
                {m.status === 'closed' ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => act(m, { action: 'reopen' })}
                  >
                    Reopen
                  </button>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
