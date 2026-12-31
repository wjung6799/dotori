'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

// Group classes are placed by the school: the office decides which level fits.
// So a family does not enrol here, it REQUESTS a seat. The request joins the
// office's placement queue, and approving it is what creates the enrollment and
// the invoice (emailed, and waiting under Billing). Nothing on this page charges
// anyone. A family can only ask while the office has the class's term open for
// registration (set per term at /admin/classes); the server enforces that.
// A group class that is full can still be asked for: the request goes on the
// class's waitlist and the school writes when a seat opens.
// The private and semi-private classes listed here are quarter-long classes the
// school assigns, requested like any other. Sessions bought with credits are a
// separate thing, booked at /dashboard/booking.


const CATEGORY_ORDER = ['reading', 'writing', 'math', 'korean', 'summer', '1on1'];
const CATEGORY_LABEL = {
  reading: 'Reading',
  writing: 'Writing',
  math: 'Math',
  korean: 'Korean',
  summer: 'Summer Camp',
  '1on1': 'Private & semi-private',
};

// Derived, not hand-listed: a term the school adds later would otherwise show a
// parent the raw slug like "fall-2026".
const quarterLabel = (q) => {
  if (!q) return '';
  const [season, year] = String(q).split('-');
  if (!year) return q;
  return season.charAt(0).toUpperCase() + season.slice(1) + ' ' + year;
};

// Profile names are saved untrimmed, while the server compares trimmed ones.
const clean = (s) => String(s || '').trim();

// A request the school has not closed yet: waiting for an answer, or waiting
// for a seat.
const isLive = (r) => r.status === 'pending' || r.status === 'waitlist';

// Registration dates arrive as plain "YYYY-MM-DD" days at the school. Reading
// them as UTC midnight and formatting in UTC keeps a family in another time
// zone from seeing the day before. "December 7", with the year only when it
// isn't this one.
const dayLabel = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
  if (!m) return '';
  const y = Number(m[1]);
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]))).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
};

// Calendar order for term slugs, so the registration note lists Winter before
// Spring whatever order the catalog arrives in.
const SEASONS = ['winter', 'spring', 'summer', 'fall'];
const termOrder = (q) => {
  const [season, year] = String(q || '').split('-');
  const i = SEASONS.indexOf(season);
  return (Number(year) || 9999) * 10 + (i === -1 ? 9 : i);
};

// Within a category: by term, then level, then name, so the A and B sections of
// one class ("Book Club A (Sapling)", "Book Club B (Sapling)") sit side by side
// and a family can compare their times.
const LEVELS = ['acorn', 'sprout', 'sapling', 'oak'];
const byTermLevelName = (a, b) =>
  termOrder(a.quarter) - termOrder(b.quarter) ||
  LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
  String(a.name || '').localeCompare(String(b.name || ''));

