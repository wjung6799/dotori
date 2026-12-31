'use client';

import { useCallback, useEffect, useState } from 'react';

import LocalTime from '../../LocalTime';

// A family writing to the office, and reading the answers. The office is
// emailed each message and answers from the staff console; the answer shows
// here and is emailed to every parent of the family. Nothing here is a chat: a
// message gets one answer, and a follow-up is a new message.

const SUBJECT_MAX = 120;
const BODY_MAX = 4000;

function statusPill(status) {
  if (status === 'answered') return { cls: 'pill ok', text: 'Answered' };
  if (status === 'closed') return { cls: 'pill mute', text: 'Closed' };
  return { cls: 'pill warn', text: 'Waiting for the school' };
}

export default function MessagesPage() {
  const [messages, setMessages] = useState(null); // null = loading
  const [loadError, setLoadError] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // result of the last send: { type, text }

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/family/messages');
      if (!res.ok) throw new Error();
      const data = await res.json();
      setMessages(data.messages || []);
      setLoadError('');
    } catch {
      setMessages((prev) => prev || []);
      setLoadError('We could not load your messages. Please refresh the page.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function send(e) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/family/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: subject.trim(), body: body.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setSubject('');
        setBody('');
        setMsg({ type: 'ok', text: 'Sent. The school will answer here, and we will email you when it does.' });
        if (data.message) setMessages((prev) => [data.message, ...(prev || [])]);
        else load();
      } else {
        setMsg({ type: 'err', text: data.error || 'Could not send that message.' });
      }
    } catch {
      setMsg({ type: 'err', text: 'Could not reach the server. Your message was not sent; please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Messages</h1>
          <p className="lede">Ask the school a question. The answer comes here and by email.</p>
        </div>
      </div>

      {loadError ? <div className="notice err">{loadError}</div> : null}

      <section className="card">
        <div className="card-head">
          <h2>Write to the school</h2>
        </div>
        <form onSubmit={send}>
          <div className="field">
            <label htmlFor="msg-subject">Subject (optional)</label>
            <input
              id="msg-subject"
              type="text"
              value={subject}
              maxLength={SUBJECT_MAX}
              onChange={(e) => setSubject(e.target.value)}
              disabled={busy}
              placeholder="Moving to the Wednesday class"
            />
          </div>
          <div className="field">
            <label htmlFor="msg-body">Message</label>
            <textarea
              id="msg-body"
              rows={5}
              value={body}
              maxLength={BODY_MAX}
              onChange={(e) => setBody(e.target.value)}
              disabled={busy}
              required
            />
            <div className="hint">
              For anything urgent on the day of a class, please call the school instead.
            </div>
          </div>
          {msg ? <div className={`notice ${msg.type}`}>{msg.text}</div> : null}
          <button type="submit" className="btn btn-primary" disabled={busy || !body.trim()}>
            {busy ? 'Sending…' : 'Send message'}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Your messages</h2>
        </div>

        {messages === null ? (
          <div className="empty">
            <p>Loading…</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="empty">
            <span className="ico" aria-hidden="true">✉</span>
            <p>No messages yet. What you send, and the school&rsquo;s answers, will be listed here.</p>
          </div>
        ) : (
          <div className="stack">
            {messages.map((m) => {
              const pill = statusPill(m.status);
              return (
                <div className="row" key={m.id} style={{ display: 'block' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.6rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div className="main">
                      <div className="strong">{m.subject}</div>
                      <div className="meta small">
                        <LocalTime iso={m.createdAt} />
                        {m.authorName ? ` · ${m.authorName}` : ''}
                      </div>
                    </div>
                    <span className={`${pill.cls} nowrap`}>{pill.text}</span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '0.5rem' }}>{m.body}</div>
                  {m.reply ? (
                    <div
                      style={{
                        marginTop: '0.7rem',
                        padding: '0.7rem 0.9rem',
                        background: 'var(--surface)',
                        borderLeft: '3px solid var(--accent)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <div className="meta small">
                        From the school
                        {m.repliedAt ? (
                          <>
                            {' · '}
                            <LocalTime iso={m.repliedAt} />
                          </>
                        ) : null}
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: '0.25rem' }}>
                        {m.reply}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
