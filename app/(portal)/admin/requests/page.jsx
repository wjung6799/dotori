'use client';

import { useEffect, useState } from 'react';

import LocalTime from '../../LocalTime';
import { QUEUES_CHANGED } from '../../queues';

// "Class waitlist" rather than "Waitlist": the sidebar's Waitlist is the public
// sign-up list for 1:1 lessons, which is a different thing.
const FILTERS = [
  ['pending', 'Pending'],
  ['waitlist', 'Class waitlist'],
  ['approved', 'Approved'],
  ['declined', 'Declined'],
];

// A request the office can still act on.
const isLive = (r) => r.status === 'pending' || r.status === 'waitlist';

function money(cents) {
  const c = cents || 0;
  return '$' + (c / 100).toLocaleString('en-US', {
    minimumFractionDigits: c % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

// Terms are stored as slugs ("fall-2026") but the office reads them as words.
function termLabel(quarter) {
  if (!quarter) return '';
  return quarter
    .split('-')
    .map((part) => (/^\d+$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function statusPill(status) {
  if (status === 'approved') return 'pill ok';
  if (status === 'declined') return 'pill mute';
  if (status === 'pending') return 'pill warn';
  return 'pill info'; // waitlist
}

// Who raised the request. Families now ask for seats themselves, and the office
// reads a family's own ask differently from an instructor's recommendation.
const isFamily = (r) => r.source === 'family';
const askedBy = (r) => (isFamily(r) ? 'requested by the family' : `asked by ${r.tutorName || 'an instructor'}`);

export default function AdminRequestsPage() {
  const [filter, setFilter] = useState('pending'); // pending is the only status anyone acts on
  const [requests, setRequests] = useState(null); // null = still loading
  const [pendingCount, setPendingCount] = useState(null);
  const [waitlistCount, setWaitlistCount] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [msg, setMsg] = useState(null); // result of the last decision: { type, text }
  const [reloadKey, setReloadKey] = useState(0);
  const [declining, setDeclining] = useState(''); // id of the request whose answer box is open
  // What that box is for: 'decline' closes the request, 'waitlist' parks it
  // until a seat opens.
  const [answerMode, setAnswerMode] = useState('decline');
  const [reason, setReason] = useState('');
  const [paidIds, setPaidIds] = useState({}); // id -> "already paid offline"
  // id -> "email the family the answer" (seat confirmed, waitlisted or
  // declined). Unset means the default for its source: on for a family's own
  // ask (they are waiting for an answer), off for an instructor's.
  const [sendIds, setSendIds] = useState({});
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let alive = true;
    setRequests(null);
    setLoadError('');

    async function load() {
      try {
        const res = await fetch(`/api/admin/enrollment-requests?status=${filter}`);
        if (!res.ok) throw new Error('Could not load the request queue.');
        const json = await res.json();
        if (!alive) return;
        setRequests(json.requests || []);
        setPendingCount(json.pendingCount ?? 0);
        setWaitlistCount(json.waitlistCount ?? 0);
      } catch (err) {
        if (!alive) return;
        setRequests([]);
        setLoadError(err.message || 'Could not load the request queue.');
      }
    }

    load();
    return () => {
      alive = false;
    };
  }, [filter, reloadKey]);

  async function decide(request, body) {
    if (busyId) return;
    setBusyId(request.id);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/enrollment-requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        // A 409 means the queue went stale under us — the student was placed by
        // hand, the class filled up, or another admin already decided this one.
        // Show what the server said and reload rather than let anyone act twice.
        setMsg({ type: 'err', text: data.error || 'That did not go through.' });
        setDeclining('');
        setReloadKey((k) => k + 1);
        return;
      }

      if (data.status === 'declined' || data.status === 'waitlist') {
        const told = data.emailed
          ? ' The family was emailed.'
          : data.notify
            ? ' The email did not go out, so let the family know.'
            : '';
        setMsg({
          type: data.notify && !data.emailed ? 'warn' : 'ok',
          text:
            (data.status === 'declined'
              ? `Declined — ${request.studentName} was not placed in ${request.class.name}.`
              : `${request.studentName} is on the waitlist for ${request.class.name}. Approve the request from Class waitlist when a seat opens.`) +
            told,
        });
      } else {
        const told = data.emailed
          ? ' The family was emailed that the seat is confirmed.'
          : data.notify
            ? ' The confirmation email did not go out, so let the family know.'
            : '';
        const bill = data.invoice
          ? ` ${money(data.invoice.subtotalCents)} is waiting under Invoices on ${data.invoice.number}, not sent yet.`
          : ` ${data.invoiceNote || ''}`;
        setMsg({ type: data.notify && !data.emailed ? 'warn' : 'ok', text: `Approved.${told}${bill}`.trim() });
      }

      setDeclining('');
      setReason('');
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new Event(QUEUES_CHANGED));
    } catch {
      setMsg({ type: 'err', text: 'Network trouble — nothing was saved. Try again.' });
    } finally {
      setBusyId('');
    }
  }

  const loading = requests === null;
  const list = requests || [];
  const pending = list.filter(isLive);
  const decided = list.filter((r) => !isLive(r));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Placement requests</h1>
          <p className="lede">
            Seats instructors have proposed and families have asked for, waiting on the office.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                setFilter(key);
                setMsg(null);
                setDeclining('');
              }}
            >
              {label}
              {key === 'pending' && pendingCount ? ` (${pendingCount})` : ''}
              {key === 'waitlist' && waitlistCount ? ` (${waitlistCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      <p className="muted small" style={{ marginTop: 0, marginBottom: '1.1rem' }}>
        Instructors propose a placement when they think a student is ready for a class, and
        families can ask for a seat from their portal. Either way the office decides the level.
        Approving one confirms the seat and puts the tuition on an invoice that waits under{' '}
        <a href="/admin/invoices">Invoices</a>, where you can change it before sending it. A
        family that asks for a full class goes on its waitlist; approve them from Class waitlist
        when a seat opens.
      </p>

      {loadError ? <div className="notice err">{loadError}</div> : null}
      {msg ? <div className={`notice ${msg.type}`}>{msg.text}</div> : null}

      {loading ? (
        <div className="card">
          <div className="empty">
            <span className="ico">⏳</span>
            <p>Loading the queue…</p>
          </div>
        </div>
      ) : null}

      {!loading && list.length === 0 ? (
        <div className="card">
          <div className="empty">
            <span className="ico">📭</span>
            <p>
              {filter === 'pending'
                ? 'Nothing waiting. Requests from instructors and families will show up here.'
                : filter === 'waitlist'
                  ? 'Nobody is waiting for a seat in a full class.'
                  : `No ${filter} requests yet.`}
            </p>
          </div>
        </div>
      ) : null}

      {/* Pending requests get the full treatment: everything the office needs to
          say yes or no without opening another tab. */}
      {pending.map((r) => {
        const busy = busyId === r.id;
        const free = !r.class.priceCents;
        const alreadyPaid = paidIds[r.id] === true;
        const fromFamily = isFamily(r);
        const wantsEmail = sendIds[r.id] ?? fromFamily;
        const waiting = r.status === 'waitlist';
        // Counted the way approval counts, so "room" here means Approve will go through.
        const seatsLeft = Math.max(0, (r.class.capacity || 0) - (r.class.seated || 0));
        const toWaitlist = answerMode === 'waitlist';

        return (
          <div className="card" key={r.id}>
            <div className="card-head">
              <h2>
                {r.studentName}
                {fromFamily ? (
                  <span className="pill info" style={{ marginLeft: '0.5rem', verticalAlign: 'middle' }}>
                    Family request
                  </span>
                ) : null}
                {waiting ? (
                  <span className="pill warn" style={{ marginLeft: '0.5rem', verticalAlign: 'middle' }}>
                    On the waitlist
                  </span>
                ) : null}
              </h2>
              <span className="small muted">
                {askedBy(r)} · <LocalTime iso={r.createdAt} />
              </span>
            </div>

            <div className="grid-2">
              <div>
                <div className="strong">{r.class.name}</div>
                <div className="muted small">
                  {[r.class.schedule, termLabel(r.class.quarter)].filter(Boolean).join(' · ') ||
                    'Schedule not set'}
                </div>
                <div className="small" style={{ marginTop: '0.3rem' }}>
                  <span className={`pill ${seatsLeft ? 'ok' : 'err'}`}>
                    {seatsLeft
                      ? `${seatsLeft} of ${r.class.capacity} seats open`
                      : `Full (${r.class.seated}/${r.class.capacity})`}
                  </span>
                </div>
              </div>
              <div>
                <div className="strong">{r.family.name}</div>
                <div className="muted small">
                  {r.family.email ? (
                    <a href={`mailto:${r.family.email}`}>{r.family.email}</a>
                  ) : (
                    'No email on file'
                  )}
                </div>
              </div>
            </div>

            {r.note ? (
              <div className="row" style={{ marginTop: '0.9rem' }}>
                <div className="main">
                  <div className="muted small">
                    {fromFamily ? 'Family’s note' : 'Instructor’s note'}
                  </div>
                  <div>{r.note}</div>
                </div>
              </div>
            ) : null}

            {waiting && r.waitlistNote ? (
              <div className="row" style={{ marginTop: '0.9rem' }}>
                <div className="main">
                  <div className="muted small">
                    {fromFamily ? 'What the office told the family' : 'Office note'}
                  </div>
                  <div>{r.waitlistNote}</div>
                </div>
              </div>
            ) : null}

            {free ? (
              <div className="notice warn" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
                <strong>{r.class.name}</strong> has no price set, so approving this will seat the
                student but <strong>will not</strong> create an invoice. Set the tuition in the{' '}
                <a href="/admin/classes">class catalog</a> first if the family should be billed.
              </div>
            ) : (
              <div className="row" style={{ marginTop: '0.9rem' }}>
                <div className="main">
                  <div className="strong">Tuition</div>
                  <div className="muted small">
                    {alreadyPaid
                      ? 'Marked paid offline, so there is no invoice.'
                      : 'Waits under Invoices. The family does not see an amount until you send it.'}
                  </div>
                </div>
                <div className="meta strong nowrap">{money(r.class.priceCents)}</div>
              </div>
            )}

            {declining === r.id ? (
              // A reason lives on the record forever, so it gets a real textarea
              // rather than a prompt the instructor can never read back.
              <div style={{ marginTop: '1rem' }}>
                <div className="field" style={{ marginBottom: '0.5rem' }}>
                  <label htmlFor={`reason-${r.id}`}>
                    {toWaitlist ? 'Anything to tell them? (optional)' : 'Why are you declining?'}
                  </label>
                  <textarea
                    id={`reason-${r.id}`}
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={
                      toWaitlist
                        ? 'Two families are ahead of you. We will write as soon as a seat opens.'
                        : 'This level is not the right fit yet. Let us talk about Book Club A instead.'
                    }
                  />
                  <div className="hint">
                    {fromFamily
                      ? 'Saved on the request. The family will see this in their portal.'
                      : 'Saved on the request so the instructor knows what happened.'}
                  </div>
                </div>
                {/* Outside .field, like the checkboxes below: the portal's form
                    styles stretch every input in a field to full width. */}
                <label
                  className="small muted"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={wantsEmail}
                    disabled={busy}
                    onChange={(e) =>
                      setSendIds((prev) => ({ ...prev, [r.id]: e.target.checked }))
                    }
                  />
                  {toWaitlist
                    ? 'Email the family that they are on the waitlist'
                    : 'Email the family that the request was declined'}
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy || (!toWaitlist && !reason.trim())}
                    onClick={() =>
                      decide(r, {
                        action: toWaitlist ? 'waitlist' : 'decline',
                        reason: reason.trim(),
                        notify: wantsEmail,
                      })
                    }
                  >
                    {toWaitlist
                      ? busy
                        ? 'Saving…'
                        : 'Put on the waitlist'
                      : busy
                        ? 'Declining…'
                        : 'Confirm decline'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setDeclining('');
                      setReason('');
                    }}
                  >
                    Never mind
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem 1rem',
                  flexWrap: 'wrap',
                  marginTop: '1rem',
                }}
              >
                <button
                  type="button"
                  className="btn btn-accent btn-sm"
                  disabled={busy}
                  onClick={() =>
                    decide(r, {
                      action: 'approve',
                      markPaid: alreadyPaid,
                      notify: wantsEmail,
                    })
                  }
                >
                  {busy ? 'Approving…' : 'Approve'}
                </button>
                {waiting ? null : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setDeclining(r.id);
                      setAnswerMode('waitlist');
                      setReason('');
                      setMsg(null);
                    }}
                  >
                    Waitlist
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setDeclining(r.id);
                    setAnswerMode('decline');
                    setReason('');
                    setMsg(null);
                  }}
                >
                  Decline
                </button>
                {/* Deliberately outside .field: the portal's form styles stretch
                    every input to full width, which a checkbox should not be. */}
                <label
                  className="small muted"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={alreadyPaid}
                    disabled={busy}
                    onChange={(e) =>
                      setPaidIds((prev) => ({ ...prev, [r.id]: e.target.checked }))
                    }
                  />
                  Already paid (Zelle/cash) — skip the invoice
                </label>
                <label
                  className="small muted"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={wantsEmail}
                    disabled={busy}
                    onChange={(e) =>
                      setSendIds((prev) => ({ ...prev, [r.id]: e.target.checked }))
                    }
                  />
                  Email the family that the seat is confirmed
                </label>
                {!seatsLeft ? (
                  <span className="small muted" style={{ flexBasis: '100%' }}>
                    The class is full, so Approve will be refused until a seat opens or the
                    capacity is raised in the <a href="/admin/classes">class catalog</a>.
                  </span>
                ) : null}
              </div>
            )}
          </div>
        );
      })}

      {/* Anything already decided is history: enough to answer "what happened to
          that request?" and nothing more. */}
      {decided.length > 0 ? (
        <div className="card">
          <div className="card-head">
            <h2>{filter === 'declined' ? 'Declined' : 'Decided'}</h2>
          </div>
          <div className="stack">
            {decided.map((r) => (
              <div className="row" key={r.id}>
                <div className="main">
                  <div className="strong">
                    {r.studentName} — {r.class.name}
                  </div>
                  <div className="meta">
                    {r.family.name} · {askedBy(r)}
                    {r.decidedAt ? (
                      <>
                        {' · '}
                        {r.status} <LocalTime iso={r.decidedAt} format="date" />
                        {r.decidedBy ? ` by ${r.decidedBy}` : ''}
                      </>
                    ) : null}
                  </div>
                  {r.status === 'declined' && r.declineReason ? (
                    <div className="meta">Reason: {r.declineReason}</div>
                  ) : null}
                </div>
                <span className={statusPill(r.status)}>{r.status}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
