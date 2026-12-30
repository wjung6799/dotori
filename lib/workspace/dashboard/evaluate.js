// Runs a dashboard on the records as they are now: first its controls, then its queries. A query
// that cannot run says why, and the others still do.
import { isDate, RANGES, resolveRange } from '../query/dates.js';
import { choiceOf, newEnv, QueryError, queryOrder, runQuery } from '../query/engine.js';
import { BudgetError, FormulaError, parseFormula, refsOf } from '../query/formula.js';
import { present } from '../query/present.js';
import { titled } from './show.js';

const STEPS = { query: 2_000_000, all: 8_000_000 };
const MAX_IDS = 20_000;

const USUAL_RANGES = [
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'this_quarter',
  'this_year',
  'last_year',
  'last_12_months',
];

/** The choices a control offers, or undefined when people type or pick freely. */
function optionsOf(spec, property) {
  if (property?.options) return property.options.map((o) => ({ value: o.name, label: o.name }));
  const listed = spec.options ?? (spec.type === 'range' ? USUAL_RANGES : undefined);
  return listed?.map((o) =>
    typeof o === 'string'
      ? { value: o, label: RANGES.includes(o) ? titled(o) : o }
      : { value: o.value, label: o.label ?? o.value },
  );
}

/** What a control is, what it may be set to, and what it is set to now. */
export function readParam(name, spec, given, sources, env) {
  const property = spec.from && sources.get(spec.from.source)?.properties.get(spec.from.field);
  const options = optionsOf(spec, property);
  // undefined: this cannot be one of its values.
  const fits = (value) => {
    if (value === null || value === undefined || value === '') return null;
    if (spec.type === 'number')
      return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    // Ticked, or no filter at all: "not ticked" does not mean "only the others".
    if (spec.type === 'checkbox') return typeof value === 'boolean' ? value || null : undefined;
    if (typeof value !== 'string' || value.length > 200) return undefined;
    if (spec.type === 'range') return resolveRange(value, env.today, env.weekStart) ? value : undefined;
    if (spec.type === 'date') return isDate(value) ? value : undefined;
    if (spec.type === 'text') return value;
    if (property?.options) return choiceOf(property, value);
    return (options?.find((o) => o.value === value) ?? options?.find((o) => o.label === value))?.value;
  };
  const start = fits(spec.default) ?? null;
  const value = given === undefined ? start : (fits(given) ?? (given === null ? null : start));
  return {
    name,
    type: spec.type,
    label: spec.label ?? titled(name),
    value,
    default: start,
    ...(options ? { options } : {}),
  };
}

function describe(error, name) {
  if (error instanceof QueryError) return { message: error.message, path: error.path };
  if (error instanceof BudgetError)
    return {
      message: 'This looks at too much at once. Add a filter, or group by a longer period.',
      path: `queries.${name}`,
    };
  if (error instanceof FormulaError) return { message: error.message, path: `queries.${name}` };
  throw error;
}

/** Names of the other queries that a query calculates with. */
const uses = (spec) =>
  Object.values(spec.derive ?? {}).flatMap((text) => {
    try {
      return refsOf(parseFormula(text)).flatMap(({ path }) =>
        path.includes('.') && !path.startsWith('param.') ? [path.split('.')[0]] : [],
      );
    } catch {
      return [];
    }
  });

/**
 * `given` holds what the person has set the controls to. With `strict`, a choice that no record can
 * have is a mistake; without it, it finds nothing, so that a saved dashboard outlives a teacher.
 */
export function runDashboard({ params = {}, queries }, { sources, today, given = {}, strict = false }) {
  const env = { ...newEnv({ today, sources }), strict };
  const controls = Object.entries(params).map(([name, spec]) =>
    readParam(name, spec, given[name], sources, env),
  );
  env.params = Object.fromEntries(controls.map((p) => [p.name, p.value]));

  const issues = new Map();
  const finished = new Map();
  let order = [];
  try {
    order = queryOrder(queries);
  } catch (error) {
    for (const name of Object.keys(queries)) issues.set(name, describe(error, name));
  }
  let left = STEPS.all;
  for (const name of order) {
    const broken = uses(queries[name]).find((other) => issues.has(other));
    if (broken) {
      const { message, path } = issues.get(broken);
      issues.set(name, { message: `This uses "${broken}", which has a problem: ${message}`, path });
      continue;
    }
    const budget = Math.min(STEPS.query, left);
    env.budget.steps = budget;
    try {
      finished.set(name, runQuery(name, queries[name], env, finished));
    } catch (error) {
      issues.set(name, describe(error, name));
    }
    left -= budget - Math.max(0, env.budget.steps);
  }

  let room = MAX_IDS;
  const some = (list) => {
    const taken = list.slice(0, Math.max(0, room));
    room -= taken.length;
    return taken;
  };
  const answers = Object.entries(queries).map(([name, { source }]) => {
    const issue = issues.get(name);
    if (issue)
      return [name, { source, columns: [], rows: [], ids: [], own: [], total: 0, grouped: false, issue }];
    const answer = present(finished.get(name), env);
    return [
      name,
      {
        source,
        ...answer,
        ids: answer.ids.map(some),
        own: answer.own.map((fields) =>
          Object.fromEntries(Object.entries(fields).map(([field, list]) => [field, some(list)])),
        ),
      },
    ];
  });
  return { today, params: controls, queries: Object.fromEntries(answers) };
}
