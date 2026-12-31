'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Close } from './icons';

// Small pieces the workspace screens share: a menu, a dialog and short messages.

export const cx = (...names) => names.filter(Boolean).join(' ');

/** Names the browser tab. The page's own title can arrive later than this, so it is kept in place. */
export function useTabTitle(name) {
  useEffect(() => {
    if (name === undefined) return undefined;
    const title = `${name || 'Untitled'} | Dotori Portal`;
    const put = () => {
      if (document.title !== title) document.title = title;
    };
    put();
    const watch = new MutationObserver(put);
    watch.observe(document.head, { childList: true, characterData: true, subtree: true });
    return () => watch.disconnect();
  }, [name]);
}

/**
 * A button that opens a menu. `items` holds { label, icon, onSelect, danger, disabled, checked } or
 * the word 'line'. The menu is drawn on top of the page, so a scrolling sidebar cannot cut it off.
 * `align`: the side of the button it lines up with.
 */
export function Menu({ label, items, children, className = 'icon-btn', title, align = 'right' }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const button = useRef(null);
  const list = useRef(null);
  const id = useId();
  const close = useCallback((focus) => {
    setOpen(false);
    setPlace(null);
    if (focus) button.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !list.current || !button.current) return;
    const at = button.current.getBoundingClientRect();
    const size = list.current.getBoundingClientRect();
    const wanted = align === 'left' ? at.left : at.right - size.width;
    const left = Math.max(8, Math.min(wanted, window.innerWidth - size.width - 8));
    const below = at.bottom + 4;
    const top = below + size.height > window.innerHeight - 8 ? Math.max(8, at.top - size.height - 4) : below;
    setPlace({ left, top });
  }, [open, align]);
  // Only now: something that is still hidden cannot take the focus.
  useLayoutEffect(() => {
    if (place) list.current?.querySelector('[role^="menuitem"]:not(:disabled)')?.focus();
  }, [place]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => {
      if (!list.current?.contains(e.target) && !button.current?.contains(e.target)) close(false);
    };
    const away = () => close(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [open, close]);

  const onKeyDown = (e) => {
    const all = [...list.current.querySelectorAll('[role^="menuitem"]:not(:disabled)')];
    const at = all.indexOf(document.activeElement);
    const go = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (go !== undefined) {
      e.preventDefault();
      all[(go + all.length) % all.length]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={title ?? label}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open) close(false);
          else setOpen(true);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={list}
            id={id}
            role="menu"
            aria-label={label}
            className="ws-menu"
            style={place ? { left: place.left, top: place.top } : { visibility: 'hidden', left: 0, top: 0 }}
            onKeyDown={onKeyDown}
          >
            {items.filter(Boolean).map((item, i) =>
              item === 'line' ? (
                <div key={`line${i}`} className="ws-menu-line" role="separator" />
              ) : (
                <button
                  key={item.label}
                  type="button"
                  role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={item.checked}
                  disabled={item.disabled}
                  className={cx('ws-menu-item', item.danger && 'danger')}
                  onClick={(e) => {
                    e.stopPropagation();
                    close(true);
                    item.onSelect();
                  }}
                >
                  <span className="ico">{item.icon}</span>
                  <span className="grow">{item.label}</span>
                  {item.checked ? <span aria-hidden="true">✓</span> : null}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/** A window over the page. The browser keeps the focus inside and closes it on Escape. */
export function Dialog({ open, onClose, title, children, size = 'md', footer }) {
  const ref = useRef(null);
  const from = useRef(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return undefined;
    if (!dialog.open) {
      from.current = document.activeElement;
      dialog.showModal();
      // Where there is something to type in, that is what it was opened for.
      dialog
        .querySelector('.ws-dialog-body :is(textarea, input:not([type="checkbox"], [type="radio"]))')
        ?.focus();
    }
    // The browser leads the focus back when a dialog is closed, but not when it is taken away.
    return () =>
      queueMicrotask(() => {
        if (!dialog.isConnected && document.activeElement === document.body)
          from.current?.focus({ preventScroll: true });
      });
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={cx('ws-dialog', size)}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        // Only this dialog's own Escape, not one from something inside it.
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="ws-dialog-box">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Close />
          </button>
        </header>
        <div className="ws-dialog-body">{children}</div>
        {footer ? <footer>{footer}</footer> : null}
      </div>
    </dialog>
  );
}

/**
 * For what cannot be undone: the first press asks, a second one within a few seconds does it. It does
 * not end when the button loses the focus, because buttons would then move away under a click.
 */
export function useSure() {
  const [sure, setSure] = useState(null);
  useEffect(() => {
    if (sure === null) return undefined;
    const timer = setTimeout(() => setSure(null), 6_000);
    return () => clearTimeout(timer);
  }, [sure]);
  return [sure, setSure];
}

const TOAST = 'workspace:toast';
/** Says something at the bottom of the screen for a few seconds, with one thing to press if needed. */
export const toast = (message, { tone = 'info', action } = {}) =>
  window.dispatchEvent(new CustomEvent(TOAST, { detail: { message, tone, action } }));

/** Runs something and shows the reason when it does not work. */
export async function attempt(run) {
  try {
    return await run();
  } catch (error) {
    toast(error?.message || 'That did not work. Try again.', { tone: 'err' });
    return undefined;
  }
}

export function Toaster() {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    let timer;
    const show = (e) => {
      clearTimeout(timer);
      setShown({ ...e.detail, key: Date.now() });
      timer = setTimeout(() => setShown(null), e.detail.action ? 9000 : 5000);
    };
    window.addEventListener(TOAST, show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(TOAST, show);
    };
  }, []);
  return (
    <div className="ws-toasts" role="status" aria-live="polite">
      {shown ? (
        <div key={shown.key} className={cx('ws-toast', shown.tone)}>
          <span>{shown.message}</span>
          {shown.action ? (
            shown.action.href ? (
              <Link href={shown.action.href} onClick={() => setShown(null)}>
                {shown.action.label}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShown(null);
                  shown.action.run();
                }}
              >
                {shown.action.label}
              </button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
