// Looking up school records. There is no tool that changes one, and ../school.js has no way to.
import { z } from 'zod';
import { invalid, WorkspaceError } from '../errors.js';
import { RANGES, today } from '../query/dates.js';
import { newEnv, normalizeQuery, QueryError, queryOrder, runQuery } from '../query/engine.js';
import { BudgetError, FormulaError, FUNCTIONS } from '../query/formula.js';
import { present } from '../query/present.js';
import { queryShape } from '../query/shape.js';
import { schoolSources, TERM_WORDS } from '../school.js';
import { SITE_TIMEZONE } from '@/lib/slots';

const ROWS = 100;
const MAX_CHARS = 60_000;

const TYPE = {
  title: 'text',
  text: 'text',
  number: 'number',
  date: 'date',
  checkbox: 'yes/no',
  select: 'choice',
};

/** The sources, fields and choices an AI needs to know to ask a question, as plain text. */
export function describeSources(sources, only) {
  return [...sources.values()]
    .filter((s) => !only || only.includes(s.id))
    .map((s) => {
      const fields = [...s.properties.values()].map((p) => {
        const type =
          p.type === 'relation'
            ? `link to ${p.one ? 'one of' : 'several'} ${p.of}`
            : p.format === 'currency'
              ? 'US dollars'
              : TYPE[p.type];
        const choices =
          p.type === 'select'
            ? ` One of: ${p.options.map((o) => (o.also?.length ? `${o.name} (${o.also.join(', ')})` : o.name)).join(', ')}.`
            : '';
        return `  ${p.id} (${type}): ${p.means}.${choices}`;
      });
      return `${s.id}: ${s.about} ${s.rows.length} records.\n${fields.join('\n')}`;
    })
    .join('\n\n');
}

/** How to put a question. Dashboards ask in the same way, so their guide says this too. */
export const howToAsk = () => `How to ask
- Follow a link with a dot: family.email, class.schedule. In the answer that column is called family_email. Through a link to several records you get a list, for a formula to add up or count: sum({invoices.outstanding}).
- "compute" gives every record one more value, which then works like a field in filter, groupBy and aggregates.
- Ranges for "within": ${RANGES.join(', ')}, or 2026-03, or 2026-03-01..2026-03-31.
- Terms can also be named by a word, alone or in a list for "any_of": ${TERM_WORDS}. The words stand beside the terms they mean today.
- "fill": true in groupBy also gives a row to what has nothing in it: every day, week or month of the range in the filter, or every choice.
- Formulas: + - * / %, comparisons, and, or, not, text in "quotes", {fields} in braces, and ${Object.entries(
  FUNCTIONS,
)
  .map(([name, f]) => (f.help.startsWith(`${name}(`) ? f.help.split(')')[0] + ')' : `${name}()`))
  .join(', ')}.
- Who still owes money: { "source": "invoices", "fields": ["number", "family", "family.email", "outstanding", "due_on", "overdue"], "filter": { "field": "status", "op": "equals", "value": "Open" }, "sort": ["due_on"] }
- Students per class: { "source": "enrollments", "filter": { "and": [{ "field": "term", "op": "equals", "value": "newest_term" }, { "field": "status", "op": "not_equals", "value": "Refunded" }] }, "groupBy": ["class"], "aggregates": { "students": "count" } }`;

const cell = (value) => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Errors that explain themselves, whichever part of the engine they come from. */
export function readable(error) {
  if (error instanceof QueryError) return invalid(error.message, { where: error.path });
  if (error instanceof BudgetError || error instanceof FormulaError) return invalid(error.message);
  return error;
}

export const schoolTools = [
  {
    name: 'describe_school_data',
    title: 'What school records there are',
    description:
      'Explains which school records can be looked up (families, students, classes, enrollments, bookings, invoices), with every field, the choices it can have, and how to ask. Call this before the first query_school_data, unless you have read get_dashboard_guide, which says the same.',
    needs: 'school',
    input: z.object({
      sources: z.array(z.string().max(40)).max(10).optional().describe('Only these. Leave out for all.'),
    }),
    async run(ctx, { sources: only }) {
      const sources = await schoolSources();
      const unknown = only?.find((id) => !sources.has(id));
      if (unknown)
        throw invalid(
          `There are no records called "${unknown}". There are: ${[...sources.keys()].join(', ')}.`,
        );
      return {
        summary: `Today is ${today(SITE_TIMEZONE)} at the school. Weeks start on Monday. These records can only be read.`,
        text: `${describeSources(sources, only)}\n\n${howToAsk()}`,
      };
    },
  },
  {
    name: 'query_school_data',
    title: 'Look up school records',
    description:
      'Looks up, counts and adds up school records. It cannot change them. Ask for just the fields the question needs. Several named queries can go in one call. Answers come as CSV; money is in US dollars.',
    needs: 'school',
    input: z.object({
      queries: z
        .record(z.string().min(1).max(40), queryShape)
        .describe('{ "overdue": { "source": "invoices", … } }. Up to 8.'),
    }),
    async run(ctx, { queries }) {
      const names = Object.keys(queries);
      if (!names.length || names.length > 8) throw invalid('Send one to eight queries.');
      const sources = await schoolSources();
      const env = { ...newEnv({ today: today(SITE_TIMEZONE), sources }), strict: true };
      try {
        const full = Object.fromEntries(
          Object.entries(queries).map(([name, q]) => [name, normalizeQuery({ limit: ROWS, ...q })]),
        );
        const finished = new Map();
        for (const name of queryOrder(full)) finished.set(name, runQuery(name, full[name], env, finished));
        const parts = names.map((name) => {
          const { columns, rows, total } = present(finished.get(name), env);
          const count = rows.length < total ? `the first ${rows.length} of ${total} rows` : `${total} rows`;
          return [
            `${name}: ${count}`,
            columns.map((c) => c.name).join(','),
            ...rows.map((row) => columns.map((c) => cell(row[c.name])).join(',')),
          ].join('\n');
        });
        const text = parts.join('\n\n');
        if (text.length > MAX_CHARS)
          throw new WorkspaceError(
            'too_large',
            'That is too much for one answer. Ask for fewer fields, add a filter, group the records, or set a limit.',
          );
        // The staff can check later exactly what was looked at.
        const seen = names.map((name) => {
          const { source, fields, aggregates } = full[name];
          const taken = Object.values(fields).join(', ') || (aggregates ? 'totals' : 'everything');
          return `${source} (${taken})`;
        });
        return {
          summary: "Read from the school's records just now.",
          text,
          log: `Looked up ${seen.join('; ')}`,
        };
      } catch (error) {
        throw readable(error);
      }
    },
  },
];
