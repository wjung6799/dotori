'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { toast } from '@/components/workspace/ui';
import { cleanPath } from '@/lib/website/model';

const LOOK_EVERY = 8_000;
const SiteContext = createContext(null);

export function useSite() {
  const value = useContext(SiteContext);
  if (!value) throw new Error('useSite must be used inside the website editor');
  return value;
}

/**
 * The draft on the screen, and the one way to change it.
 *
 * `change(wish)`: the operations themselves (lib/website/operations.js), or what makes them from the
 * website as it stands when their turn comes. Whatever sends a whole list or a whole set of fields is
 * given the second way. The screen can be one change behind (a name typed and, with the same click, a
 * button pressed), and a list built from the screen would take the name back.
 */
export function SiteProvider({ initial, start = { kind: 'page' }, children }) {
  const [site, setSite] = useState(initial);
  const [waiting, setWaiting] = useState(0);
  const [failed, setFailed] = useState(false);
  const [path, go] = useState('/');
  const [panel, show] = useState(start);
  // Counts up whenever the preview should be drawn again.
  const [drawn, setDrawn] = useState(0);
  const [inquiries, setInquiries] = useState(0);
  const version = useRef(initial.version);
  const newest = useRef(initial);
  const queue = useRef(Promise.resolve());

  const read = useCallback(async () => {
    const found = await api('website');
    version.current = Math.max(version.current, found.version);
    if (found.version >= newest.current.version) {
      newest.current = found;
      setSite(found);
    }
  }, []);
  const redraw = useCallback(() => setDrawn((n) => n + 1), []);

  const change = useCallback(
    (wish) => {
      setWaiting((n) => n + 1);
      const run = async () => {
        try {
          // Reading back can fail after a save. Nothing may be built on what is older than what is saved.
          if (typeof wish === 'function' && newest.current.version < version.current) await read();
          const operations = typeof wish === 'function' ? wish(newest.current) : wish;
          if (!operations.length) return undefined;
          const saved = await api('website', {
            method: 'POST',
            body: { baseVersion: version.current, operations },
          });
          version.current = saved.version;
          setFailed(false);
          await read();
          redraw();
          return saved;
        } catch (error) {
          setFailed(true);
          if (error.code === 'version_conflict') {
            await read().catch(() => {});
            redraw();
            toast(
              'Someone else just changed this part. You see their version now; make your change again if it is still needed.',
              { tone: 'err' },
            );
          } else toast(error.message, { tone: 'err' });
          return undefined;
        } finally {
          setWaiting((n) => n - 1);
        }
      };
      const next = queue.current.then(run);
      queue.current = next;
      return next;
    },
    [read, redraw],
  );

  // An AI app or a colleague may be working on the same draft.
  const state = useRef(null);
  useEffect(() => {
    let gone = false;
    const look = async () => {
      if (document.hidden) return;
      const now = await api('website/pulse').catch(() => null);
      if (gone || !now) return;
      setInquiries(now.inquiries);
      const moved = now.version > version.current || (state.current !== null && state.current !== now.state);
      state.current = now.state;
      if (!moved) return;
      await read().catch(() => {});
      if (!gone) redraw();
    };
    void look();
    const timer = setInterval(look, LOOK_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [read, redraw]);

  // Leaving with a change on its way would lose it.
  useEffect(() => {
    if (!waiting) return undefined;
    const ask = (event) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [waiting]);

  const saving = waiting ? 'saving' : failed ? 'failed' : 'saved';
  const value = useMemo(
    () => ({ site, change, read, saving, path, go, panel, show, drawn, redraw, inquiries, setInquiries }),
    [site, change, read, saving, path, panel, drawn, redraw, inquiries],
  );
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

/** The page, or the page made for each row of a list, that is in the middle of the screen. */
export function useOpenPage() {
  const { site, path } = useSite();
  const { pages, lists } = site.draft;
  const page = pages.find((p) => p.path === path);
  if (page) return { kind: 'page', page, id: page.id, title: page.title, blocks: page.blocks };
  const list = lists
    .filter((l) => l.detail && path.startsWith(`${l.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return list ? { kind: 'list', list, id: list.id, title: list.name, blocks: list.template } : null;
}

/** An address as it will be saved, or what was typed while it cannot be one. */
export const tidyPath = (text) => {
  try {
    return cleanPath(text);
  } catch {
    return text;
  }
};
