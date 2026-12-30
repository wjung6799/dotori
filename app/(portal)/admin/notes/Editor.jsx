'use client';

import { SideMenuExtension } from '@blocknote/core/extensions';
import { BlockNoteView } from '@blocknote/mantine';
import {
  BlockColorsItem,
  DragHandleMenu,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  useBlockNoteEditor,
  useComponentsContext,
  useCreateBlockNote,
  useExtensionState,
} from '@blocknote/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { attempt, toast } from '@/components/workspace/ui';
import { fileIdFromUrl, walk } from '@/lib/workspace/blocks';
import { canonicalJson } from '@/lib/workspace/canonical';
import { safeHref } from '@/lib/workspace/inline';
import ConflictBar from './ConflictBar';
import { PickDashboard, PickNote } from './Pickers';
import { noteSchema } from './schema';
import { slashItems } from './slashItems';
import { fileSrc, uploadNoteFile } from './upload';
import { localBlocks, useNoteSync } from './useNoteSync';

const WRITE = 'Write, or press / to add something';
const own = (block) => canonicalJson([block.type, block.props, block.content ?? null]);
const asBlock = (file) => ({
  type: file.image ? 'image' : 'file',
  props: { url: file.url, name: file.name },
});

/**
 * The text of a note. It loads only in the browser. `handle` lets the title move the cursor here,
 * and lets the page hand over a newer version from the server.
 */
