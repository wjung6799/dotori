'use client';

import {
  BlockNoteSchema,
  createBulletListItemBlockSpec,
  createCheckListItemBlockSpec,
  createCodeBlockSpec,
  createDividerBlockSpec,
  createFileBlockSpec,
  createHeadingBlockSpec,
  createImageBlockSpec,
  createNumberedListItemBlockSpec,
  createParagraphBlockSpec,
  createQuoteBlockSpec,
  createTableBlockSpec,
  createToggleListItemBlockSpec,
} from '@blocknote/core';
import { createReactBlockSpec } from '@blocknote/react';
import DashboardBlock from './DashboardBlock';
import NoteLinkBlock from './NoteLinkBlock';

// The blocks a note can hold. lib/workspace/blocks.js has the same list for saving; a block must be
// in both.
const noteLink = createReactBlockSpec(
  { type: 'noteLink', propSchema: { noteId: { default: '' } }, content: 'none' },
  { render: ({ block }) => <NoteLinkBlock noteId={block.props.noteId} /> },
);
const dashboard = createReactBlockSpec(
  { type: 'dashboard', propSchema: { dashboardId: { default: '' } }, content: 'none' },
  // Not selectable: clicks inside belong to the dashboard, not to the note around it.
  {
    meta: { selectable: false },
    render: ({ block }) => <DashboardBlock dashboardId={block.props.dashboardId} />,
  },
);

export const noteSchema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: createParagraphBlockSpec(),
    heading: createHeadingBlockSpec({ levels: [1, 2, 3] }),
    bulletListItem: createBulletListItemBlockSpec(),
    numberedListItem: createNumberedListItemBlockSpec(),
    checkListItem: createCheckListItemBlockSpec(),
    toggleListItem: createToggleListItemBlockSpec(),
    quote: createQuoteBlockSpec(),
    codeBlock: createCodeBlockSpec(),
    divider: createDividerBlockSpec(),
    table: createTableBlockSpec(),
    image: createImageBlockSpec(),
    file: createFileBlockSpec(),
    noteLink: noteLink(),
    dashboard: dashboard(),
  },
});
