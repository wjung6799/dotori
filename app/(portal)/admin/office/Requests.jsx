'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSure } from '@/components/workspace/ui';
import { termLabel } from '@/lib/terms';
import { useDesk } from '../../desk/useDesk';
import LocalTime from '../../LocalTime';
import { QUEUES_CHANGED } from '../../queues';
import { TabLink } from './Office';

const money = (cents) =>
  `$${((cents || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: (cents || 0) % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

// Who raised the request. Families ask for seats themselves, and the office reads a family's own ask
// differently from an instructor's recommendation.
const isFamily = (r) => r.source === 'family';

const read = async (status) => {
  const res = await fetch(`/api/admin/enrollment-requests?status=${status}`);
  if (!res.ok) throw new Error('Could not load the requests.');
  return (await res.json()).requests ?? [];
};

/** Seats families have asked for and instructors have proposed, and who waits for one. */
export default function Requests() {
  const [found, setFound] = useState(null); // { pending, waitlist }
  const [failed, setFailed] = useState('');
  const [said, setSaid] = useState(null); // what the last answer did: { type, text }
  const [busy, setBusy] = useState('');
  const turn = useRef(0);
  const waiting = useDesk().counts.requests;

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const [pending, waitlist] = await Promise.all([read('pending'), read('waitlist')]);
      if (mine !== turn.current) return;
      setFound({ pending, waitlist });
      setFailed('');
    } catch (error) {
      if (mine === turn.current) setFailed(error.message || 'Could not load the requests.');
    }
  }, []);
  // Again whenever another number of them is waiting: a family may just have asked.
  useEffect(() => void load(), [load, waiting]);

  async function decide(request, body) {
    if (busy) return;
    setBusy(request.id);
    setSaid(null);
    try {
      const res = await fetch(`/api/admin/enrollment-requests/${request.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setSaid(whatHappened(request, data));
      // A 409 means the list went stale under us: the student was placed by hand, the class filled up,
      // or a colleague already answered. Say what the server said, and show how it is now.
      else setSaid({ type: 'err', text: data.error || 'That did not go through.' });
      await load();
      if (res.ok) window.dispatchEvent(new Event(QUEUES_CHANGED));
    } catch {
      setSaid({ type: 'err', text: 'Network trouble. Look at the list before you try again.' });
    } finally {
      setBusy('');
    }
  }

  const card = (r) => <Request key={r.id} r={r} busy={busy} onAnswer={(body) => decide(r, body)} />;
  return (
    <div className="office-list">
      <div aria-live="polite">{said ? <div className={`notice ${said.type}`}>{said.text}</div> : null}</div>
      {failed ? (
        <p className="notice err">
          {failed}{' '}
          <button type="button" className="linkish" onClick={() => void load()}>
            Try again
          </button>
        </p>
      ) : null}
      {!found && !failed ? <p className="muted">Loading…</p> : null}
      {found && !found.pending.length ? (
        <p className="office-none">
          No requests are waiting. New ones show here as families ask in their portal and instructors propose
          a class.
        </p>
      ) : null}
      {found?.pending.map(card)}
      {found?.waitlist.length ? (
        <>
          <h2 className="office-h">On the waitlist</h2>
          {found.waitlist.map(card)}
        </>
      ) : null}
      <Answered key={found ? `${found.pending.length}-${found.waitlist.length}` : ''} />
    </div>
  );
}

function whatHappened(request, data) {
  const who = `${request.studentName} · ${request.class.name}: `;
  const missed = data.notify && !data.emailed;
  const mail = data.emailed
    ? ' The family was emailed.'
    : missed
      ? ' The email did not go out, so let the family know.'
      : '';
  const type = missed ? 'warn' : 'ok';
  if (data.status === 'declined') return { type, text: `${who}declined.${mail}` };
  if (data.status === 'waitlist') return { type, text: `${who}on the waitlist.${mail}` };
  const bill = data.invoice
    ? ` ${money(data.invoice.subtotalCents)} is on ${data.invoice.number} under Bills, not sent yet.`
    : ` ${data.invoiceNote || ''}`;
  return { type, text: `${who}the seat is given.${mail}${bill}`.trim() };
}