export default function ClassesPage() {
  const [classes, setClasses] = useState(null); // null = loading
  const [enrollments, setEnrollments] = useState([]);
  const [requests, setRequests] = useState([]);
  const [students, setStudents] = useState(null); // null = profile not loaded, so no requesting
  // Registration period per term, keyed by term slug. A term missing here (or
  // all of them, if the request failed) is treated as not open: the server
  // refuses the request anyway, so the page should not offer it.
  const [windows, setWindows] = useState({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null); // page-level result: { type, text }

  // The one catalog card whose request form is open, and that form's fields.
  const [openId, setOpenId] = useState('');
  const [formStudent, setFormStudent] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState('');

  const loadRequests = useCallback(async () => {
    try {
      const res = await fetch('/api/family/enrollment-requests');
      if (!res.ok) return;
      const data = await res.json();
      setRequests(data.requests || []);
    } catch {
      // A failed reload keeps the last list; the server still refuses duplicates.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [clsRes, enrRes, reqRes, profRes, regRes] = await Promise.all([
          fetch('/api/classes'),
          fetch('/api/family/enrollments'),
          fetch('/api/family/enrollment-requests'),
          fetch('/api/family/profile'),
          // Only decides what the cards offer, so a failure here must not take
          // the class list down with it.
          fetch('/api/registration-windows').catch(() => null),
        ]);
        if (cancelled) return;
        const clsData = clsRes.ok ? await clsRes.json() : { classes: [] };
        const enrData = enrRes.ok ? await enrRes.json() : { enrollments: [] };
        const reqData = reqRes.ok ? await reqRes.json().catch(() => ({})) : {};
        const profData = profRes.ok ? await profRes.json().catch(() => null) : null;
        const regData = regRes?.ok ? await regRes.json().catch(() => ({})) : {};
        if (cancelled) return;
        setClasses(clsData.classes || []);
        setEnrollments((enrData.enrollments || []).filter((e) => e.paymentStatus !== 'refunded'));
        setRequests(reqData.requests || []);
        setWindows(regData.windows || {});
        if (profData?.user) {
          const names = (profData.user.students || []).map((s) => clean(s.name)).filter(Boolean);
          setStudents([...new Set(names)]);
        }
      } catch {
        if (!cancelled) {
          setClasses([]);
          setError('We could not load the class list. Please refresh, or contact the school.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // An enrollment's classId arrives populated, but fall back to a bare id so a
  // lean query shape never blanks the row.
  const classIdOf = (en) =>
    typeof en.classId === 'object' && en.classId ? String(en.classId._id ?? '') : String(en.classId ?? '');

  const enrolledIds = new Set(enrollments.map(classIdOf).filter(Boolean));

  // Students who cannot be offered for a class: already seated, or already
  // waiting on a request (from us or from an instructor).
  const takenFor = (classId) => {
    const taken = new Set();
    for (const en of enrollments) if (classIdOf(en) === classId) taken.add(clean(en.studentName));
    for (const r of requests) if (isLive(r) && r.classId === classId) taken.add(clean(r.studentName));
    return taken;
  };

  // Only the latest ask per student and class matters: an old decline is noise
  // once a newer request is waiting or the student has since been placed.
  // Approved ones are left out because they already show as enrollments above.
  const seen = new Set();
  const openRequests = [];
  for (const r of requests) {
    const key = `${clean(r.studentName)}|${r.classId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isLive(r) || r.status === 'declined') openRequests.push(r);
  }

  const regStateOf = (q) => windows[q]?.state || 'unset';

  // Classes whose term is closed for registration (or has no period set) are
  // left out. If no periods loaded at all, hide nothing: the cards then say so.
  const regKnown = Object.keys(windows).length > 0;
  const catalog = (classes || []).filter(
    (c) => !regKnown || ['open', 'upcoming'].includes(regStateOf(c.quarter)),
  );

  // Group the catalog by category.
  const groups = [];
  for (const key of CATEGORY_ORDER) {
    const inGroup = catalog.filter((c) => c.category === key).sort(byTermLevelName);
    if (inGroup.length) groups.push({ key, label: CATEGORY_LABEL[key], classes: inGroup });
  }
  const other = catalog.filter((c) => !CATEGORY_ORDER.includes(c.category));
  if (other.length) groups.push({ key: 'other', label: 'Other classes', classes: other });

  // One short line per term in the catalog: when registration closes if it is
  // open, or, when none is open, when it opens.
  const catalogTerms = [
    ...new Set((classes || []).map((c) => c.quarter).filter(Boolean)),
  ].sort((a, b) => termOrder(a) - termOrder(b));
  const openTerms = catalogTerms.filter((q) => regStateOf(q) === 'open');
  const regNotes = openTerms.length
    ? openTerms.map((q) => `${quarterLabel(q)} registration is open through ${dayLabel(windows[q].closesOn)}.`)
    : catalogTerms
        .filter((q) => regStateOf(q) === 'upcoming')
        .map((q) => `${quarterLabel(q)} registration opens on ${dayLabel(windows[q].opensOn)}.`);

  function openForm(classId, available) {
    setOpenId(classId);
    setFormStudent(available.length === 1 ? available[0] : '');
    setFormNote('');
    setFormError('');
  }

  function closeForm() {
    setOpenId('');
    setFormStudent('');
    setFormNote('');
    setFormError('');
  }

  async function submitRequest(e, c) {
    e.preventDefault();
    if (busy) return;
    if (!formStudent) {
      setFormError('Pick which student the seat is for.');
      return;
    }
    setBusy(true);
    setFormError('');
    setMsg(null);
    try {
      const res = await fetch('/api/family/enrollment-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: String(c._id), studentName: formStudent, note: formNote.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        closeForm();
        setMsg({
          type: 'ok',
          text:
            data.status === 'waitlist'
              ? `${formStudent} is on the waitlist for ${c.name}. The school will email you if a seat opens. Nothing is billed while you wait.`
              : "Request sent. The school will review it and email you when the seat is confirmed. The invoice comes separately.",
        });
        loadRequests();
        // The confirmation sits at the top of the page, usually off-screen from
        // the catalog card that was just used.
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        // 409s (already in the class, already requested, full) and the 403 for
        // a term whose registration has closed come back as a plain sentence
        // worth showing as is.
        setFormError(data.error || 'Could not send that request.');
      }
    } catch {
      setFormError('Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(r) {
    if (withdrawingId) return;
    setWithdrawingId(r.id);
    setMsg(null);
    try {
      const res = await fetch(`/api/family/enrollment-requests?id=${encodeURIComponent(r.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMsg({
          type: 'ok',
          text:
            r.status === 'waitlist'
              ? `${r.studentName} is off the waitlist for ${r.className}.`
              : `Withdrawn. ${r.studentName}'s request for ${r.className} is cancelled.`,
        });
      } else {
        // A 404 usually means the school decided it in the meantime.
        setMsg({ type: 'err', text: data.error || 'Could not withdraw that request.' });
      }
      loadRequests();
    } catch {
      setMsg({ type: 'err', text: 'Could not reach the server. Please try again.' });
    } finally {
      setWithdrawingId('');
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Register for Classes</h1>
          <p className="lede">
            Your students&rsquo; classes, and what&rsquo;s running this term.
          </p>
        </div>
        <Link href="/dashboard/messages" className="btn btn-ghost">
          Ask about a class
        </Link>
      </div>

      {error ? <div className="notice err">{error}</div> : null}
      {msg ? <div className={`notice ${msg.type}`}>{msg.text}</div> : null}

      {/* ── What my students are in ─────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2>Your students&rsquo; classes</h2>
          <Link href="/dashboard/students" className="link">My students →</Link>
        </div>

        {classes === null ? (
          <div className="empty">
            <p>Loading…</p>
          </div>
        ) : enrollments.length === 0 ? (
          <div className="empty">
            <span className="ico" aria-hidden="true">📚</span>
            <p>
              No group classes yet. Request a seat in a class below and the school will confirm the
              level fits, or talk to us and we&rsquo;ll help you find the right one.
            </p>
          </div>
        ) : (
          <div className="stack">
            {enrollments.map((en) => (
              <div className="row" key={String(en._id)}>
                <span className="main">
                  <span className="strong">{en.studentName}</span>
                  <span className="meta">
                    {' · '}
                    {en.classId?.name || 'Class'}
                    {en.classId?.schedule ? ` · ${en.classId.schedule}` : ''}
                    {en.dayChoice ? ` · ${en.dayChoice}` : ''}
                  </span>
                  {en.quarter ? <div className="meta small">{quarterLabel(en.quarter)}</div> : null}
                </span>
                <span className={`pill ${en.paymentStatus === 'paid' || en.invoicePending ? 'ok' : 'warn'}`}>
                  {en.paymentStatus === 'paid' ? 'Enrolled' : en.invoicePending ? 'Seat confirmed' : 'Payment pending'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Seats asked for, not yet placed ─────────────────────── */}
      {openRequests.length > 0 ? (
        <section className="card">
          <div className="card-head">
            <h2>Your requests</h2>
          </div>
          <div className="stack">
            {openRequests.map((r) => (
              <div className="row" key={r.id}>
                <span className="main">
                  <span className="strong">{r.studentName}</span>
                  <span className="meta">
                    {' · '}
                    {r.className}
                    {r.schedule ? ` · ${r.schedule}` : ''}
                  </span>
                  {r.status === 'declined' && r.declineReason ? (
                    <div className="meta small">From the school: {r.declineReason}</div>
                  ) : null}
                  {r.status === 'waitlist' ? (
                    <div className="meta small">
                      {r.waitlistNote
                        ? `From the school: ${r.waitlistNote}`
                        : 'The school will email you if a seat opens.'}
                    </div>
                  ) : null}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span
                    className={`pill nowrap ${r.status === 'pending' ? 'warn' : r.status === 'waitlist' ? 'info' : 'mute'}`}
                  >
                    {r.status === 'pending'
                      ? 'Waiting for the school'
                      : r.status === 'waitlist'
                        ? 'On the waitlist'
                        : 'Not placed'}
                  </span>
                  {/* An instructor's proposal is theirs to withdraw, not ours. */}
                  {isLive(r) && r.source === 'family' ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={withdrawingId === r.id}
                      onClick={() => withdraw(r)}
                    >
                      {withdrawingId === r.id
                        ? 'Withdrawing…'
                        : r.status === 'waitlist'
                          ? 'Leave the waitlist'
                          : 'Withdraw'}
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* ── The term's catalog ──────────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2>This term at Dotori</h2>
        </div>

        <p className="muted small" style={{ marginTop: 0 }}>
          See a class that looks right for your child? Request a seat here, or join the waitlist
          of a class that is full.
          {regNotes.length ? ` ${regNotes.join(' ')}` : null} The school checks that
          the level fits and confirms the seat; the invoice then arrives by email and in{' '}
          <Link href="/dashboard/billing">Billing</Link>. Not sure which level?{' '}
          <Link href="/contact">Contact the school</Link> and we&rsquo;ll help.
        </p>

        {classes === null ? (
          <div className="empty">
            <p>Loading the class list…</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="empty">
            <span className="ico" aria-hidden="true">🗓</span>
            <p>No classes are published for this term yet.</p>
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.key} style={{ marginBottom: '1.4rem' }}>
              <h3
                style={{
                  fontSize: '0.78rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--ink-3)',
                  marginBottom: '0.6rem',
                }}
              >
                {g.label}
              </h3>
              <div className="grid-2">
                {g.classes.map((c) => {
                  const id = String(c._id);
                  const taken = c.manualEnrolled ?? c.enrolledCount ?? 0;
                  const full = taken >= (c.capacity ?? 0);
                  const mine = enrolledIds.has(id);
                  const isPrivate = c.category === '1on1';
                  const blocked = takenFor(id);
                  const available = (students || []).filter((n) => !blocked.has(n));
                  const noStudents = students !== null && students.length === 0;
                  // Outside the term's registration period there is no button at
                  // all, just when it opens or that it has closed. The server
                  // refuses the request either way; this only saves a round trip.
                  const reg = regStateOf(c.quarter);
                  const regNote =
                    reg === 'upcoming'
                      ? `Registration opens ${dayLabel(windows[c.quarter].opensOn)}`
                      : reg === 'closed'
                        ? 'Registration closed'
                        : 'Registration not open yet';
                  // While it is open: no button when the profile could not be
                  // read, or when every student is already in or waiting. A full
                  // group class offers its waitlist instead of a seat; a full
                  // private slot offers nothing, because the school assigns those.
                  const waitlistOnly = full && !isPrivate;
                  const canRequest =
                    reg === 'open' &&
                    (!full || waitlistOnly) &&
                    students !== null &&
                    (noStudents || available.length > 0);
                  const isOpen = openId === id;
                  return (
                    <div
                      key={id}
                      style={{
                        background: 'var(--surface-2)',
                        border: `1px solid ${mine ? 'var(--accent)' : 'var(--line-soft)'}`,
                        borderRadius: 'var(--radius-sm)',
                        padding: '0.9rem 1.05rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '0.6rem',
                        }}
                      >
                        <span className="strong">{c.name}</span>
                        {mine ? <span className="pill ok nowrap">Enrolled</span> : null}
                      </div>

                      <div className="muted small">
                        {c.schedule || 'Schedule to be confirmed'}
                        {c.quarter ? ` · ${quarterLabel(c.quarter)}` : ''}
                      </div>

                      {c.description ? (
                        <p className="small" style={{ color: 'var(--ink-2)', margin: '0.5rem 0 0.6rem' }}>
                          {c.description}
                        </p>
                      ) : (
                        <div style={{ height: '0.5rem' }} />
                      )}

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        {/* The school assigns private slots, so no seat count there,
                            only "Full", which is why there is no button. */}
                        {isPrivate && !full ? <span /> : (
                          <span className={`pill ${full ? 'err' : 'ok'}`}>
                            {full ? 'Full' : `${Math.max(0, (c.capacity ?? 0) - taken)} of ${c.capacity} seats open`}
                          </span>
                        )}
                        {reg !== 'open' ? (
                          <span className="muted small">{regNote}</span>
                        ) : canRequest && !isOpen ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => openForm(id, available)}
                          >
                            {waitlistOnly ? 'Join the waitlist' : 'Request a seat'}
                          </button>
                        ) : null}
                      </div>

                      {isOpen && canRequest ? (
                        noStudents ? (
                          <div style={{ marginTop: '0.8rem' }}>
                            <p className="small" style={{ margin: '0 0 0.5rem' }}>
                              Add your child under <Link href="/dashboard/students">My students</Link>{' '}
                              first, then come back to {waitlistOnly ? 'join the waitlist' : 'request the seat'}.
                            </p>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={closeForm}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <form onSubmit={(e) => submitRequest(e, c)} style={{ marginTop: '0.8rem' }}>
                            {waitlistOnly ? (
                              <p className="small" style={{ margin: '0 0 0.6rem', color: 'var(--ink-2)' }}>
                                This class is full. Join the waitlist and the school will email you
                                if a seat opens. Nothing is billed while you wait.
                              </p>
                            ) : null}
                            <div className="field">
                              <label htmlFor={`rq-student-${id}`}>Student</label>
                              <select
                                id={`rq-student-${id}`}
                                value={formStudent}
                                onChange={(e) => setFormStudent(e.target.value)}
                                disabled={busy}
                                required
                              >
                                <option value="">Select a student…</option>
                                {available.map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="field">
                              <label htmlFor={`rq-note-${id}`}>Note for the school (optional)</label>
                              <textarea
                                id={`rq-note-${id}`}
                                rows={3}
                                maxLength={500}
                                value={formNote}
                                onChange={(e) => setFormNote(e.target.value)}
                                disabled={busy}
                                placeholder="Their current level or last class, or anything you'd like to ask."
                              />
                            </div>
                            {formError ? <div className="notice err">{formError}</div> : null}
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !formStudent}>
                                {busy ? 'Sending…' : waitlistOnly ? 'Join the waitlist' : 'Send request'}
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={closeForm}>
                                Cancel
                              </button>
                            </div>
                          </form>
                        )
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
