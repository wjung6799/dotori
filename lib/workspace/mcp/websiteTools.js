// What an AI app can do with the public website: read it, change its draft, and ask a person to
// publish. The rules are in lib/website; publishing is refused there for everyone but people, and there is
// no tool for it. Answers families sent through forms are not reachable from here.
import { z } from 'zod';
import { websiteGuide } from '@/lib/website/guide';
import { listFiles } from '@/lib/website/server/files';
import { prepareRelease } from '@/lib/website/server/publish';
import { changeWebsite, compareDraft, getWebsite } from '@/lib/website/server/website';
import { plainText } from '@/lib/website/text';
import { invalid } from '../errors.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const editorUrl = (ctx) => `${ctx.origin}/admin/website`;
const previewUrl = (ctx, path = '') => `${ctx.origin}/admin/website/preview/draft${path}`;
const reviewUrl = (ctx, id) => `${editorUrl(ctx)}/review/${id}`;

const version = z.number().int().describe('version from get_website, read_website or your last change');

/** Enough to say what a section is about without sending all of it. */
const wordsOf = ({ props }) => plainText(String(props.title ?? props.body ?? props.text ?? '')).slice(0, 60);
const section = (b) => [b.id, b.type, wordsOf(b)].filter(Boolean).join(' ');

const MOST_CHANGES = 40;
const cut = (text) => (typeof text === 'string' && text.length > 300 ? `${text.slice(0, 300)}…` : text);
const shownChanges = (changes) => ({
  changes: changes.slice(0, MOST_CHANGES).map((c) => ({
    change: c.kind,
    what: c.what,
    title: c.title,
    ...(c.path ? { path: c.path } : {}),
    ...(c.from ? { from: c.from } : {}),
    ...(c.details.length
      ? { details: c.details.map((d) => ({ ...d, before: cut(d.before), after: cut(d.after) })) }
      : {}),
  })),
  ...(changes.length > MOST_CHANGES ? { more_changes: changes.length - MOST_CHANGES } : {}),
});
const shownProblems = (problems) => ({
  problems: problems.map((p) => ({
    blocks_publishing: p.level === 'stop',
    message: p.message,
    ...(p.where ? { where: p.where } : {}),
  })),
});
const inWords = (changes) =>
  changes.length
    ? changes
        .slice(0, 6)
        .map((c) => `${c.kind} ${c.what} “${c.title}”`)
        .join(', ') + (changes.length > 6 ? ` and ${changes.length - 6} more` : '')
    : 'nothing visitors would notice';

/** What was asked for: by id, by the address of a page, or everything that goes by that name. */
function partsCalled(draft, wanted) {
  const all = [
    ...draft.pages.map((value) => ({ kind: 'page', value, names: [value.path, value.title] })),
    ...draft.tables.map((value) => ({ kind: 'table', value, names: [value.name] })),
    ...draft.lists.map((value) => ({ kind: 'list', value, names: [value.name] })),
    ...draft.forms.map((value) => ({ kind: 'form', value, names: [value.name] })),
  ];
  const name = wanted.trim().toLowerCase();
  const found = all.filter((x) => x.value.id === wanted || x.names.some((n) => n.toLowerCase() === name));
  if (!found.length)
    throw invalid(`There is nothing called "${wanted}" on the website. get_website lists what there is.`);
  return found;
}

/** Cells by the names of their columns, as row.update takes them. */
function readable({ kind, value }) {
  if (kind !== 'table') return { kind, ...value };
  const names = new Map(value.columns.map((c) => [c.id, c.name]));
  return {
    kind,
    ...value,
    rows: value.rows.map((row) => ({
      ...row,
      cells: Object.fromEntries(Object.entries(row.cells).map(([id, cell]) => [names.get(id) ?? id, cell])),
    })),
  };
}

