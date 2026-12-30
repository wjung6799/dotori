// What an AI app can do with notes. The work itself, and every rule about it, is in ../notes.js.
import { z } from 'zod';
import { API_BLOCK_TYPES, apiToBlock, blockToApi } from '../blocks.js';
import { listDashboards } from '../dashboards.js';
import { invalid, WorkspaceError } from '../errors.js';
import { blocksToMarkdown, markdownToApi } from '../markdown.js';
import * as notes from '../notes.js';

const noteUrl = (ctx, id) => `${ctx.origin}/admin/notes/${id}`;
const called = (note) => `“${note.title || 'Untitled'}”`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const noteId = z.string().max(40).describe('note_id from list_notes or search_notes');
const icon = z.string().max(16).describe('One emoji');
const markdown = z
  .string()
  .max(400_000)
  .describe(
    'Text in Markdown: headings, lists (indent to nest), - [ ] check boxes, > quotes, tables, ``` code, ---, **bold**, *italic*, ~~strike~~, `code`, [links](https://…)',
  );
const blockFields = {
  text: z
    .string()
    .max(100_000)
    .optional()
    .describe('Light Markdown inside the text: **bold**, *italic*, [link](https://…)'),
  level: z.number().int().min(1).max(3).optional().describe('For heading'),
  checked: z.boolean().optional().describe('For check_list_item'),
  language: z.string().max(40).optional().describe('For code'),
  rows: z.array(z.array(z.string())).optional().describe('For table: every row as a list of cells'),
  header: z.boolean().optional().describe('For table: the first row is a header (default)'),
  note_id: z.string().max(40).optional().describe('For note_link: shows a link to that note'),
  dashboard_id: z
    .string()
    .max(40)
    .optional()
    .describe('For dashboard: shows that dashboard, live, inside the note'),
  file_id: z.string().max(40).optional().describe('For image and file: one that is already in a note'),
  caption: z.string().max(2_000).optional().describe('For image and file'),
};
const blockType = z.enum(API_BLOCK_TYPES);
const blocks = z
  .array(
    z.object({
      type: blockType,
      ...blockFields,
      children: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe('Blocks nested inside, in the same form'),
    }),
  )
  .max(1_000);
const place = {
  after: z.string().optional().describe('Right after this block id'),
  before: z.string().optional().describe('Right before this block id'),
  parent: z.string().optional().describe('Nested inside this block id'),
  position: z
    .enum(['start', 'end'])
    .optional()
    .describe('Without after or before: at the start or the end (default)'),
};

/** Content may come as Markdown or as blocks. */
function contentOf({ markdown: text, blocks: list }, needed) {
  if (text !== undefined && list !== undefined) throw invalid('Send either markdown or blocks, not both.');
  if (text === undefined && list === undefined && needed)
    throw invalid('Send the content as markdown or blocks.');
  return text !== undefined ? markdownToApi(text) : (list ?? []);
}

const summaryOf = (ctx, note) => ({
  note_id: note.id,
  title: note.title,
  ...(note.icon ? { icon: note.icon } : {}),
  parent_id: note.parentId,
  version: note.version,
  updated_at: note.updatedAt,
  updated_by: note.updatedVia === 'mcp' ? `${note.updatedWith} (for ${note.updatedBy})` : note.updatedBy,
  url: noteUrl(ctx, note.id),
});

/** A conflict answers with what to do next, not with the whole note in the editor's own format. */
async function orReread(run) {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof WorkspaceError) || error.code !== 'version_conflict') throw error;
    throw new WorkspaceError(
      'version_conflict',
      'Somebody changed this note after you read it, so nothing was written. Call get_note again, keep their change, and make yours on top of it.',
      { latest_version: error.details.latestVersion, changed_by: error.details.updatedBy },
    );
  }
}

