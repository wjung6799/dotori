// The form of a query as AI apps and dashboards write it. What the names in it mean is checked by
// the engine, which can say exactly what is wrong. Unknown keys are refused: a misspelled "groupBy"
// that was quietly dropped would give a wrong answer that looks right.
import { z } from 'zod';
import { BUCKETS } from './dates.js';
import { AGGREGATES, FILTER_OPS, QUERY_LIMITS } from './engine.js';

const name = z.string().min(1).max(40);
const field = z.string().min(1).max(80);
const formula = z.string().min(1).max(2_000);

/** Nested filters are described in words: some clients cannot read a schema that refers to itself. */
export const filterShape = z
  .record(z.string(), z.unknown())
  .describe(
    `{ field, op, value }, or { and: [filters] }, { or: [filters] }, { not: filter }. op is one of ${Object.keys(FILTER_OPS).join(', ')}. "within" takes a range such as this_month. "some" goes on a link to several records and takes a filter on them. A value may be { "param": "name" }.`,
  );

export const queryShape = z.strictObject({
  source: z.string().max(40).describe('One of the sources from describe_school_data'),
  fields: z
    .union([z.array(field).max(QUERY_LIMITS.fields), z.record(name, field)])
    .optional()
    .describe(
      'What to take from each record: ["number", "family.email"], or { "email": "family.email" } to choose names yourself. A dot follows a link. Leave out to get everything.',
    ),
  filter: filterShape.optional(),
  compute: z
    .record(name, formula)
    .optional()
    .describe('A new value for each record, from a formula: { "left": "{capacity} - {enrolled}" }'),
  groupBy: z
    .array(
      z.union([
        field,
        z.strictObject({
          field,
          bucket: z.enum(BUCKETS).optional().describe('For dates'),
          fill: z.boolean().optional().describe('Also list the days, weeks or choices with nothing in them'),
        }),
      ]),
    )
    .max(3)
    .optional()
    .describe('One row per value instead of one per record'),
  aggregates: z
    .record(
      name,
      z.union([
        z.literal('count'),
        z.strictObject({
          fn: z.enum(AGGREGATES),
          field: field.optional(),
          filter: filterShape.optional().describe('Count or add up only these records'),
        }),
      ]),
    )
    .optional()
    .describe('Totals: { "owed": { "fn": "sum", "field": "outstanding" }, "invoices": "count" }'),
  derive: z
    .record(name, formula)
    .optional()
    .describe('A calculation on the result. It can use another query: "{owed} / {everything.owed}"'),
  formats: z
    .record(name, z.enum(['number', 'currency', 'percent']))
    .optional()
    .describe('How to show calculated numbers. Money is recognized by itself; a share needs percent.'),
  sort: z
    .array(z.union([field, z.strictObject({ field, direction: z.enum(['asc', 'desc']).optional() })]))
    .max(5)
    .optional()
    .describe('Names from the result, "-owed" for the largest first'),
  limit: z.number().int().min(1).max(QUERY_LIMITS.rows).optional(),
});
