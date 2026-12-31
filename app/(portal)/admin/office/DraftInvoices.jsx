'use client';

import { useState } from 'react';

// The bills nobody has seen yet. Approving a seat (or enrolling one at the desk)
// adds its tuition to the family's draft here. The office changes what needs
// changing, ticks the ones that are ready, and sends them together. Until then
// the family sees a confirmed seat and no amount.

export function money(cents) {
  const c = cents || 0;
  const s = '$' + (Math.abs(c) / 100).toLocaleString('en-US', {
    minimumFractionDigits: c % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return c < 0 ? `−${s}` : s;
}

const termLabel = (q) => {
  const [season, year] = String(q || '').split('-');
  return year ? `${season.charAt(0).toUpperCase()}${season.slice(1)} ${year}` : q || '';
};

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// "960", "960.50", "$1,060" → cents; anything else → NaN.
function toCents(text) {
  const t = String(text).replace(/[$,\s]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}

async function patch(id, body) {
  const res = await fetch(`/api/admin/invoices/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'That change did not go through.');
  return json;
}

function Editor({ invoice, onClose, onSaved }) {
  const [rows, setRows] = useState(() =>
    invoice.items.map((it, from) => ({
      key: `was-${from}`,
      from,
      description: it.description,
      detail: it.detail,
      amount: String(Math.abs(it.amountCents) / 100),
      discount: it.kind === 'discount',
    })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key, change) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const add = (discount) =>
    setRows((rs) => [...rs, { key: `new-${Date.now()}`, from: null, description: '', detail: '', amount: '', discount }]);

  const cents = rows.map((r) => toCents(r.amount) * (r.discount ? -1 : 1));
  const total = cents.reduce((a, b) => a + b, 0);

  async function save(e) {
    e.preventDefault();
    if (saving) return;
    const bad = rows.find((r, i) => !r.description.trim() || !cents[i]);
    if (bad) {
      setError(bad.description.trim() ? `Enter an amount for “${bad.description.trim()}”.` : 'Every line needs a description.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await patch(invoice.id, {
        action: 'edit',
        seenSubtotalCents: invoice.subtotalCents,
        rows: rows.map((r, i) => ({
          from: r.from,
          description: r.description,
          detail: r.detail,
          amountCents: cents[i],
          discount: r.discount,
        })),
      });
      await onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} style={{ marginTop: '0.8rem' }} aria-label={`Edit invoice ${invoice.number}`}>
      <div style={{ display: 'grid', gap: '0.5rem' }}>
        {rows.map((r) => (
          <div key={r.key} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 0 }}
              value={r.description}
              onChange={(e) => set(r.key, { description: e.target.value })}
              placeholder={r.discount ? 'What the discount is for' : 'What the charge is for'}
              aria-label="Description"
            />
            <span className="muted" aria-hidden="true" style={{ width: '1.3rem', textAlign: 'right' }}>
              {r.discount ? '−$' : '$'}
            </span>
            <input
              className="input"
              style={{ width: '6.5rem', textAlign: 'right' }}
              inputMode="decimal"
              value={r.amount}
              onChange={(e) => set(r.key, { amount: e.target.value })}
              aria-label={`Amount for ${r.description || 'new line'}`}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              disabled={rows.length === 1}
              aria-label={`Remove ${r.description || 'this line'}`}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {error ? <div className="notice err" style={{ margin: '0.7rem 0 0' }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.7rem' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => add(false)}>+ Charge</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => add(true)}>+ Discount</button>
        <span className="strong" style={{ marginLeft: 'auto' }}>
          Total {Number.isFinite(total) ? money(total) : '—'}
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

// `onChanged` reloads the page's data; `act` is the page's own mark-paid / void.
export default function DraftInvoices({ drafts, onChanged, act, locked }) {
  const [skipped, setSkipped] = useState({}); // id → true when unticked
  const [editing, setEditing] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(null); // { done, of } while sending
  const [result, setResult] = useState(null); // { sent, failed: [{ number, family, error }] }

  const sendable = drafts.filter((d) => d.email);
  const chosen = sendable.filter((d) => !skipped[d.id]);
  const total = chosen.reduce((sum, d) => sum + d.subtotalCents, 0);
  const families = new Set(chosen.map((d) => d.email)).size;
  const busy = locked || Boolean(progress);

  // One at a time, so each family's bill stands on its own: if one email fails,
  // that bill stays here and the rest still go.
  async function sendAll() {
    const list = chosen;
    const failed = [];
    setResult(null);
    for (let i = 0; i < list.length; i += 1) {
      setProgress({ done: i, of: list.length });
      try {
        await patch(list[i].id, { action: 'send', seenSubtotalCents: list[i].subtotalCents });
      } catch (err) {
        failed.push({ number: list[i].number, family: list[i].family, error: err.message });
      }
    }
    await onChanged();
    setProgress(null);
    setConfirming(false);
    setResult({ sent: list.length - failed.length, failed });
  }

  if (drafts.length === 0 && !result) return null;

  return (
    <div className="card">
      <div className="card-head">
        <h2>Waiting to be sent{drafts.length ? ` (${drafts.length})` : ''}</h2>
        {sendable.length > 1 && !confirming ? (
          <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={chosen.length === sendable.length}
              disabled={busy}
              onChange={(e) =>
                setSkipped(e.target.checked ? {} : Object.fromEntries(sendable.map((d) => [d.id, true])))
              }
            />
            Select all
          </label>
        ) : null}
      </div>

      {result ? (
        <div className={`notice ${result.failed.length ? 'warn' : 'ok'}`}>
          {plural(result.sent, 'invoice')} sent.
          {result.failed.length
            ? ` Not sent: ${result.failed.map((f) => `${f.number} (${f.family}): ${f.error}`).join(' ')}`
            : ''}
        </div>
      ) : null}

      {drafts.length ? (
        <p className="muted small" style={{ marginTop: 0 }}>
          Families do not see these yet. Change what you need, then send them together. Each one is due two
          weeks after you send it.
        </p>
      ) : null}

      <div className="stack">
        {drafts.map((d) => (
          <div
            key={d.id}
            style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)', padding: '0.8rem 1rem' }}
          >
            <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
              <input
                type="checkbox"
                style={{ marginTop: '0.3rem' }}
                checked={Boolean(d.email) && !skipped[d.id]}
                disabled={!d.email || busy || confirming}
                onChange={(e) => setSkipped((s) => ({ ...s, [d.id]: !e.target.checked }))}
                aria-label={`Send ${d.number} to ${d.family}`}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <span className="strong">{d.family}</span>
                  <span className="strong">{money(d.subtotalCents)}</span>
                </div>
                <div className="muted small">
                  {[d.number, termLabel(d.quarter), d.email || 'No email on file, so it cannot be sent'].filter(Boolean).join(' · ')}
                </div>

                {editing === d.id ? (
                  <Editor
                    invoice={d}
                    onClose={() => setEditing('')}
                    onSaved={async () => {
                      await onChanged();
                      setEditing('');
                    }}
                  />
                ) : (
                  <>
                    <div style={{ margin: '0.5rem 0 0.6rem', display: 'grid', gap: '0.15rem' }}>
                      {d.items.map((it, i) => (
                        <div
                          key={i}
                          className="small"
                          style={{ display: 'flex', justifyContent: 'space-between', gap: '0.8rem' }}
                        >
                          <span>{it.description}</span>
                          <span className="nowrap">{money(it.amountCents)}</span>
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy || confirming}
                        onClick={() => {
                          setResult(null);
                          setEditing(d.id);
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy || confirming} onClick={() => act(d, 'mark_paid')}>
                        Mark paid
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy || confirming} onClick={() => act(d, 'void')}>
                        Void
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {drafts.length && !confirming ? (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.8rem', marginTop: '1rem', flexWrap: 'wrap' }}>
          {editing ? <span className="muted small">Save or cancel your changes first.</span> : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || Boolean(editing) || chosen.length === 0}
            onClick={() => {
              setResult(null);
              setConfirming(true);
            }}
          >
            Send {plural(chosen.length, 'invoice')} · {money(total)}
          </button>
        </div>
      ) : null}

      {confirming ? (
        <div className="notice info" style={{ margin: '1rem 0 0' }} role="alertdialog" aria-label="Confirm sending">
          <div className="strong">
            Send {plural(chosen.length, 'invoice')} to {families === 1 ? '1 family' : `${families} families`}, {money(total)} in all?
          </div>
          <ul style={{ margin: '0.5rem 0 0.8rem', paddingLeft: '1.1rem' }}>
            {chosen.map((d) => (
              <li key={d.id}>
                {d.family} · {money(d.subtotalCents)} · {d.email}
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={sendAll}>
              {progress ? `Sending ${progress.done + 1} of ${progress.of}…` : 'Yes, send them'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirming(false)}>
              Not yet
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
