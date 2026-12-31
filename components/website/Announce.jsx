'use client';

import { useEffect, useId, useRef } from 'react';

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/**
 * A message over the page, once per visit. Whether its last day has passed is decided by the
 * visitor's own calendar, so the server sends it either way and it never opens too late.
 */
export function Announce({ id, title, button, close, until, children }) {
  const box = useRef(null);
  const name = useId();
  useEffect(() => {
    const key = `s-announce-${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      // No storage: it shows on every page that has it.
    }
    if (until && today() >= until) return;
    const timer = setTimeout(() => {
      box.current?.showModal();
      try {
        sessionStorage.setItem(key, '1');
      } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [id, until]);
  return (
    <dialog
      ref={box}
      className="s-announce"
      aria-labelledby={name}
      onClick={(e) => {
        // The dark area around it is the dialog itself.
        if (e.target === box.current) box.current.close();
      }}
    >
      <form method="dialog">
        <button className="s-announce-close" aria-label={close}>
          <span aria-hidden>✕</span>
        </button>
        <h2 id={name}>{title}</h2>
        {children}
        <button className="s-button" autoFocus>
          {button}
        </button>
      </form>
    </dialog>
  );
}
