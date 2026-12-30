// Whether a dashboard can work, before it is kept. Everything that is wrong is listed with its
// place, so that whoever wrote it can put it right in one go.
import { z } from 'zod';
import { checkAlias, normalizeQuery, QueryError } from '../query/engine.js';
import { FormulaError, parseFormula, refsOf } from '../query/formula.js';
import { queryShape } from '../query/shape.js';
import { COMPONENTS, LIMITS, PARAM_TYPES, partsOf } from './components.js';
import { runDashboard } from './evaluate.js';
import { columnOf, HOLE } from './show.js';

const name = z.string().min(1).max(40);
const paramShape = z.strictObject({
  type: z.enum(PARAM_TYPES),
  label: z.string().max(60).optional(),
  default: z.union([z.string().max(200), z.number(), z.boolean(), z.null()]).optional(),
  options: z
    .array(
      z.union([
        z.string().max(200),
        z.strictObject({ value: z.string().max(200), label: z.string().max(200) }),
      ]),
    )
    .max(100)
    .optional(),
  from: z.strictObject({ source: z.string().max(40), field: z.string().max(40) }).optional(),
});
// Written for people and AI apps in ./guide.js.
const dashboardShape = z.strictObject({
  params: z.record(name, paramShape).optional(),
  queries: z.record(name, queryShape),
  layout: z.array(z.record(z.string(), z.unknown())),
});

const placeOf = (path) =>
  path.reduce(
    (text, key) => (typeof key === 'number' ? `${text}[${key}]` : text ? `${text}.${key}` : key),
    '',
  );
/**
 * What is wrong with the form, with its place. Where a value may be written in several ways, this is
 * about the way that came closest: "Invalid input" alone would help nobody.
 */
function* complaints(issue, path = []) {
  const at = [...path, ...issue.path];
  const ways = issue.code === 'invalid_union' ? issue.errors : [];
  const wrongKind = (one) => !one.path.length && ['invalid_type', 'invalid_value'].includes(one.code);
  const closest = ways.find((list) => !list.some(wrongKind));
  if (closest) for (const one of closest) yield* complaints(one, at);
  else {
    const kinds = ways.flat().map((one) => one.expected ?? one.values?.map((v) => JSON.stringify(v)));
    const message = ways.length ? `This has to be one of: ${kinds.flat().join(', ')}.` : issue.message;
    yield { path: placeOf(at), message };
  }
}
const listOf = (names) => [...names].join(', ') || 'none';
const onlyHas = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const FIT = { number: ['number'], date: ['date'] };

/**
 * Returns { definition, problems, warnings, data }: the dashboard in the form it is stored in, what
 * is wrong with it ({ path, message }), and what it shows right now with its controls as `given`.
 */
