'use client';

import { useEffect, useRef, useState } from 'react';

import { money } from './DraftInvoices';

// Cancelling a bill. A family that was already emailed the invoice should hear
// that it is off, so the email is ticked for them. One that never went out has
// nobody to tell. `onVoid` gets { note, notify }.
export default function VoidDialog({ invoice, onVoid, onClose }) {
  const canEmail = Boolean(invoice.sentAt && invoice.email);
  const [notify, setNotify] = useState(canEmail);
  const [note, setNote] = useState('');
  const dialog = useRef(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="void-title"
      style={{
        width: 'min(30rem, calc(100vw - 2rem))',
        margin: 'auto',
        border: '1px solid var(--line)',
        borderRadius: 'var(--radius-sm)',
        padding: '1.3rem 1.4rem',
        color: 'inherit',
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onVoid({ note: note.trim(), notify });
        }}
      >
        <h2 id="void-title" style={{ margin: '0 0 0.3rem' }}>Void {invoice.number}?</h2>
        <p className="muted small" style={{ margin: '0 0 1rem' }}>
          {invoice.family} · {money(invoice.subtotalCents)}. The family no longer owes this. The seat stays.
        </p>

        {canEmail ? (
          <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', cursor: 'pointer', marginBottom: '1rem' }}>
            <input
              type="checkbox"
              style={{ width: 'auto', marginTop: '0.25rem' }}
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
            />
            <span>
              Email the family that it is cancelled
              <span className="muted small" style={{ display: 'block' }}>{invoice.email}</span>
            </span>
          </label>
        ) : null}

        <div className="field">
          <label htmlFor="void-note">{notify ? 'Message to the family (optional)' : 'Reason (optional)'}</label>
          <textarea
            id="void-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={notify ? 'We will send you an updated invoice soon.' : ''}
          />
          <div className="hint">
            {notify ? 'Goes in the email, and is saved on the invoice.' : 'Saved on the invoice. The family does not see it.'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dialog.current?.close()}>
            Keep the invoice
          </button>
          <button type="submit" className="btn btn-primary btn-sm">
            {notify ? 'Void and email the family' : 'Void'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
