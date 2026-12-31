'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Only in the editor's frame. A click selects a section instead of doing what it does for visitors;
 * links still move between pages, and the editor is told where it is now. Messages go to and come
 * from this app's own address only.
 */
export function EditBridge({ path, base }) {
  const router = useRouter();
  useEffect(() => {
    const tell = (message) =>
      window.parent.postMessage({ from: 'site-preview', ...message }, location.origin);
    tell({ type: 'at', path });
    const mark = (id, scroll) => {
      for (const el of document.querySelectorAll('[data-block]')) {
        const on = el.dataset.block === id;
        el.toggleAttribute('data-selected', on);
        if (on && scroll)
          el.scrollIntoView({
            block: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          });
      }
    };
    const onClick = (event) => {
      const target = event.target;
      const link = target.closest('a');
      const block = target.closest('[data-block]');
      if (link) {
        event.preventDefault();
        const href = link.getAttribute('href') ?? '';
        if (href.startsWith(base) && !block)
          return tell({ type: 'open', path: decodeURI(href.slice(base.length).split('?')[0] || '/') });
      }
      if (block) {
        if (!target.closest('input, select, textarea, summary, .s-filters button')) event.preventDefault();
        mark(block.dataset.block, false);
        tell({ type: 'select', block: block.dataset.block });
      } else
        tell({
          type: 'select',
          block: null,
          area: target.closest('.s-header') ? 'header' : target.closest('.s-footer') ? 'footer' : null,
        });
    };
    const onMessage = (event) => {
      if (event.origin !== location.origin || event.data?.to !== 'site-preview') return;
      const message = event.data;
      if (message.type === 'refresh') router.refresh();
      if (message.type === 'mark') mark(message.block ?? null, true);
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('message', onMessage);
    };
  }, [path, base, router]);
  return null;
}