export function checkDashboard(input, { sources, today, given }) {
  const problems = [];
  const report = (path, message) => {
    if (problems.length < 20 && !problems.some((p) => p.path === path)) problems.push({ path, message });
  };
  const failed = () => ({ definition: null, problems, warnings: [], data: null });

  const shape = dashboardShape.safeParse(input);
  if (!shape.success) {
    for (const issue of shape.error.issues)
      for (const { path, message } of complaints(issue)) report(path, message);
    return failed();
  }
  const { params = {}, layout } = shape.data;
  if (JSON.stringify(shape.data).length > LIMITS.chars) report('', 'This dashboard is too large.');

  const queries = {};
  for (const [key, query] of Object.entries(shape.data.queries)) {
    try {
      checkAlias(key, `queries.${key}`);
      queries[key] = normalizeQuery(query);
    } catch (error) {
      if (!(error instanceof QueryError || error instanceof FormulaError)) throw error;
      report(error.path ?? `queries.${key}`, error.message);
    }
  }
  const count = Object.keys(shape.data.queries).length;
  if (!count) report('queries', 'Add at least one query, so there is something to show.');
  if (count > LIMITS.queries) report('queries', `Up to ${LIMITS.queries} queries.`);
  if (Object.keys(params).length > LIMITS.params) report('params', `Up to ${LIMITS.params} controls.`);
  for (const [key, spec] of Object.entries(params)) {
    try {
      checkAlias(key, `params.${key}`);
    } catch (error) {
      report(error.path, error.message);
    }
    if (spec.from) {
      const source = sources.get(spec.from.source);
      const property = source?.properties.get(spec.from.field);
      if (spec.type !== 'select')
        report(`params.${key}.from`, 'Only a select can take its choices from a field.');
      else if (!source)
        report(
          `params.${key}.from.source`,
          `There are no records called "${spec.from.source}". There are: ${listOf(sources.keys())}.`,
        );
      else if (property?.type !== 'select')
        report(
          `params.${key}.from.field`,
          `"${spec.from.field}" is not a choice of ${source.name}. These are: ${listOf([...source.properties.values()].filter((p) => p.type === 'select').map((p) => p.id))}.`,
        );
    } else if (spec.type === 'select' && !spec.options?.length)
      report(`params.${key}`, 'A select needs options, or from: { "source": "classes", "field": "term" }.');
  }
  if (problems.length) return failed();

  const data = runDashboard({ params, queries }, { sources, today, given, strict: true });
  for (const info of data.params) {
    const wanted = params[info.name].default;
    if (wanted !== undefined && wanted !== null && wanted !== '' && info.default === null)
      report(
        `params.${info.name}.default`,
        `${JSON.stringify(wanted)} is not one of its values${info.options ? `: ${listOf(info.options.map((o) => o.label))}` : ''}.`,
      );
  }
  for (const { issue } of Object.values(data.queries)) if (issue) report(issue.path, issue.message);

  const used = checkLayout(layout, queries, data, report);
  for (const query of Object.values(queries))
    for (const text of Object.values(query.derive ?? {})) {
      try {
        for (const { path } of refsOf(parseFormula(text))) used.add(path.split('.')[0]);
      } catch {
        // Already reported as a problem of the query.
      }
    }
  const warnings = Object.keys(queries)
    .filter((key) => !used.has(key))
    .map((key) => `The query "${key}" is not shown anywhere.`);
  return {
    definition: { ...(Object.keys(params).length ? { params } : {}), queries, layout },
    problems,
    warnings,
    data,
  };
}