export default function Editor({ note, meId, editable, onState, onNewNote, handle }) {
  const router = useRouter();
  const root = useRef(null);
  const applying = useRef(false);
  const [picking, setPicking] = useState(null); // 'note' | 'dashboard'
  const [initial] = useState(() => note.blocks);

  const editor = useCreateBlockNote({
    schema: noteSchema,
    initialContent: initial.length ? initial : undefined,
    uploadFile: async (file, blockId) => {
      try {
        return asBlock(await uploadNoteFile(file));
      } catch (error) {
        toast(error.message, { tone: 'err' });
        // Take away the empty frame a dropped or pasted file leaves behind.
        setTimeout(() => blockId && editor.getBlock(blockId) && editor.removeBlocks([blockId]));
        throw error;
      }
    },
    resolveFileUrl: async (url) => fileSrc(url),
    placeholders: {
      default: WRITE,
      emptyDocument: WRITE,
      heading: 'Heading',
      bulletListItem: 'List',
      numberedListItem: 'List',
      checkListItem: 'To do',
      toggleListItem: 'Toggle',
      quote: 'Quote',
    },
    links: {
      isValidLink: (href) => safeHref(href) !== null,
      onClick: (event) => {
        const href = event.target.closest?.('a')?.getAttribute('href');
        if (!href) return false;
        const url = new URL(href, window.location.origin);
        event.preventDefault();
        if (url.origin === window.location.origin && !event.metaKey && !event.ctrlKey)
          router.push(url.pathname + url.search);
        else window.open(url, '_blank', 'noopener,noreferrer');
        return true;
      },
    },
    domAttributes: { editor: { 'aria-label': 'Note', spellcheck: 'true' } },
  });

  const read = useCallback(() => localBlocks(editor.document), [editor]);

  /** Shows other blocks, touching only what differs so the cursor and scroll stay put. */
  const apply = useCallback(
    (blocks) => {
      const current = localBlocks(editor.document);
      const before = new Map([...walk(current)].map(({ block }) => [block.id, own(block)]));
      const cursor = editor.isFocused() ? editor.getTextCursorPosition().block.id : null;
      const order = (list) => list.map((b) => [b.id, order(b.children)]);
      const differs = (block) => before.get(block.id) !== own(block);
      applying.current = true;
      try {
        if (canonicalJson(order(current)) === canonicalJson(order(blocks))) {
          for (const { block } of walk(blocks)) {
            if (differs(block))
              editor.updateBlock(block.id, { type: block.type, props: block.props, content: block.content });
          }
        } else {
          editor.replaceBlocks(editor.document, blocks.length ? blocks : [{ type: 'paragraph' }]);
          if (cursor && editor.getBlock(cursor)) editor.setTextCursorPosition(cursor, 'end');
        }
      } finally {
        applying.current = false;
      }
      requestAnimationFrame(() => {
        for (const { block } of walk(blocks)) {
          if (!differs(block)) continue;
          const element = root.current?.querySelector(
            `[data-node-type="blockOuter"][data-id="${CSS.escape(block.id)}"]`,
          );
          element?.classList.add('just-changed');
          setTimeout(() => element?.classList.remove('just-changed'), 2_500);
        }
      });
    },
    [editor],
  );

  const { state, conflict, changed, receive, resolve, retry, known } = useNoteSync({
    note,
    meId,
    read,
    apply,
  });
  useEffect(() => onState(state, retry), [state, retry, onState]);

  const focusStart = useCallback(() => {
    // Right after loading, the text is not on the page yet, and for a moment after that it can lose
    // the cursor again. So this looks until the cursor has stayed for a few frames.
    let tries = 90;
    let stayed = 0;
    const look = () => {
      const text = root.current?.querySelector('.bn-editor');
      if (text?.contains(document.activeElement)) stayed += 1;
      else if (text) {
        stayed = 0;
        editor.focus();
        const first = editor.document[0];
        if (first) editor.setTextCursorPosition(first.id, 'start');
      }
      if (stayed < 3 && tries--) requestAnimationFrame(look);
    };
    look();
  }, [editor]);
  useImperativeHandle(handle, () => ({ focusStart, receive, known, read }), [
    focusStart,
    receive,
    known,
    read,
  ]);

  /** Puts a block where the cursor is, in place of the empty line the "/" menu was opened on. */
  const place = (blocks, at) => {
    const current = (at && editor.getBlock(at)) || editor.getTextCursorPosition().block;
    const empty = current.type === 'paragraph' && Array.isArray(current.content) && !current.content.length;
    if (empty) editor.replaceBlocks([current.id], [...blocks, { type: 'paragraph' }]);
    else editor.insertBlocks(blocks, current.id, 'after');
  };

  const choose = (accept) => {
    const at = editor.getTextCursorPosition().block.id;
    const input = Object.assign(document.createElement('input'), { type: 'file', accept, multiple: true });
    input.onchange = () =>
      void attempt(async () => {
        toast('Uploading…');
        const files = [];
        for (const file of input.files) files.push(asBlock(await uploadNoteFile(file)));
        place(files, at);
        toast(files.length === 1 ? 'Added.' : `Added ${files.length} files.`);
      });
    input.click();
  };

  const actions = {
    image: () => choose('image/*'),
    file: () => choose(''),
    newNote: () => {
      const at = editor.getTextCursorPosition().block.id;
      void onNewNote((id) => place([{ type: 'noteLink', props: { noteId: id } }], at));
    },
    linkNote: () => setPicking('note'),
    dashboard: () => setPicking('dashboard'),
  };

  // Pictures copied from other websites point at those websites. The note keeps the link instead:
  // the picture itself would vanish from here the day it is taken down there.
  const keepLinks = () => {
    for (const { block } of walk(editor.document)) {
      const { url, name } = block.props;
      if ((block.type !== 'image' && block.type !== 'file') || !url || fileIdFromUrl(url)) continue;
      const href = safeHref(url);
      editor.updateBlock(block.id, {
        type: 'paragraph',
        content: href ? [{ type: 'link', href, content: name || 'Picture from the web' }] : [],
      });
    }
  };

  return (
    <div ref={root} className="note-editor">
      {conflict ? (
        <ConflictBar conflict={conflict} onResolve={(choice) => attempt(() => resolve(choice))} />
      ) : null}
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme="light"
        slashMenu={false}
        sideMenu={false}
        filePanel={false}
        emojiPicker={false}
        comments={false}
        onChange={() => {
          if (applying.current || !editable) return;
          keepLinks();
          changed();
        }}
      >
        {editable ? <SideMenuController sideMenu={Handle} /> : null}
        <SuggestionMenuController
          triggerCharacter="/"
          getItems={async (query) => slashItems(editor, actions, query)}
        />
      </BlockNoteView>
      <PickNote
        open={picking === 'note'}
        title="Link to a note"
        without={note.id}
        onClose={() => setPicking(null)}
        onPick={(id) => place([{ type: 'noteLink', props: { noteId: id } }])}
      />
      <PickDashboard
        open={picking === 'dashboard'}
        onClose={() => setPicking(null)}
        onPick={(id) => place([{ type: 'dashboard', props: { dashboardId: id } }])}
      />
    </div>
  );
}

const Handle = (props) => <SideMenu {...props} dragHandleMenu={BlockMenu} />;

/** The menu on a block's handle. */
function BlockMenu() {
  const MenuItem = useComponentsContext().Generic.Menu.Item;
  const editor = useBlockNoteEditor();
  const blockId = useExtensionState(SideMenuExtension, { selector: (state) => state?.blockId });
  const block = blockId ? editor.getBlock(blockId) : undefined;
  if (!block) return null;
  // A copy needs its own ids all the way down, or an AI's edit would hit the original.
  const copy = ({ id, children, ...rest }) => ({ ...rest, children: children?.map(copy) });
  return (
    <DragHandleMenu>
      <MenuItem
        className="bn-menu-item"
        onClick={() => editor.insertBlocks([copy(block)], block.id, 'after')}
      >
        Duplicate
      </MenuItem>
      <BlockColorsItem>Color</BlockColorsItem>
      <RemoveBlockItem>Delete</RemoveBlockItem>
    </DragHandleMenu>
  );
}