export const websiteTools = [
  {
    name: 'website_guide',
    title: 'How to change the website',
    description:
      'Explains how the school website is made and how to write changes to it, with every section, every operation and an example. Call this before you change the website.',
    needs: 'read',
    input: z.object({}),
    async run() {
      return { summary: 'How to change the website of the school.', text: websiteGuide() };
    },
  },
  {
    name: 'get_website',
    title: 'Look over the website',
    description:
      'Returns an outline of the draft of the public school website and its version: pages with their sections, tables, lists, forms, menu, popup and design. Then read what you need in full with read_website.',
    needs: 'read',
    input: z.object({}),
    async run(ctx) {
      const site = await getWebsite();
      const { draft } = site;
      return {
        summary: `“${draft.name}”, draft version ${site.version}. ${
          !site.live
            ? 'It has not been published yet; visitors see the pages built into the app.'
            : `${site.on ? 'Visitors see' : 'Switched off. The last one published is'} release ${site.live.number}. ${plural(site.changes, 'change')} not published yet.`
        } Send version ${site.version} as base_version.`,
        data: {
          version: site.version,
          url: editorUrl(ctx),
          language: draft.language,
          description: draft.description,
          pages: draft.pages.map((p) => ({
            id: p.id,
            path: p.path,
            title: p.title,
            ...(p.hidden ? { hidden: true } : {}),
            ...(p.language ? { language: p.language } : {}),
            ...(p.versionOf ? { versionOf: p.versionOf } : {}),
            sections: p.blocks.map(section),
          })),
          tables: draft.tables.map((t) => ({
            id: t.id,
            name: t.name,
            ...(t.about ? { about: t.about } : {}),
            columns: t.columns.map((c) => `${c.name} (${c.type})`),
            rows: t.rows.length,
          })),
          lists: draft.lists.map((l) => ({
            id: l.id,
            name: l.name,
            table: l.table,
            rows_shown: site.entries[l.id]?.length ?? 0,
            ...(l.detail ? { path: l.path } : {}),
          })),
          forms: draft.forms.map((f) => ({ id: f.id, name: f.name, kind: f.kind })),
          menu: draft.menu,
          footer: draft.footer,
          announcement: draft.announcement ?? null,
          organization: draft.organization ?? null,
          theme: draft.theme,
          logo: draft.logo,
          icon: draft.icon,
          redirects: draft.redirects,
          ...shownProblems(site.problems),
        },
      };
    },
  },
  {
    name: 'read_website',
    title: 'Read parts of the website',
    description:
      'Returns pages, tables, lists or forms of the website draft in full, exactly as they are, with the ids needed to change them. Read a part before you change it.',
    needs: 'read',
    input: z.object({
      parts: z
        .array(z.string().min(1).max(200))
        .min(1)
        .max(12)
        .describe(
          'Ids from get_website, addresses of pages such as "/about", or names such as "Team". "files" lists all photos and documents',
        ),
    }),
    async run(ctx, { parts }) {
      const { version: now, draft } = await getWebsite();
      const wanted = parts.filter((p) => p !== 'files').flatMap((p) => partsCalled(draft, p));
      const found = [...new Map(wanted.map((x) => [x.value.id, readable(x)])).values()];
      const files =
        parts.includes('files') &&
        (await listFiles()).map((f) => ({
          file_id: f.id,
          name: f.name,
          kind: f.mime === 'application/pdf' ? 'document' : 'photo',
          shows: draft.alts[f.id] ?? '',
        }));
      return {
        summary: `From draft version ${now}. Send it as base_version.`,
        data: { version: now, parts: found, ...(files ? { files } : {}) },
      };
    },
  },
  {
    name: 'update_website',
    title: 'Change the website draft',
    description:
      'Changes the draft of the public website with a list of operations, all or nothing: texts, sections, pages, rows of tables, lists, forms, menu, popup, design. Change only what was asked. Returns what would differ for visitors, before and after. The live website does not change; ask with request_website_publish when you are done.',
    needs: 'write',
    input: z.object({
      base_version: version,
      // Its exact form is left to the check, which says what is wrong with each one. Spelled out here, it
      // would weigh on every conversation, also those that never touch the website.
      operations: z
        .array(z.record(z.string(), z.unknown()))
        .min(1)
        .max(100)
        .describe('[{ "op": "block.update", "blockId": "…", "props": { … } }, …], as website_guide explains'),
      dry_run: z.boolean().optional().describe('true only says what would change, and saves nothing'),
    }),
    async run(ctx, { base_version, operations, dry_run = false }) {
      const saved = await changeWebsite(ctx.actor, {
        baseVersion: base_version,
        operations,
        dryRun: dry_run,
      });
      const stops = saved.problems.filter((p) => p.level === 'stop');
      return {
        summary: `${dry_run ? 'Nothing was saved. This would change' : `Saved as draft version ${saved.version}, not live yet. Changed`}: ${inWords(saved.changes)}.${stops.length ? ` Before it can be published: ${stops.map((p) => p.message).join(' ')}` : ''}`,
        data: {
          version: saved.version,
          ...(Object.keys(saved.ids).length ? { ids: saved.ids } : {}),
          ...shownChanges(saved.changes),
          ...shownProblems(saved.problems),
          preview_url: previewUrl(ctx),
        },
        ...(dry_run ? {} : { log: `Changed the website draft: ${saved.summary}`, link: editorUrl(ctx) }),
      };
    },
  },
  {
    name: 'compare_website',
    title: 'Compare the draft with the live website',
    description:
      'Returns everything in the website draft that visitors do not see yet, also what other people changed, and the address where the office can look at the draft.',
    needs: 'read',
    input: z.object({}),
    async run(ctx) {
      const { version: now, live, changes, problems } = await compareDraft();
      return {
        summary: `${live ? `Compared with release ${live.number}` : 'Not published yet'}: ${inWords(changes)}.`,
        data: {
          version: now,
          ...shownChanges(changes),
          ...shownProblems(problems),
          preview_url: previewUrl(ctx),
        },
      };
    },
  },
  {
    name: 'request_website_publish',
    title: 'Ask to publish the website',
    description:
      'Prepares the current draft for a person to look at and returns the review_url. Give them that link: they compare it there and publish it themselves. You cannot publish. The request holds everything in the draft that is not live yet, also changes other people made.',
    needs: 'write',
    input: z.object({
      base_version: version,
      summary: z
        .string()
        .min(1)
        .max(300)
        .describe('What changed and why, in one or two sentences for the person'),
    }),
    async run(ctx, { base_version, summary }) {
      const { id, number, problems } = await prepareRelease(ctx.actor, { version: base_version, summary });
      const url = reviewUrl(ctx, id);
      return {
        summary: `Not live yet. Release ${number} waits for a person to look at it and publish it: ${url}`,
        data: { release: number, review_url: url, ...shownProblems(problems) },
        log: 'Asked to publish the website',
        link: url,
      };
    },
  },
];
