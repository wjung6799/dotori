// What an AI app can do with dashboards: read them, try them out, and hand in a draft. Publishing
// is left to a person on purpose; ../dashboards.js refuses it from here. There is no tool for it.
import { z } from 'zod';
import { dashboardGuide } from '../dashboard/guide.js';
import { dashboardWords } from '../dashboard/words.js';
import * as dashboards from '../dashboards.js';
import { invalid } from '../errors.js';
import { schoolSources } from '../school.js';
import { describeSources, howToAsk } from './schoolTools.js';

const urlOf = (ctx, id) => `${ctx.origin}/admin/dashboards/${id}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const dashboardId = z.string().max(40).describe('dashboard_id from list_dashboards');
// Its exact form is left to the check, which lists everything that is wrong with it in one go. Spelled
// out here, it would be a third of all that an AI app has to read before anybody has asked for a dashboard.
const definitionShape = z
  .record(z.string(), z.unknown())
  .describe('{ "params"?, "queries", "layout" }, written as get_dashboard_guide explains');

const draftOf = (draft) =>
  draft && {
    by: draft.with ? `${draft.with} (for ${draft.by})` : draft.by,
    at: draft.at,
    summary: draft.summary,
    ...(draft.definition ? { definition: draft.definition } : {}),
  };

/** What people will see, for checking the figures before handing anything in. */
const shown = (definition, data, rows) =>
  `What it shows right now:\n${dashboardWords(definition, data, rows)}`;
const warned = (warnings) => (warnings.length ? `Note: ${warnings.join(' ')}` : null);

export const dashboardTools = [
  {
    name: 'list_dashboards',
    title: 'List dashboards',
    description:
      'Lists the dashboards of the office with their ids. To show one inside a note, use its id in a dashboard block.',
    needs: 'read',
    input: z.object({}),
    async run(ctx) {
      const list = await dashboards.listDashboards();
      return {
        summary: list.length ? plural(list.length, 'dashboard') : 'There are no dashboards yet.',
        data: list.map((d) => ({
          dashboard_id: d.id,
          name: d.name,
          ...(d.description ? { description: d.description } : {}),
          published: d.published,
          draft_waiting: Boolean(d.draft),
          updated_at: d.updatedAt,
          url: urlOf(ctx, d.id),
        })),
      };
    },
  },
  {
    name: 'get_dashboard',
    title: 'Read a dashboard',
    description:
      'Returns what a dashboard is made of (params, queries, layout), its draft if one is waiting, and the revision to pass to save_dashboard_draft. For the figures it shows, use preview_dashboard.',
    needs: 'read',
    input: z.object({ dashboard_id: dashboardId }),
    async run(ctx, { dashboard_id }) {
      const d = await dashboards.getDashboard(dashboard_id, { definitions: true });
      return {
        summary: `“${d.name}”${d.published ? '' : ', not published yet'}${d.trashed ? ', in the trash' : ''}. ${d.draft ? 'A draft is waiting for a person to look at it.' : 'No draft is waiting.'}`,
        data: {
          dashboard_id: d.id,
          name: d.name,
          description: d.description,
          revision: d.revision,
          url: urlOf(ctx, d.id),
          definition: d.live?.definition ?? null,
          draft: draftOf(d.draft),
        },
      };
    },
  },
  {
    name: 'get_dashboard_guide',
    title: 'How to make a dashboard',
    description:
      'Explains how a dashboard is written, with every part and setting and an example, and then all that describe_school_data says. Call this before you write or change a dashboard.',
    needs: 'school',
    input: z.object({}),
    async run() {
      return {
        summary: 'How to write a dashboard for Dotori.',
        text: `${dashboardGuide()}\n\nThe school's records\n${describeSources(await schoolSources())}\n\n${howToAsk()}`,
      };
    },
  },
  {
    name: 'preview_dashboard',
    title: 'Try out a dashboard',
    description:
      'Runs a dashboard on the live records and returns what people would see, as text. Send a definition you are working on, or the id of a dashboard that exists. Nothing is saved.',
    needs: 'school',
    input: z.object({
      definition: definitionShape.optional(),
      dashboard_id: dashboardId.optional().describe('Instead of a definition: one that exists'),
      show: z.enum(['live', 'draft']).optional().describe('With dashboard_id: which of the two'),
      set: z
        .record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean(), z.null()]))
        .optional()
        .describe('Sets its controls: { "term": "Fall 2026" }'),
    }),
    async run(ctx, { definition, dashboard_id, show = 'live', set: given }) {
      if (Boolean(definition) === Boolean(dashboard_id))
        throw invalid('Send either a definition or a dashboard_id.');
      if (dashboard_id) {
        const view = await dashboards.viewDashboard(dashboard_id, { show, given });
        return {
          summary: `The ${show === 'draft' ? 'waiting draft' : 'live version'}, on today's records.`,
          text: shown(view.definition, view.data),
          log: 'Looked at the figures of a dashboard',
          link: urlOf(ctx, dashboard_id),
        };
      }
      const {
        problems,
        warnings,
        definition: full,
        data,
      } = await dashboards.tryDefinition(definition, given);
      if (problems.length)
        throw invalid(`This does not work yet. ${plural(problems.length, 'problem')} found.`, { problems });
      return {
        summary: 'This works.',
        text: [warned(warnings), shown(full, data)].filter(Boolean).join('\n\n'),
        log: 'Tried out a dashboard',
      };
    },
  },
  {
    name: 'save_dashboard_draft',
    title: 'Hand in a dashboard',
    description:
      'Saves a new dashboard, or a change to one, as a draft. The office keeps seeing the published version until a person has looked at the draft and published it, so give them the link that comes back. To change a dashboard, send its dashboard_id, the revision from get_dashboard, and the whole new definition.',
    needs: ['write', 'school'],
    input: z.object({
      dashboard_id: dashboardId.optional().describe('Only to change one that exists'),
      revision: z.number().int().optional().describe('With dashboard_id: the revision you started from'),
      name: z.string().max(120).optional().describe('For a new one: two or three words'),
      description: z.string().max(300).optional().describe('For a new one: one sentence on what it is for'),
      summary: z
        .string()
        .min(1)
        .max(300)
        .describe('What you made or changed, in one sentence. People read it before they publish'),
      definition: definitionShape,
    }),
    async run(ctx, { dashboard_id, revision, name, description, summary, definition }) {
      if (dashboard_id && revision === undefined)
        throw invalid('Send the revision that get_dashboard gave you, so that nobody’s change gets lost.');
      if (!dashboard_id && !name?.trim()) throw invalid('Give a new dashboard a name.');
      const saved = await dashboards.saveDraft(ctx.actor, {
        id: dashboard_id,
        revision,
        name,
        description,
        summary,
        definition,
      });
      const { id, name: called } = saved.dashboard;
      return {
        summary: `The draft of “${called}” is saved. It is not live yet: ask the person to look at it and publish it.`,
        data: {
          dashboard_id: id,
          revision: saved.dashboard.revision,
          review_url: `${urlOf(ctx, id)}?review=1`,
        },
        text: [warned(saved.warnings), shown(saved.definition, saved.data, 4)].filter(Boolean).join('\n\n'),
        log: `${dashboard_id ? 'Suggested a change to' : 'Made'} the dashboard “${called}”`,
        link: `${urlOf(ctx, id)}?review=1`,
      };
    },
  },
];
