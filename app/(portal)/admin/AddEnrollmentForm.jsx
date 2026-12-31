'use client';

import { useEffect, useState } from 'react';

/* ── Manual enrollment: admin registers a student into a class directly
      (offline/Zelle payments). Feeds the live seat counts on /programs. ── */
export default function AddEnrollmentForm({ onAdded }) {
  const [families, setFamilies] = useState([]);
  const [classes, setClasses] = useState([]);
  const [userId, setUserId] = useState('');
  const [status, setStatus] = useState('paid');
  // One or more seats for this family. Two+ pending seats bill on ONE invoice
  // (the sibling bundle); a single seat, or paid ones, go the plain route.
  const [rows, setRows] = useState([{ studentName: '', classId: '', priceOption: '' }]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }

  useEffect(() => {
    fetch('/api/admin/families').then((r) => r.json()).then((d) => setFamilies(d.families || []));
    fetch('/api/admin/classes').then((r) => r.json()).then((d) => setClasses((d.classes || []).filter((c) => c.active)));
  }, []);

  const family = families.find((f) => f._id === userId);
  const students = (family?.students || []).map((s) => s.name).filter(Boolean);

  function famLabel(f) {
    const base = [f.firstName, f.lastName].filter(Boolean).join(' ') || f.name || f.email;
    const kids = (f.students || []).map((s) => s.name).filter(Boolean).join(', ');
    return kids ? `${base} (${kids})` : base;
  }
  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const refreshClasses = () =>
    fetch('/api/admin/classes').then((r) => r.json()).then((d) => setClasses((d.classes || []).filter((c) => c.active)));

  const validRows = rows.filter((r) => r.studentName && r.classId);
  // Two or more pending seats become one invoice; anything else stays per-seat.
  const willBundle = status === 'pending' && validRows.length >= 2;

  async function submit(e) {
    e.preventDefault();
    if (busy || !userId || validRows.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      if (willBundle) {
        const res = await fetch('/api/admin/enrollments/bundle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            items: validRows.map((r) => ({ classId: r.classId, studentName: r.studentName, ...(r.priceOption ? { priceOption: r.priceOption } : {}) })),
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { setMsg({ ok: false, text: d.error || 'Failed to enroll.' }); return; }
        const disc = d.discountsApplied?.length ? ` · ${d.discountsApplied.join(', ')}` : '';
        setMsg({ ok: true, text: `${d.seats} seats on invoice ${d.invoice.number} — $${(d.invoice.subtotalCents / 100).toLocaleString()}${disc}. Not sent yet: it is waiting under Bills.` });
      } else {
        // One request per seat: a single enroll, or paid seats (no invoice).
        const results = [];
        for (const r of validRows) {
          const res = await fetch('/api/admin/enrollments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, studentName: r.studentName, classId: r.classId, paymentStatus: status, ...(r.priceOption ? { priceOption: r.priceOption } : {}) }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) { setMsg({ ok: false, text: d.error || 'Failed to enroll.' }); return; }
          results.push(d);
        }
        const invs = [...new Set(results.filter((d) => d.invoice).map((d) => d.invoice.number))];
        setMsg({ ok: true, text: invs.length ? `Enrolled — invoice${invs.length > 1 ? 's' : ''} ${invs.join(', ')}. Not sent yet: waiting under Bills.` : `Enrolled ${results.length} seat${results.length > 1 ? 's' : ''}.` });
      }
      setRows([{ studentName: '', classId: '', priceOption: '' }]);
      onAdded?.();
      refreshClasses();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end', marginBottom: '0.6rem' }}>
        <div style={{ minWidth: 240 }}>
          <label className="flabel">Family</label>
          <select
            className="finput"
            value={userId}
            onChange={(e) => { setUserId(e.target.value); setRows([{ studentName: '', classId: '', priceOption: '' }]); }}
            required
          >
            <option value="">Select a family…</option>
            {families.map((f) => (
              <option key={f._id} value={f._id}>{famLabel(f)} ({f.email})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="flabel">Status</label>
          <select className="finput" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="paid">Paid</option>
            <option value="pending">Pending (invoice)</option>
          </select>
        </div>
      </div>

      {rows.map((row, i) => {
        const chosen = classes.find((c) => c._id === row.classId);
        const opts = chosen?.priceOptions || [];
        return (
          <div key={i} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'flex-end', marginBottom: '0.55rem' }}>
            <div style={{ minWidth: 150 }}>
              <label className="flabel">Student</label>
              {students.length > 0 ? (
                <select className="finput" value={row.studentName} onChange={(e) => setRow(i, { studentName: e.target.value })}>
                  <option value="">Select…</option>
                  {students.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : (
                <input className="finput" value={row.studentName} onChange={(e) => setRow(i, { studentName: e.target.value })} placeholder="Student name" />
              )}
            </div>
            <div style={{ minWidth: 240 }}>
              <label className="flabel">Class</label>
              <select className="finput" value={row.classId} onChange={(e) => setRow(i, { classId: e.target.value, priceOption: '' })}>
                <option value="">Select a class…</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>{c.name} · {c.quarter} · {c.enrolledCount ?? 0}/{c.capacity}</option>
                ))}
              </select>
            </div>
            {opts.length ? (
              <div style={{ minWidth: 170 }}>
                <label className="flabel">Pricing</label>
                <select className="finput" value={row.priceOption} onChange={(e) => setRow(i, { priceOption: e.target.value })}>
                  <option value="">{`Standard · $${chosen.price}`}</option>
                  {opts.map((o) => <option key={o.label} value={o.label}>{`${o.label} · $${o.price}`}</option>)}
                </select>
              </div>
            ) : null}
            {rows.length > 1 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                remove
              </button>
            ) : null}
          </div>
        );
      })}

      <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.3rem' }}>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setRows((rs) => [...rs, { studentName: '', classId: '', priceOption: '' }])}
        >
          + Add another student
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || !userId || validRows.length === 0}
        >
          {busy ? 'Working…' : willBundle ? `Enroll ${validRows.length} — one invoice` : 'Enroll'}
        </button>
        {willBundle ? (
          <span className="muted small">Siblings on one invoice, discounts applied once.</span>
        ) : null}
        {msg ? (
          <span style={{ color: msg.ok ? 'var(--ok)' : 'var(--err)', fontWeight: 600, fontSize: '0.88rem' }}>{msg.text}</span>
        ) : null}
      </div>
    </form>
  );
}
