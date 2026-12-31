'use client';

import { useRef, useState, useSyncExternalStore } from 'react';

const never = () => () => {};

/** A menu entry with more entries below it. Opens by a click, by pointing at it with a mouse, and from the keyboard. */
export function MenuGroup({ label, href, current, more, children }) {
  const [open, setOpen] = useState(false);
  // Until scripts run, pointing at it or tabbing into it opens it.
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const box = useRef(null);
  const pointed = useRef(false);
  return (
    <li
      ref={box}
      className="s-menu-group"
      data-ready={ready || undefined}
      data-open={open || undefined}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        pointed.current = true;
        setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        pointed.current = false;
        setOpen(false);
      }}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        box.current?.querySelector('button')?.focus();
      }}
    >
      {href && (
        <a href={href} aria-current={current ? 'true' : undefined}>
          {label}
        </a>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label={href ? `${label}: ${more}` : undefined}
        data-current={current || undefined}
        onClick={() => {
          // A mouse has opened it on the way to the click already.
          setOpen(pointed.current ? true : !open);
          pointed.current = false;
        }}
      >
        {!href && label}
        <span aria-hidden> ▾</span>
      </button>
      <ul>{children}</ul>
    </li>
  );
}