function checkLayout(layout, queries, data, report) {
  const used = new Set();
  const { params } = data;
  const oneLine = (key) => queries[key].aggregates && !queries[key].groupBy?.length;
  // A query that has a problem of its own has no columns to compare with.
  const known = (key) => queries[key] && !data.queries[key].issue;

  const checkField = (value, key, path, is) => {
    const query = data.queries[key];
    const column = columnOf(query, value);
    if (!column)
      report(path, `"${key}" has no "${value}". It has: ${listOf(query.columns.map((c) => c.name))}.`);
    // A column without a single value yet could still turn out to be anything.
    else if (is && !FIT[is].includes(column.type) && query.rows.some((r) => r[value] !== null))
      report(path, `"${value}" is not a ${is}.`);
  };
  const checkText = (value, path) => {
    if (typeof value !== 'string' || value.length > 2_000) return report(path, 'This is a text.');
    for (const [, from, field] of value.matchAll(HOLE)) {
      if (from === 'param') {
        if (!params.some((p) => p.name === field))
          report(path, `There is no control "${field}". There are: ${listOf(params.map((p) => p.name))}.`);
      } else if (!queries[from])
        report(path, `There is no query "${from}". There are: ${listOf(Object.keys(queries))}.`);
      else {
        used.add(from);
        if (!oneLine(from))
          report(
            path,
            `A text can only use a query with a single line: "${from}" needs aggregates and no groupBy.`,
          );
        else if (known(from)) checkField(field, from, path);
      }
    }
    const [stray] = value.replace(HOLE, '').match(/\{[^{}]*\}/) ?? [];
    if (stray) report(path, `${stray} cannot be filled in. Use {query.field} or {param.name}.`);
    return undefined;
  };
  const checkValue = (rule, value, part, path) => {
    const from = part.data;
    switch (rule.kind) {
      case 'text':
        return checkText(value, path);
      case 'number':
        return Number.isFinite(value) || report(path, 'This is a number.');
      case 'flag':
        return typeof value === 'boolean' || report(path, 'This is true or false.');
      case 'query':
        if (!queries[value])
          return report(path, `There is no query "${value}". There are: ${listOf(Object.keys(queries))}.`);
        return used.add(value);
      case 'target':
        if (!Number.isFinite(value?.value) || !onlyHas(value, ['value', 'label']))
          return report(path, 'Use { "value": 40, "label": "Goal" }.');
        return value.label === undefined || checkText(value.label, `${path}.label`);
      case 'field':
        if (typeof value !== 'string') return report(path, 'Name one field of the query.');
        return known(from) && checkField(value, from, path, rule.is);
      case 'fields': {
        const list = [value].flat();
        if (!list.length || list.length > 6 || list.some((v) => typeof v !== 'string'))
          return report(path, 'Name one to six fields of the query.');
        return known(from) && list.forEach((v) => checkField(v, from, path, rule.is));
      }
      default: {
        const list = Array.isArray(value) && value.length ? value : [null];
        for (const [i, column] of list.entries()) {
          const one = typeof column === 'string' ? { field: column } : column;
          if (typeof one?.field !== 'string' || !onlyHas(one, ['field', 'label']))
            report(path, 'Use a list such as ["number", { "field": "due_on", "label": "Due" }].');
          else {
            if (one.label !== undefined) checkText(one.label, `${path}[${i}].label`);
            if (known(from)) checkField(one.field, from, `${path}[${i}]`);
          }
        }
        return undefined;
      }
    }
  };

  const parts = [...partsOf(layout)];
  if (!parts.length) report('layout', 'Add at least one part, such as a Metric or a Table.');
  if (parts.length > LIMITS.parts) report('layout', `Up to ${LIMITS.parts} parts.`);
  for (const { part, path, depth } of parts) {
    if (depth > LIMITS.depth) report(path, `Up to ${LIMITS.depth} levels of parts inside parts.`);
    const spec = Object.hasOwn(COMPONENTS, part?.component) ? COMPONENTS[part.component] : null;
    if (!spec) {
      report(
        `${path}.component`,
        `There is no component "${part?.component}". There are: ${listOf(Object.keys(COMPONENTS))}.`,
      );
      continue;
    }
    const { component, children, ...props } = part;
    for (const [key, value] of Object.entries(props)) {
      const rule = Object.hasOwn(spec.props, key) ? spec.props[key] : null;
      if (!rule)
        report(`${path}.${key}`, `${component} has no "${key}". It has: ${listOf(Object.keys(spec.props))}.`);
      else checkValue(rule, value, part, `${path}.${key}`);
    }
    for (const [key, rule] of Object.entries(spec.props))
      if (rule.required && props[key] === undefined)
        report(`${path}.${key}`, `${component} needs "${key}": ${rule.help}.`);
    if (spec.children) {
      if (!Array.isArray(children) || !children.length)
        report(`${path}.children`, `${component} needs a list of parts in "children".`);
    } else if (children !== undefined) report(`${path}.children`, `${component} has no children.`);
    if (['Metric', 'Progress'].includes(component) && queries[props.data] && !oneLine(props.data))
      report(
        `${path}.data`,
        `${component} shows one number, so "${props.data}" has to return a single line: give it aggregates and no groupBy.`,
      );
    if (props.series !== undefined && Array.isArray(props.y) && props.y.length > 1)
      report(`${path}.series`, 'series splits a single y. Use one or the other.');
  }
  return used;
}
