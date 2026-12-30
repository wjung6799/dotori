'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/components/workspace/api';
import { mergeBlocks, normalizeBlocks, trimTrailingEmpty } from '@/lib/workspace/blocks';
import { canonicalJson } from '@/lib/workspace/canonical';

// Keeps the text of one note in step with the server.
//
// Every edit is written to this device first, then sent with the version it started from. If the
// note changed meanwhile, edits to different blocks are combined. Edits to the same block are put to
// the person, with both texts intact.

const draftKey = (id) => `dotori:note:${id}`;
export const localBlocks = (input) =>
  trimTrailingEmpty(normalizeBlocks(input, { newId: () => crypto.randomUUID() }));
const same = (a, b) => canonicalJson(a) === canonicalJson(b);

function readDraft(id) {
  try {
    return JSON.parse(localStorage.getItem(draftKey(id)) ?? 'null');
  } catch {
    return null;
  }
}
function dropDraft(id) {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    // Storage is blocked. There was no draft either.
  }
}

/** Who made a change, in the words of the person looking at the screen. */
const whoChanged = (details, meId) => {
  if (details.updatedVia === 'mcp') return details.updatedWith || 'An AI';
  return details.updatedById === meId ? 'Another window of yours' : details.updatedBy || 'Someone else';
};

/** `read` gives the editor's blocks, `apply` shows other ones. state: saved, saving, offline, error, signed_out, conflict. */
export function useNoteSync({ note, meId, read, apply }) {
  const [state, setState] = useState('saved');
  const [conflict, setConflict] = useState(null);
  const id = note.id;
  const base = useRef({ version: note.version, blocks: note.blocks });
  const dirty = useRef(false);
  const saving = useRef(null);
  const timer = useRef(undefined);
  const retries = useRef(0);
  const blocked = useRef(false);
  const io = useRef({ meId, read, apply });
  useEffect(() => {
    io.current = { meId, read, apply };
  });
  // Retries call the newest save, which cannot name itself while it is being defined.
  const again = useRef(() => {});
  const saveIn = useCallback((ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => again.current(), ms);
  }, []);

  const keepDraft = useCallback(
    (blocks) => {
      try {
        localStorage.setItem(
          draftKey(id),
          JSON.stringify({ baseVersion: base.current.version, base: base.current.blocks, blocks }),
        );
      } catch {
        // Storage is full or blocked. The save itself still goes ahead.
      }
    },
    [id],
  );

  const save = useCallback(
    async (leaving = false) => {
      clearTimeout(timer.current);
      if (blocked.current) return;
      if (saving.current) await saving.current;
      if (!dirty.current) return;
      const run = (async () => {
        const blocks = io.current.read();
        dirty.current = false;
        setState('saving');
        try {
          const body = { baseVersion: base.current.version, blocks };
          // Browsers let a request outlive the page only when it is small.
          const keepalive = leaving && JSON.stringify(body).length < 60_000;
          const { version } = await api(`notes/${id}/body`, { method: 'PUT', body, keepalive });
          base.current = { version, blocks };
          retries.current = 0;
          if (!dirty.current) {
            dropDraft(id);
            setState('saved');
          }
        } catch (error) {
          dirty.current = true;
          if (error.code === 'version_conflict') {
            const { latestBlocks: theirs, latestVersion } = error.details;
            const mine = io.current.read();
            const merged = mergeBlocks(base.current.blocks, mine, theirs);
            if (!merged.conflicts.length) {
              base.current = { version: latestVersion, blocks: theirs };
              io.current.apply(merged.blocks);
              keepDraft(merged.blocks);
              saveIn(0);
              return;
            }
            blocked.current = true;
            keepDraft(mine);
            setState('conflict');
            setConflict({
              mine,
              theirs,
              version: latestVersion,
              blockIds: merged.conflicts,
              who: whoChanged(error.details, io.current.meId),
            });
            return;
          }
          setState(error.code === 'offline' || error.code === 'signed_out' ? error.code : 'error');
          if (error.code === 'offline' || error.code === 'internal') {
            saveIn(Math.min(30_000, 1_500 * 2 ** retries.current++));
          }
        }
      })();
      saving.current = run;
      await run;
      if (saving.current === run) saving.current = null;
    },
    [id, keepDraft, saveIn],
  );
  useEffect(() => {
    again.current = () => void save();
  }, [save]);

  /** Call after every edit the person makes. */
  const changed = useCallback(() => {
    const blocks = io.current.read();
    if (!dirty.current && !saving.current && same(blocks, base.current.blocks)) return;
    dirty.current = true;
    keepDraft(blocks);
    if (blocked.current) return;
    setState((s) => (s === 'offline' || s === 'signed_out' ? s : 'saving'));
    saveIn(700);
  }, [keepDraft, saveIn]);

  /** Shows a newer version from the server. Unsaved edits are not touched; they merge when saved. */
  const receive = useCallback(
    (next) => {
      if (next.version <= base.current.version || blocked.current) return;
      if (dirty.current || saving.current) {
        void save();
        return;
      }
      base.current = { version: next.version, blocks: next.blocks };
      if (!same(io.current.read(), next.blocks)) io.current.apply(next.blocks);
    },
    [save],
  );

  /** Ends a conflict with the chosen text. The other one stays in the note's history. */
  const resolve = useCallback(
    async (choice) => {
      if (!conflict) return;
      const mine = io.current.read();
      let next = conflict.theirs;
      if (choice === 'mine') next = mine;
      if (choice === 'both') {
        // Their text stays in place and yours goes directly below it, block by block.
        const clash = (b) => conflict.blockIds.includes(b.id);
        const renamed = mine.map((b) => (clash(b) ? { ...b, id: crypto.randomUUID() } : b));
        next = mergeBlocks(
          base.current.blocks.filter((b) => !clash(b)),
          renamed,
          conflict.theirs,
        ).blocks;
      } else {
        const lost =
          choice === 'mine' ? { blocks: conflict.theirs, whose: 'theirs' } : { blocks: mine, whose: 'mine' };
        await api(`notes/${id}/body`, { method: 'POST', body: lost });
      }
      base.current = { version: conflict.version, blocks: conflict.theirs };
      blocked.current = false;
      setConflict(null);
      io.current.apply(next);
      dirty.current = !same(next, conflict.theirs);
      if (dirty.current) {
        keepDraft(next);
        await save();
      } else {
        dropDraft(id);
        setState('saved');
      }
    },
    [conflict, id, keepDraft, save],
  );

  // Bring back edits that never reached the server, for example after a crash or a closed laptop.
  useEffect(() => {
    if (note.trashed) return;
    const draft = readDraft(id);
    if (!draft || same(draft.blocks, base.current.blocks)) {
      dropDraft(id);
      return;
    }
    const current = base.current;
    base.current =
      draft.baseVersion === current.version ? current : { version: draft.baseVersion, blocks: draft.base };
    io.current.apply(draft.blocks);
    dirty.current = true;
    void save();
    // Once per note. Later changes come through receive().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const flush = () => void save(true);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
      else if (dirty.current) void save();
    };
    const onOnline = () => {
      retries.current = 0;
      void save();
    };
    const onUnload = (e) => {
      if (!dirty.current) return;
      flush();
      if (!navigator.onLine) e.preventDefault();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onUnload);
      flush();
    };
  }, [save]);

  const retry = useCallback(() => void save(), [save]);
  const known = useCallback(() => base.current.version, []);
  return { state, conflict, changed, receive, resolve, retry, known };
}