export const noteTools = [
  {
    name: 'list_notes',
    title: 'List notes',
    description: 'Lists every note as an outline with its note_id, showing which note is inside which.',
    needs: 'read',
    input: z.object({}),
    async run(ctx) {
      const { notes: all } = await notes.listNotes(ctx.actor);
      const known = new Set(all.map((n) => n.id));
      const inside = Map.groupBy(all, (n) => (known.has(n.parentId) ? n.parentId : null));
      const lines = [];
      const write = (parentId, depth) => {
        for (const n of inside.get(parentId) ?? []) {
          lines.push(
            `${'  '.repeat(depth)}- ${n.icon ? `${n.icon} ` : ''}${n.title || 'Untitled'} [${n.id}]`,
          );
          write(n.id, depth + 1);
        }
      };
      write(null, 0);
      return { summary: `${plural(all.length, 'note')}.`, text: lines.join('\n') };
    },
  },
  {
    name: 'search_notes',
    title: 'Search notes',
    description:
      'Finds notes by the words in their title or text, in any language. All the words must appear. If several notes could be the one meant, ask the person which.',
    needs: 'read',
    input: z.object({ query: z.string().min(1).max(200), limit: z.number().int().min(1).max(50).optional() }),
    async run(ctx, { query, limit = 15 }) {
      const found = await notes.searchNotes(ctx.actor, query, limit);
      return {
        summary: `${plural(found.length, 'note')} found for “${query}”.`,
        data: found.map((n) => ({
          note_id: n.id,
          title: n.title,
          ...(n.path.length ? { inside: n.path.join(' / ') } : {}),
          snippet: n.snippet,
          updated_at: n.updatedAt,
          url: noteUrl(ctx, n.id),
        })),
      };
    },
  },
  {
    name: 'get_note',
    title: 'Read a note',
    description:
      'Reads a note. As blocks (default) every block comes with its id, which edit_note needs. As markdown it is shorter and easier to read, for when you will not edit it.',
    needs: 'read',
    input: z.object({
      note_id: noteId,
      as: z.enum(['blocks', 'markdown']).optional(),
      version_id: z.string().max(40).optional().describe('An earlier version, from list_note_versions'),
    }),
    async run(ctx, { note_id, as = 'blocks', version_id }) {
      const note = await notes.getNote(ctx.actor, note_id);
      if (note.trashed)
        throw new WorkspaceError('not_found', 'This note is in the trash. restore_note brings it back.');
      const shown = version_id ? await notes.getVersion(note_id, version_id) : note;
      const { notes: all } = await notes.listNotes(ctx.actor);
      const byId = new Map(all.map((n) => [n.id, n]));
      const about = {
        ...summaryOf(ctx, note),
        ...(version_id
          ? { title: shown.title, version_id, note: 'This is an earlier version, not the note as it is now.' }
          : {}),
        notes_inside: all
          .filter((n) => n.parentId === note.id)
          .map((n) => ({ note_id: n.id, title: n.title })),
      };
      const result = {
        summary: `${called(shown)}, version ${note.version}.`,
        log: `Read ${called(note)}`,
        link: noteUrl(ctx, note.id),
      };
      if (as === 'blocks') return { ...result, data: { ...about, blocks: shown.blocks.map(blockToApi) } };
      const dashboards = new Map((await listDashboards()).map((d) => [d.id, d.name]));
      return {
        ...result,
        data: about,
        text: blocksToMarkdown(shown.blocks, {
          note: (id) => ({ title: byId.get(id)?.title, url: noteUrl(ctx, id) }),
          dashboard: (id) => ({
            title: dashboards.get(id) ?? 'Dashboard',
            url: `${ctx.origin}/admin/dashboards/${id}`,
          }),
        }),
      };
    },
  },
  {
    name: 'create_note',
    title: 'Create a note',
    description:
      'Creates a note, at the top or inside another note. Write the content as markdown; use blocks only for what Markdown cannot say, such as a toggle, a link to a note or a dashboard.',
    needs: 'write',
    input: z.object({
      title: z.string().min(1).max(300),
      icon: icon.optional(),
      parent_id: z.string().max(40).optional().describe('The note to put it in. Leave out for the top.'),
      markdown: markdown.optional(),
      blocks: blocks.optional(),
    }),
    async run(ctx, input) {
      const list = contentOf(input, false);
      const note = await notes.createNote(ctx.actor, {
        title: input.title,
        icon: input.icon,
        parentId: input.parent_id ?? null,
        blocks: notes.guard(() => list.map((b) => apiToBlock(b))),
      });
      const link = noteUrl(ctx, note.id);
      return {
        summary: `Created ${called(note)}: ${link}`,
        data: summaryOf(ctx, note),
        log: `Created ${called(note)}`,
        link,
      };
    },
  },
  {
    name: 'edit_note',
    title: 'Edit a note',
    description:
      'Adds, changes, moves or deletes single blocks and leaves the rest of the note as it is. The operations run in order, all of them or none. Needs the version from get_note: if somebody changed the note since, nothing is written and you get version_conflict.',
    needs: 'write',
    destructive: true,
    input: z.object({
      note_id: noteId,
      base_version: z.number().int().min(1).describe('version from get_note'),
      operations: z
        .array(
          z.discriminatedUnion('op', [
            z.object({
              op: z.literal('update'),
              block_id: z.string(),
              block: z
                .object({ type: blockType.optional(), ...blockFields })
                .describe('Only the fields to change'),
            }),
            z.object({
              op: z.literal('insert'),
              markdown: markdown.optional(),
              blocks: blocks.optional(),
              ...place,
            }),
            z.object({ op: z.literal('delete'), block_ids: z.array(z.string()).min(1).max(1_000) }),
            z.object({ op: z.literal('move'), block_id: z.string(), ...place }),
          ]),
        )
        .min(1)
        .max(200),
      summary: z
        .string()
        .max(200)
        .optional()
        .describe('What you changed, in a few words the staff will see in the history'),
    }),
    async run(ctx, { note_id, base_version, operations, summary }) {
      const { note, changes } = await orReread(() =>
        notes.editBlocks(ctx.actor, note_id, {
          baseVersion: base_version,
          operations: operations.map((o) => (o.op === 'insert' ? { ...o, blocks: contentOf(o, true) } : o)),
          summary: summary ?? '',
        }),
      );
      const link = noteUrl(ctx, note.id);
      const counts = `${changes.added.length} added, ${changes.changed.length} changed, ${changes.removed.length} removed`;
      return {
        summary: `Saved ${called(note)} as version ${note.version}: ${counts}. The staff can undo this in the note. ${link}`,
        data: {
          ...summaryOf(ctx, note),
          added: changes.added,
          changed: changes.changed,
          removed: changes.removed,
        },
        log: `Changed ${called(note)}: ${summary || counts}`,
        link,
      };
    },
  },
  {
    name: 'update_note',
    title: 'Rename or move a note',
    description: 'Changes the title or icon of a note, or where it is. For its content use edit_note.',
    needs: 'write',
    input: z.object({
      note_id: noteId,
      title: z.string().min(1).max(300).optional(),
      icon: icon.or(z.literal('')).optional(),
      parent_id: z
        .string()
        .max(40)
        .nullable()
        .optional()
        .describe('Move it into this note, or to the top with null'),
      before_id: z
        .string()
        .max(40)
        .optional()
        .describe('Put it before this note, which is in the same place'),
    }),
    async run(ctx, { note_id, title, icon: emoji, parent_id, before_id }) {
      let note = await notes.getNote(ctx.actor, note_id);
      const done = [];
      if (title !== undefined || emoji !== undefined) {
        const was = called(note);
        note = await notes.updateNote(ctx.actor, note_id, { title, icon: emoji });
        done.push(
          title === undefined ? `Changed the icon of ${called(note)}` : `Renamed ${was} to ${called(note)}`,
        );
      }
      if (parent_id !== undefined || before_id !== undefined) {
        note = await notes.moveNote(ctx.actor, note_id, {
          parentId: parent_id === undefined ? note.parentId : parent_id,
          beforeId: before_id ?? null,
        });
        done.push(`Moved ${called(note)}`);
      }
      if (!done.length) throw invalid('Say what to change: title, icon, parent_id or before_id.');
      const link = noteUrl(ctx, note.id);
      return {
        summary: `${done.join('. ')}. ${link}`,
        data: summaryOf(ctx, note),
        log: done.join('. '),
        link,
      };
    },
  },
  {
    name: 'trash_note',
    title: 'Move a note to the trash',
    description:
      'Moves a note, with the notes inside it, to the trash. restore_note brings it back. Nothing is deleted for good; only a person can do that.',
    needs: 'write',
    destructive: true,
    input: z.object({ note_id: noteId }),
    async run(ctx, { note_id }) {
      const note = await notes.getNote(ctx.actor, note_id);
      const { count } = await notes.trashNote(ctx.actor, note_id);
      const done = `Moved ${called(note)}${count > 1 ? ` and ${plural(count - 1, 'note')} inside it` : ''} to the trash`;
      return { summary: `${done}. restore_note brings it back.`, log: done, link: noteUrl(ctx, note_id) };
    },
  },
  {
    name: 'restore_note',
    title: 'Bring a note back from the trash',
    description: 'Brings a note back from the trash, with the notes inside it.',
    needs: 'write',
    input: z.object({ note_id: z.string().max(40) }),
    async run(ctx, { note_id }) {
      const { movedToTop } = await notes.restoreNote(ctx.actor, note_id);
      const note = await notes.getNote(ctx.actor, note_id);
      const link = noteUrl(ctx, note_id);
      return {
        summary: `Brought back ${called(note)}${movedToTop ? '. The note it was in is gone, so it is at the top now' : ''}. ${link}`,
        data: summaryOf(ctx, note),
        log: `Brought back ${called(note)} from the trash`,
        link,
      };
    },
  },
  {
    name: 'list_note_versions',
    title: 'See the history of a note',
    description: 'Lists earlier versions of a note, newest first, with who changed it and how.',
    needs: 'read',
    input: z.object({ note_id: noteId }),
    async run(ctx, { note_id }) {
      const versions = await notes.listVersions(note_id);
      return {
        summary: `${plural(versions.length, 'version')}.`,
        data: versions.map((v) => ({
          version_id: v.id,
          at: v.at,
          by: v.via === 'mcp' ? `${v.with} (for ${v.by})` : v.by,
          title: v.title,
          ...(v.summary ? { what: v.summary } : {}),
          ...(v.now ? { now: true } : {}),
        })),
      };
    },
  },
  {
    name: 'restore_note_version',
    title: 'Go back to an earlier version of a note',
    description:
      'Makes the note say what it said in an earlier version. This is saved as a new version, so it can be undone as well.',
    needs: 'write',
    destructive: true,
    input: z.object({ note_id: noteId, version_id: z.string().max(40).describe('From list_note_versions') }),
    async run(ctx, { note_id, version_id }) {
      const note = await orReread(() => notes.restoreVersion(ctx.actor, note_id, version_id));
      const link = noteUrl(ctx, note.id);
      return {
        summary: `${called(note)} is back at the earlier version, saved as version ${note.version}. ${link}`,
        data: summaryOf(ctx, note),
        log: `Took ${called(note)} back to an earlier version`,
        link,
      };
    },
  },
];