function Request({ r, busy, onAnswer }) {
  const [reply, setReply] = useState(r.waitlistNote || '');
  const [paid, setPaid] = useState(false);
  const fromFamily = isFamily(r);
  // A family that asked is waiting for an answer. An instructor's proposal may be news to them.
  const [mail, setMail] = useState(fromFamily);
  const [sure, setSure] = useSure();
  const waiting = r.status === 'waitlist';
  // Counted the way giving the seat counts, so "open" here means that it will go through.
  const open = Math.max(0, (r.class.capacity || 0) - (r.class.seated || 0));
  const locked = Boolean(busy);
  const mine = busy === r.id;
  return (
    <section className="card office-card" aria-label={`${r.studentName}, ${r.class.name}`}>
      <h3>
        {r.studentName} · {r.class.name}
      </h3>
      <p className="about">
        {r.family.name} · {fromFamily ? 'asked' : `proposed by ${r.tutorName || 'an instructor'}`}{' '}
        <LocalTime iso={r.createdAt} format="day" />
        {r.class.quarter ? ` · ${termLabel(r.class.quarter)}` : ''}
      </p>
      {r.note ? <p className="quote">“{r.note}”</p> : null}
      <p className="about">
        {r.class.schedule ? `${r.class.schedule} · ` : ''}
        <span className={open ? undefined : 'full'}>
          {open
            ? `${open} of ${r.class.capacity} seats open`
            : `full, ${r.class.seated} of ${r.class.capacity}`}
        </span>
        {' · '}
        {r.class.priceCents ? (
          money(r.class.priceCents)
        ) : (
          <span className="full">
            no price set, so no bill. <a href="/admin/classes">Set one</a>
          </span>
        )}
      </p>
      <div className="field">
        <label htmlFor={`reply-${r.id}`}>{fromFamily ? 'Reply to the family' : 'Note on the answer'}</label>
        <input
          id={`reply-${r.id}`}
          className="input"
          placeholder="Optional"
          maxLength={500}
          value={reply}
          disabled={mine}
          onChange={(e) => setReply(e.target.value)}
        />
        <div className="hint">
          {fromFamily
            ? 'They read this in their portal when you decline or waitlist.'
            : 'The instructor reads this when you decline or waitlist.'}
        </div>
      </div>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={locked}
          onClick={() => onAnswer({ action: 'approve', markPaid: paid, notify: mail })}
        >
          {mine ? 'Saving…' : 'Give the seat'}
        </button>
        {waiting ? null : (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={locked}
            onClick={() => onAnswer({ action: 'waitlist', reason: reply.trim(), notify: mail })}
          >
            Waitlist
          </button>
        )}
        <button
          type="button"
          className={`btn btn-quiet${sure ? ' sure' : ''}`}
          disabled={locked}
          onClick={() => {
            if (!sure) return setSure(true);
            setSure(null);
            return onAnswer({ action: 'decline', reason: reply.trim(), notify: mail });
          }}
        >
          {sure ? 'Press again to decline' : 'Decline'}
        </button>
      </div>
      <div className="office-checks">
        <label>
          <input
            type="checkbox"
            checked={mail}
            disabled={locked}
            onChange={(e) => setMail(e.target.checked)}
          />
          Email the family the answer
        </label>
        {r.class.priceCents ? (
          <label>
            <input
              type="checkbox"
              checked={paid}
              disabled={locked}
              onChange={(e) => setPaid(e.target.checked)}
            />
            Already paid by Zelle or cash, no bill
          </label>
        ) : null}
      </div>
    </section>
  );
}

/** What was answered before, for "what happened to that request?". Read only when somebody asks. */
function Answered() {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState('');
  const load = () =>
    Promise.all([read('approved'), read('declined')]).then(
      (both) => setList(both.flat().sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : -1))),
      (error) => setFailed(error.message),
    );
  return (
    <details className="office-past" onToggle={(e) => e.currentTarget.open && !list && void load()}>
      <summary>Answered before</summary>
      {failed ? <p className="notice err">{failed}</p> : null}
      {!list && !failed ? <p className="muted">Loading…</p> : null}
      {list && !list.length ? <p className="muted">Nothing yet.</p> : null}
      <ul>
        {list?.map((r) => (
          <li key={r.id}>
            <span className={`pill ${r.status === 'approved' ? 'ok' : 'mute'}`}>
              {r.status === 'approved' ? 'Seat given' : 'Declined'}
            </span>
            <span className="grow">
              <b>
                {r.studentName} · {r.class.name}
              </b>
              <small>
                {r.family.name}
                {r.decidedAt ? (
                  <>
                    {' · '}
                    <LocalTime iso={r.decidedAt} format="date" />
                  </>
                ) : null}
                {r.decidedBy ? ` by ${r.decidedBy}` : ''}
                {r.status === 'declined' && r.declineReason ? ` · “${r.declineReason}”` : ''}
              </small>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Seats that were given are under <TabLink tab="seats">Seats</TabLink>, their bills under{' '}
        <TabLink tab="bills">Bills</TabLink>.
      </p>
    </details>
  );
}
