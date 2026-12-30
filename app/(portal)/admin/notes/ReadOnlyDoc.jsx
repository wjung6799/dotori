'use client';

import { BlockNoteView } from '@blocknote/mantine';
import { useCreateBlockNote } from '@blocknote/react';
import { useEffect, useRef } from 'react';
import { noteSchema } from './schema';
import { fileSrc } from './upload';

/** An earlier version, drawn like the note itself. Blocks in `marks` carry a line in the margin. */
export default function ReadOnlyDoc({ blocks, marks }) {
  const root = useRef(null);
  const editor = useCreateBlockNote({
    schema: noteSchema,
    initialContent: blocks.length ? blocks : undefined,
    resolveFileUrl: async (url) => fileSrc(url),
    placeholders: { default: '', emptyDocument: 'This version was empty' },
  });
  useEffect(() => {
    const show = () => {
      for (const element of root.current?.querySelectorAll('[data-node-type="blockOuter"]') ?? []) {
        element.dataset.mark = marks.get(element.dataset.id) ?? '';
      }
    };
    show();
    // The editor draws a moment later than React does.
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [marks]);
  return (
    <div ref={root} className="note-editor read-only">
      <BlockNoteView
        editor={editor}
        editable={false}
        theme="light"
        sideMenu={false}
        slashMenu={false}
        formattingToolbar={false}
        linkToolbar={false}
        filePanel={false}
        tableHandles={false}
        emojiPicker={false}
        comments={false}
      />
    </div>
  );
}
