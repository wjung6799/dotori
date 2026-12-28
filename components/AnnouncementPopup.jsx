'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// Home-page announcement. For the next one, change these constants: a new key
// (so families who closed this one still see the next), the text, and the date
// it stops showing. The text is the owner's, word for word.
const ANNOUNCEMENT_KEY = 'dotori-announce-winter-2027-closes';
// First day it no longer shows (YYYY-MM-DD, the visitor's own date). The
// deadline in the title has passed by then, so the news is stale.
const ANNOUNCEMENT_ENDS = '2027-01-03';
const ANNOUNCEMENT_TITLE = 'Winter Quarter Registration Closes Saturday, January 2!';
const ANNOUNCEMENT_BODY = [
  'Our Winter Quarter begins Monday, January 4, 2027. This quarter brings new classes, new teachers, and more time slots across all levels.',
  'Spots are limited and classes fill quickly, so be sure to register early!',
];

// Let the page paint first so the popup doesn't land before the visitor sees
// where they are.
const OPEN_DELAY_MS = 400;

// Entrance animation only for visitors who haven't asked for reduced motion.
const popupStyles = `
@media (prefers-reduced-motion: no-preference) {
    .announce-backdrop { animation: announceFade 0.2s ease-out; }
    .announce-card     { animation: announceRise 0.25s ease-out; }
}
@keyframes announceFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes announceRise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
`;

// Today as YYYY-MM-DD so it compares directly with ANNOUNCEMENT_ENDS. Families
// are local, so their date is the school's date.
function todayYMD() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function AnnouncementPopup() {
  const [open, setOpen] = useState(false);
  const cardRef = useRef(null);
  const okRef = useRef(null);

  // Decided on the client only: the server can't see sessionStorage or the
  // visitor's date, and rendering nothing until here keeps hydration clean.
  useEffect(() => {
    if (todayYMD() >= ANNOUNCEMENT_ENDS) return;
    try {
      if (sessionStorage.getItem(ANNOUNCEMENT_KEY)) return;
    } catch {
      // Storage blocked (private mode): show it anyway; closing just won't stick.
    }
    const t = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
    return () => clearTimeout(t);
  }, []);

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(ANNOUNCEMENT_KEY, '1');
    } catch {
      // Private mode: it closes for now and may show again on the next visit.
    }
    setOpen(false);
  }, []);

  // While open: focus the button, lock page scroll, close on Escape, and keep Tab
  // inside the dialog. The cleanup puts the scroll and focus back as they were.
  useEffect(() => {
    if (!open) return;
    const returnFocusTo = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    okRef.current?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
        return;
      }
      if (e.key !== 'Tab' || !cardRef.current) return;
      const items = cardRef.current.querySelectorAll('button');
      const first = items[0];
      const last = items[items.length - 1];
      const inside = cardRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (returnFocusTo && document.contains(returnFocusTo) && typeof returnFocusTo.focus === 'function') {
        returnFocusTo.focus();
      }
    };
  }, [open, dismiss]);

  if (!open) return null;

  return (
    <div
      className="announce-backdrop"
      onClick={(e) => {
        // Only a click on the dimmed backdrop itself, not one inside the card.
        if (e.target === e.currentTarget) dismiss();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        // Above the fixed header (1000) and its Programs dropdown (1002).
        zIndex: 2000,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: popupStyles }} />
      <div
        ref={cardRef}
        className="announce-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="announce-title"
        aria-describedby="announce-body"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 460,
          maxHeight: 'calc(100vh - 32px)',
          overflowY: 'auto',
          background: '#fff8f0',
          borderRadius: 16,
          boxShadow: '0 20px 45px rgba(74,60,40,0.25)',
          padding: '3rem 1.75rem 1.75rem',
          textAlign: 'center',
        }}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={dismiss}
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            width: 40,
            height: 40,
            background: 'none',
            border: 'none',
            borderRadius: '50%',
            cursor: 'pointer',
            color: '#8b7355',
            fontSize: '1.6rem',
            lineHeight: 1,
            fontFamily: 'inherit',
          }}
        >
          <span aria-hidden="true">&times;</span>
        </button>

        <h2 id="announce-title" style={{ color: '#6b5b47', fontSize: '1.35rem', lineHeight: 1.3, marginBottom: '1rem' }}>
          {ANNOUNCEMENT_TITLE}
        </h2>
        <div id="announce-body">
          {ANNOUNCEMENT_BODY.map((p) => (
            <p key={p} style={{ color: '#6b5b47', fontSize: '1rem', lineHeight: 1.6, marginBottom: '0.75rem' }}>
              {p}
            </p>
          ))}
        </div>

        <button
          ref={okRef}
          type="button"
          className="btn btn-primary"
          onClick={dismiss}
          style={{ flex: 'none', display: 'inline-block', padding: '0.8rem 2.5rem', marginTop: '0.75rem', fontFamily: 'inherit' }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}
