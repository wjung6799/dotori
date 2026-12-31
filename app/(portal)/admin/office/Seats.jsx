'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { termLabel, termOf, termOptions } from '@/lib/terms';
import { QUEUES_CHANGED } from '../../queues';
import AddEnrollmentForm from '../AddEnrollmentForm';

const TERMS = termOptions();
const PAYMENT = { paid: ['ok', 'Paid'], pending: ['warn', 'Not paid yet'], refunded: ['mute', 'Refunded'] };
const nameOf = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.name || u?.email || '—';

/** Who sits in which class, and placing a student without a request. */
export default function Seats() {
  const [term, setTerm] = useState(''); // '' = the newest term somebody has a seat in
  const [seats, setSeats] = useState(null);
  const [failed, setFailed] = useState('');
  const [said, setSaid] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/enrollments');
      if (!res.ok) throw new Error('Could not load the seats.');
      setSeats((await res.json()).enrollments ?? []);
      setFailed('');
    } catch (error) {
      setFailed(error.message);
    }
  }, []);
  useEffect(() => void load(), [load]);
  /** A seat given or given up also changes the bills that wait to be sent. */
  const changed = async () => {
    await load();
    window.dispatchEvent(new Event(QUEUES_CHANGED));
  };

  const terms = [...TERMS].reverse().filter((t) => seats?.some((s) => s.quarter === t));
  const shown = term || terms[0] || termOf();
  const rows = (seats ?? [])
    .filter((s) => s.quarter === shown && s.paymentStatus !== 'refunded')
    .sort(
      (a, b) =>
        (a.classId?.name ?? '').localeCompare(b.classId?.name ?? '') ||
        a.studentName.localeCompare(b.studentName),
    );

  async function giveUp(seat) {
    const sure = window.confirm(
      `Take ${seat.studentName} out of ${seat.classId?.name || 'this class'}?\n\nThe seat opens again, and a bill for it that is not paid is cancelled.`,
    );
    if (!sure) return;
    setBusy(seat._id);
    setSaid(null);
    try {
      const res = await fetch(`/api/admin/enrollments/${seat._id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      setSaid(
        res.ok
          ? {
              type: 'ok',
              text: `${seat.studentName} is out of ${seat.classId?.name || 'the class'}.${data.voidedInvoice ? ` ${data.voidedInvoice} was cancelled.` : ''}`,
            }
          : { type: 'err', text: data.error || 'That did not go through.' },
      );
      await changed();
    } catch {
      setSaid({ type: 'err', text: 'Network trouble. Look at the list before you try again.' });
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <section className="card office-card">
        <h3>Place a student</h3>
        <p className="about">Without a request, at any time of the term.</p>
        <AddEnrollmentForm onAdded={changed} />
      </section>
      {said ? <div className={`notice ${said.type}`}>{said.text}</div> : null}
      {failed ? <div className="notice err">{failed}</div> : null}
      <div className="office-line">
        <h2 className="office-h">{seats ? `${rows.length} seats` : 'Seats'}</h2>
        <select className="input" aria-label="Term" value={shown} onChange={(e) => setTerm(e.target.value)}>
          {(terms.includes(shown) ? terms : [shown, ...terms]).map((t) => (
            <option key={t} value={t}>
              {termLabel(t)}
            </option>
          ))}
        </select>
      </div>
      <div className="card flush">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Student</th>
                <th>Class</th>
                <th>Family</th>
                <th>Payment</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const [tone, words] = PAYMENT[s.paymentStatus] ?? ['mute', s.paymentStatus];
                return (
                  <tr key={s._id}>
                    <td className="strong">{s.studentName}</td>
                    <td>
                      {s.classId?.name || '—'}
                      {s.classId?.schedule ? <div className="muted small">{s.classId.schedule}</div> : null}
                    </td>
                    <td>{nameOf(s.userId)}</td>
                    <td>
                      <span className={`pill ${tone}`}>{words}</span>
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm"
                        disabled={Boolean(busy)}
                        onClick={() => void giveUp(s)}
                      >
                        {busy === s._id ? 'Saving…' : 'Give up seat'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {seats && !rows.length ? <p className="office-none">Nobody has a seat in this term yet.</p> : null}
        {!seats && !failed ? <p className="office-none">Loading…</p> : null}
      </div>
      <p className="muted small">
        Prices, refunds and earlier terms are under <Link href="/admin">Families &amp; records</Link>.
      </p>
    </>
  );
}
