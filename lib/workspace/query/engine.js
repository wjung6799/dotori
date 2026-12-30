// The one place where school records are filtered, grouped and added up. Dashboards and AI tools
// both end up here. It only reads what it is handed (see lib/workspace/school.js) and has no way to
// change anything.
//
// A query names a source and what to take from it:
//   {
//     source: 'invoices',
//     fields: { term: 'term', owed: 'outstanding', email: 'family.email' },
//     filter: { field: 'status', op: 'equals', value: 'Open' },
//     compute: { half: '{owed} / 2' },                       one value per record
//     groupBy: [{ field: 'term', bucket: 'month', fill: true }],
//     aggregates: { total: { fn: 'sum', field: 'owed' } },   one value per group
//     derive: { share: '{total} / {everything.total}' },     from the results, of any query
//     formats: { half: 'currency' }, sort: [{ field: 'total', direction: 'desc' }], limit: 20,
//   }

import { BUCKETS, DATE, isDate, next, resolveRange, startOf } from './dates.js';
import {
  cleanNumber,
  evaluate,
  FormulaError,
  parseFormula,
  refsOf,
  rewriteRefs,
  spend,
  toNumber,
} from './formula.js';

/** A reference or calculation that cannot work, with the place it is written. */
export class QueryError extends Error {
  constructor(message, path) {
    super(message);
    this.path = path;
    this.name = 'QueryError';
  }
}

/** `today` is a day such as 2026-03-09, `sources` a Map of the records that can be read. */
export const newEnv = ({ today, sources, params = {}, steps = 3_000_000 }) => ({
  today,
  weekStart: 'monday',
  sources,
  params,
  budget: { steps },
  formulas: new Map(),
});

function formulaOf(env, source) {
  let expr = env.formulas.get(source);
  if (!expr) env.formulas.set(source, (expr = parseFormula(source)));
  return expr;
}

// ---------------------------------------------------------------------------------------------
// Short ways to write a query

const aliasOf = (path) => path.replaceAll('.', '_');

/**
 * Accepts the short ways to write a query and returns the full form, which is what gets stored:
 * a list of fields, groupBy and sort as plain names ('-total' sorts down), 'count' for a count, and
 * record fields used in a calculation without being listed in `fields` first.
 */
export function normalizeQuery(spec) {
  const fields = Array.isArray(spec.fields)
    ? Object.fromEntries(spec.fields.map((path) => [aliasOf(path), path]))
    : { ...spec.fields };
  const computed = spec.compute ?? {};
  const use = (name) => {
    if (typeof name !== 'string' || name.startsWith('param.')) return name;
    if (Object.hasOwn(fields, name) || Object.hasOwn(computed, name)) return name;
    const alias = aliasOf(name);
    if (!Object.hasOwn(fields, alias)) fields[alias] = name;
    return alias;
  };
  const each = (entries, run) =>
    entries && Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, run(value)]));

  const compute = each(spec.compute, (text) => rewriteRefs(String(text), use));
  const groupBy = spec.groupBy?.map((g) =>
    typeof g === 'string' ? { field: use(g) } : { ...g, field: use(g.field) },
  );
  const aggregates = each(spec.aggregates, (a) =>
    typeof a === 'string' ? { fn: a } : a.field === undefined ? a : { ...a, field: use(a.field) },
  );
  const sort = spec.sort?.map((s) => {
    const full =
      typeof s !== 'string'
        ? s
        : s.startsWith('-')
          ? { field: s.slice(1), direction: 'desc' }
          : { field: s, direction: 'asc' };
    return { ...full, field: aliasOf(full.field) };
  });
  const full = { ...spec, fields, compute, groupBy, aggregates, sort };
  return Object.fromEntries(Object.entries(full).filter(([, value]) => value !== undefined));
}

// ---------------------------------------------------------------------------------------------
// Reading values

const fieldsOf = (source) => [...source.properties.keys()].join(', ');

/** `field`, or `link.field` for a field of the linked records. */
export function resolvePath(path, source, sources, at) {
  const parts = String(path).split('.');
  if (parts.length > 3) throw new QueryError(`"${path}" goes through too many links. Two is the limit.`, at);
  let current = source;
  let many = false;
  for (const [i, part] of parts.entries()) {
    const property = current.properties.get(part);
    if (!property)
      throw new QueryError(`${current.name} have no field "${part}". They have: ${fieldsOf(current)}.`, at);
    if (i === parts.length - 1)
      return { property, many: many || (property.type === 'relation' && !property.one) };
    if (property.type !== 'relation')
      throw new QueryError(`"${part}" is not a link to other records, so it has no "${parts[i + 1]}".`, at);
    many ||= !property.one;
    current = sources.get(property.of);
  }
  throw new QueryError('Name a field.', at);
}

/** One value, or a list when the path goes through a link to several records. */
function readValue(source, row, path, env) {
  spend(env);
  const dot = path.indexOf('.');
  if (dot > 0) {
    const relation = source.properties.get(path.slice(0, dot));
    const target = env.sources.get(relation?.of);
    const rest = path.slice(dot + 1);
    const linked = (target ? (row.props[relation.id] ?? []) : []).flatMap((id) => target.byId.get(id) ?? []);
    if (relation?.one) return linked.length ? readValue(target, linked[0], rest, env) : null;
    return linked.map((record) => readValue(target, record, rest, env));
  }
  const property = source.properties.get(path);
  if (!property) return null;
  if (property.type === 'title') return row.title;
  const raw = row.props[path];
  if (property.type === 'checkbox') return raw === true;
  if (property.type === 'relation') return raw ?? [];
  return raw ?? null;
}

/**
 * What a linked record is called where it is listed: its title, unless the link names another field.
 * A student's seats are told apart by the class, not by the student's name.
 */
export function linkedName({ of, as }, id, env) {
  const target = env.sources.get(of);
  const row = target?.byId.get(id);
  if (!row) return null;
  return (as && readValue(target, row, as, env)) || row.title;
}

// ---------------------------------------------------------------------------------------------
// Filters

export const FILTER_OPS = {
  equals: { value: 'one', types: 'any' },
  not_equals: { value: 'one', types: 'any' },
  contains: { value: 'one', types: ['title', 'text', 'relation'] },
  not_contains: { value: 'one', types: ['title', 'text', 'relation'] },
  starts_with: { value: 'one', types: ['title', 'text'] },
  gt: { value: 'one', types: ['number'] },
  gte: { value: 'one', types: ['number'] },
  lt: { value: 'one', types: ['number'] },
  lte: { value: 'one', types: ['number'] },
  before: { value: 'one', types: ['date'] },
  after: { value: 'one', types: ['date'] },
  on_or_before: { value: 'one', types: ['date'] },
  on_or_after: { value: 'one', types: ['date'] },
  within: { value: 'range', types: ['date'] },
  any_of: { value: 'many', types: 'any' },
  none_of: { value: 'many', types: 'any' },
  is_empty: { value: 'none', types: 'any' },
  is_not_empty: { value: 'none', types: 'any' },
  some: { value: 'filter', types: ['relation'] },
};

const namesOf = (source, env) => ({
  read: (name, row) => readValue(source, row, name, env),
  resolve: (name, at) => resolvePath(name, source, env.sources, at),
});

/** Every single condition in a filter. */
export function* conditions(filter) {
  if (!filter) return;
  if ('and' in filter) for (const f of filter.and) yield* conditions(f);
  else if ('or' in filter) for (const f of filter.or) yield* conditions(f);
  else if ('not' in filter) yield* conditions(filter.not);
  else yield filter;
}

/** "paid" and "winter-2027" are found as "Paid" and "Winter 2027", and "this_term" as the term it is now. */
export function choiceOf(property, value) {
  const wanted = String(value).normalize('NFC').trim().toLowerCase();
  return property.options.find(
    (o) => o.name.toLowerCase() === wanted || o.slug === wanted || o.also?.includes(wanted),
  )?.name;
}

/** Returns the filter with choices spelled as they are stored, or says exactly which condition is wrong. */
function readFilter(filter, source, names, env, at, depth = 0) {
  if (filter === undefined || filter === null) return undefined;
  if (depth > 6) throw new QueryError('This filter is nested too deeply.', at);
  if (typeof filter !== 'object') throw new QueryError('A filter is an object.', at);
  const group = ['and', 'or', 'not'].find((key) => key in filter);
  const extra = Object.keys(filter).find((key) =>
    group ? key !== group : !['field', 'op', 'value'].includes(key),
  );
  if (extra)
    throw new QueryError(
      group
        ? `"${group}" stands alone in a filter. Put the other condition inside it.`
        : `A condition has only field, op and value, not "${extra}".`,
      at,
    );
  if (group === 'not') return { not: readFilter(filter.not, source, names, env, `${at}.not`, depth + 1) };
  if (group) {
    const list = filter[group];
    if (!Array.isArray(list) || list.length > 50)
      throw new QueryError('Use a list of up to 50 conditions.', `${at}.${group}`);
    return {
      [group]: list.map((f, i) => readFilter(f, source, names, env, `${at}.${group}[${i}]`, depth + 1)),
    };
  }
  if (!('field' in filter)) throw new QueryError('A condition needs field, op and value.', at);
  const { op, value } = filter;
  const rule = Object.hasOwn(FILTER_OPS, op) ? FILTER_OPS[op] : undefined;
  if (!rule)
    throw new QueryError(
      `"${op}" is not an operator. Use one of: ${Object.keys(FILTER_OPS).join(', ')}.`,
      `${at}.op`,
    );
  const property = names.resolve(filter.field, `${at}.field`)?.property;
  if (property && rule.types !== 'any' && !rule.types.includes(property.type))
    throw new QueryError(
      `"${op}" does not work on "${filter.field}", which is a ${property.type} field.`,
      `${at}.op`,
    );
  if (rule.value === 'none') return { field: filter.field, op };
  if (value !== null && typeof value === 'object' && 'param' in value) {
    needParam(value.param, env, `${at}.value`);
    return filter;
  }
  if (rule.value === 'filter') {
    const target = env.sources.get(property.of);
    return {
      ...filter,
      value: readFilter(value, target, namesOf(target, env), env, `${at}.value`, depth + 1),
    };
  }
  if (rule.value === 'range') {
    if (typeof value !== 'string' || !resolveRange(value, env.today, env.weekStart))
      throw new QueryError(
        '"within" needs a range such as "this_month", "next_7_days", "2026-03" or "2026-03-01..2026-03-31".',
        `${at}.value`,
      );
    return filter;
  }
  if (
    rule.value === 'many'
      ? !Array.isArray(value)
      : value === undefined || (typeof value === 'object' && value !== null)
  )
    throw new QueryError(
      rule.value === 'many' ? `"${op}" needs a list of values.` : `"${op}" needs one value.`,
      `${at}.value`,
    );
  if (rule.types.includes?.('date') && !resolveRange(String(value), env.today, env.weekStart))
    throw new QueryError(
      `"${op}" needs a date such as "2026-03-09", or a word such as "today" or "this_month".`,
      `${at}.value`,
    );
  if (rule.types.includes?.('number') && toNumber(value) === null)
    throw new QueryError(`"${op}" needs a number.`, `${at}.value`);
  if (property?.type !== 'select') return filter;
  const spelled = [value].flat().map((v) => {
    if (v === null || v === '') return null;
    const choice = choiceOf(property, v);
    if (choice === undefined && env.strict)
      throw new QueryError(
        `"${filter.field}" is never "${v}". It can be: ${property.options.map((o) => o.name).join(', ')}.`,
        `${at}.value`,
      );
    // A saved dashboard may name a teacher or term no record has any more. That finds nothing.
    return choice ?? String(v);
  });
  return { ...filter, value: rule.value === 'many' ? spelled : spelled[0] };
}

const lower = (v) =>
  String(v ?? '')
    .normalize('NFC')
    .toLowerCase();
const empty = (v) => v === null || v === '' || (Array.isArray(v) && v.length === 0);

function matches(filter, row, source, names, env) {
  if (!filter) return true;
  if ('and' in filter) return filter.and.every((f) => matches(f, row, source, names, env));
  if ('or' in filter)
    return filter.or.length === 0 || filter.or.some((f) => matches(f, row, source, names, env));
  if ('not' in filter) return !matches(filter.not, row, source, names, env);
  spend(env);
  const { op, field } = filter;
  if (op === 'some') {
    const target = env.sources.get(names.resolve(field).property.of);
    const inner = namesOf(target, env);
    return names.read(field, row).some((id) => {
      const linked = target.byId.get(id);
      return linked !== undefined && matches(filter.value, linked, target, inner, env);
    });
  }
  const value = names.read(field, row);
  if (op === 'is_empty') return empty(value);
  if (op === 'is_not_empty') return !empty(value);
  let wanted = filter.value;
  if (wanted !== null && typeof wanted === 'object' && 'param' in wanted) {
    wanted = env.params[wanted.param];
    // A cleared filter control means "all", not "empty".
    if (wanted === null || wanted === '' || wanted === undefined || (Array.isArray(wanted) && !wanted.length))
      return true;
  }
  // Linked records are compared by name, which is all that anyone outside ever sees of them.
  const property = names.resolve(field)?.property;
  const linked = property?.type === 'relation';
  const values = [value].flat(4).map((v) => (linked ? linkedName(property, v, env) : v));
  const same = (v, w) =>
    typeof v === 'string' && typeof w === 'string'
      ? isDate(v) && isDate(w)
        ? v.slice(0, w.length) === w || v === w.slice(0, 10)
        : lower(v) === lower(w)
      : typeof v === 'number'
        ? v === toNumber(w)
        : v === w;
  const equals = (w) => (w === null || w === '' ? empty(value) : values.some((v) => same(v, w)));
  switch (op) {
    case 'equals':
      return Array.isArray(wanted) ? wanted.some(equals) : equals(wanted);
    case 'not_equals':
      return Array.isArray(wanted) ? !wanted.some(equals) : !equals(wanted);
    case 'any_of':
      return [wanted].flat().some(equals);
    case 'none_of':
      return ![wanted].flat().some(equals);
    case 'contains':
    case 'not_contains': {
      const found = values.some((v) => lower(v).includes(lower(wanted)));
      return op === 'contains' ? found : !found;
    }
    case 'starts_with':
      return values.some((v) => lower(v).startsWith(lower(wanted)));
    case 'within': {
      const range = resolveRange(String(wanted), env.today, env.weekStart);
      return (
        range !== null &&
        values.some((v) => isDate(v) && v.slice(0, 10) >= range.from && v.slice(0, 10) <= range.to)
      );
    }
    case 'before':
    case 'after':
    case 'on_or_before':
    case 'on_or_after': {
      const bound = resolveRange(String(wanted), env.today, env.weekStart);
      if (!bound) return false;
      return values.some((v) => {
        if (!isDate(v)) return false;
        const day = v.slice(0, 10);
        return op === 'before'
          ? day < bound.from
          : op === 'after'
            ? day > bound.to
            : op === 'on_or_before'
              ? day <= bound.to
              : day >= bound.from;
      });
    }
    default: {
      const bound = toNumber(wanted);
      return (
        bound !== null &&
        values.some((v) => {
          const n = toNumber(v);
          return (
            n !== null &&
            (op === 'gt' ? n > bound : op === 'gte' ? n >= bound : op === 'lt' ? n < bound : n <= bound)
          );
        })
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Sorting

/** Choices sort in the order they are listed, everything else by its own value. Empty goes last. */
function sortKey(value, property, env) {
  const first = Array.isArray(value) ? (value.flat(3)[0] ?? null) : value;
  if (first === null || first === '') return null;
  if (property?.type === 'select') {
    const at = property.options.findIndex((o) => o.name === first);
    return at === -1 ? null : at;
  }
  if (property?.type === 'relation') return linkedName(property, first, env);
  return typeof first === 'boolean' ? Number(first) : first;
}

const collator = new Intl.Collator(['ko', 'en'], { numeric: true, sensitivity: 'base' });
function compareKeys(a, b, direction) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const order =
    typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
  return direction === 'desc' ? -order : order;
}

// ---------------------------------------------------------------------------------------------
// Running queries

export const AGGREGATES = ['count', 'count_unique', 'sum', 'avg', 'min', 'max'];

export const QUERY_LIMITS = {
  queries: 20,
  fields: 40,
  rows: 1_000,
  groups: 1_000,
  fill: 400,
};
const ALIAS = /^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype', 'param']);

/** Names people and AI apps give to queries, controls and results. */
export function checkAlias(name, at) {
  if (!ALIAS.test(name) || RESERVED.has(name))
    throw new QueryError(
      `"${name}" cannot be used as a name. Use letters, digits and _, starting with a letter.`,
      at,
    );
}

/** Order in which queries can run, so a calculation never reads a query that is not finished. */
export function queryOrder(queries) {
  const done = [];
  const visit = (name, trail) => {
    if (done.includes(name)) return;
    if (trail.includes(name))
      throw new QueryError(
        `Queries refer to each other in a circle: ${[...trail, name].join(' → ')}.`,
        `queries.${name}.derive`,
      );
    for (const [key, source] of Object.entries(queries[name].derive ?? {})) {
      for (const { path } of parseAt(source, `queries.${name}.derive.${key}`)) {
        const other = path.split('.')[0];
        if (path.includes('.') && other !== name && other !== 'param') {
          if (!Object.hasOwn(queries, other))
            throw new QueryError(`There is no query "${other}".`, `queries.${name}.derive.${key}`);
          visit(other, [...trail, name]);
        }
      }
    }
    done.push(name);
  };
  for (const name of Object.keys(queries)) visit(name, []);
  return done;
}

function parseAt(source, at) {
  try {
    return refsOf(parseFormula(source));
  } catch (error) {
    if (error instanceof FormulaError)
      throw new QueryError(`${error.message} (character ${error.at + 1})`, at);
    throw error;
  }
}

/**
 * Runs one query in its full form (see normalizeQuery). `finished` holds the results of queries it
 * may refer to. Errors name the exact place in the query.
 */
export function runQuery(name, spec, env, finished = new Map()) {
  const at = `queries.${name}`;
  const source = env.sources.get(spec.source);
  if (!source)
    throw new QueryError(
      `There are no records called "${spec.source}". Use one of: ${[...env.sources.keys()].join(', ')}.`,
      `${at}.source`,
    );
  // Asked for nothing in particular: everything a record says about itself.
  const everything = !Object.keys({ ...spec.fields, ...spec.compute, ...spec.aggregates }).length;
  const fields = everything
    ? Object.fromEntries(
        [...source.properties.values()]
          .filter((p) => p.type !== 'relation' || p.one)
          .map((p) => [p.id, p.id]),
      )
    : (spec.fields ?? {});
  const compute = spec.compute ?? {};
  const aggregates = spec.aggregates ?? {};
  const derive = spec.derive ?? {};
  const all = [
    ...Object.keys(fields),
    ...Object.keys(compute),
    ...Object.keys(aggregates),
    ...Object.keys(derive),
  ];
  if (all.length > QUERY_LIMITS.fields)
    throw new QueryError(`A query can have up to ${QUERY_LIMITS.fields} names.`, at);
  for (const [part, entries] of Object.entries({ fields, compute, aggregates, derive }))
    for (const key of Object.keys(entries)) checkAlias(key, `${at}.${part}.${key}`);

  const resolved = new Map(
    Object.entries(fields).map(([key, path]) => [
      key,
      resolvePath(path, source, env.sources, `${at}.fields.${key}`),
    ]),
  );
  const exprs = new Map();
  for (const [key, text] of Object.entries(compute)) {
    if (Object.hasOwn(fields, key))
      throw new QueryError(`"${key}" is already a field.`, `${at}.compute.${key}`);
    for (const { path } of parseAt(text, `${at}.compute.${key}`)) {
      if (path.startsWith('param.')) needParam(path.slice(6), env, `${at}.compute.${key}`);
      else if (!Object.hasOwn(fields, path) && !exprs.has(path)) {
        throw new QueryError(
          `{${path}} is not a field of this query. Add it to fields first, or define it earlier in compute.`,
          `${at}.compute.${key}`,
        );
      }
    }
    exprs.set(key, formulaOf(env, text));
  }
  const cache = new Map();
  const read = (key, row) => {
    if (key.startsWith('param.')) return env.params[key.slice(6)] ?? null;
    const path = Object.hasOwn(fields, key) ? fields[key] : undefined;
    if (path) return readValue(source, row, path, env);
    const expr = exprs.get(key);
    if (!expr) return readValue(source, row, key, env);
    const slot = `${row.id}|${key}`;
    if (!cache.has(slot))
      cache.set(
        slot,
        evaluate(expr, (p) => read(p, row), env),
      );
    return cache.get(slot);
  };
  const names = {
    read,
    resolve: (key, where) =>
      resolved.get(key) ?? (exprs.has(key) ? null : resolvePath(key, source, env.sources, where)),
  };
  const known = (key, where) => {
    if (!Object.hasOwn(fields, key) && !exprs.has(key))
      throw new QueryError(
        `"${key}" is not a field of this query. It has: ${[...Object.keys(fields), ...exprs.keys()].join(', ') || 'none'}.`,
        where,
      );
  };
  const filter = readFilter(spec.filter, source, names, env, `${at}.filter`);
  const rows = source.rows.filter((row) => matches(filter, row, source, names, env));

  const groupBy = spec.groupBy ?? [];
  const grouped = groupBy.length > 0 || Object.keys(aggregates).length > 0;
  const columns = [];
  const formats = spec.formats ?? {};
  for (const key of Object.keys(formats)) {
    if (!Object.hasOwn(compute, key) && !Object.hasOwn(aggregates, key) && !Object.hasOwn(derive, key))
      throw new QueryError(
        `"${key}" is not calculated by this query. A format can be given to: ${[...Object.keys(compute), ...Object.keys(aggregates), ...Object.keys(derive)].join(', ') || 'nothing yet'}.`,
        `${at}.formats.${key}`,
      );
  }
  const asFormatted = (column, key = column.name) =>
    Object.hasOwn(formats, key) && Object.assign(column, { type: 'number', format: formats[key] });
  const fieldColumn = (key, bucket) => {
    const info = resolved.get(key)?.property;
    if (!info) return { name: key, type: 'formula', bucket };
    return { name: key, type: info.type, format: info.format, bucket, property: info };
  };

  let lines;
  if (!grouped) {
    const keys = [...Object.keys(fields), ...exprs.keys()];
    for (const key of keys) columns.push(fieldColumn(key));
    for (const key of exprs.keys()) {
      inheritFormat(columns, key, compute[key]);
      asFormatted(columns.find((c) => c.name === key));
    }
    lines = rows.map((row) => ({
      values: Object.fromEntries(keys.map((key) => [key, read(key, row)])),
      ids: [row.id],
    }));
  } else {
    if (groupBy.length > 3) throw new QueryError('Group by up to 3 fields.', `${at}.groupBy`);
    const groups = new Map();
    if (!groupBy.length) groups.set('', { key: [], rows });
    for (const [i, g] of groupBy.entries()) {
      known(g.field, `${at}.groupBy[${i}].field`);
      if (g.bucket && !BUCKETS.includes(g.bucket))
        throw new QueryError(
          `"${g.bucket}" is not a bucket. Use ${BUCKETS.join(', ')}.`,
          `${at}.groupBy[${i}].bucket`,
        );
      const type = resolved.get(g.field)?.property.type;
      if (g.bucket && type && type !== 'date')
        throw new QueryError(
          `"${g.field}" is not a date, so it cannot be grouped by ${g.bucket}.`,
          `${at}.groupBy[${i}].bucket`,
        );
      columns.push(fieldColumn(g.field, g.bucket ?? (type === 'date' ? 'day' : undefined)));
    }
    if (groupBy.length) {
      for (const row of rows) {
        let keys = [[]];
        for (const g of groupBy) {
          const value = read(g.field, row);
          const parts = (Array.isArray(value) ? value.flat(3) : [value]).map((v) =>
            v === '' ? null : isDate(v) ? startOf(g.bucket ?? 'day', v, env.weekStart) : v,
          );
          const options = parts.length ? [...new Set(parts)] : [null];
          keys = keys.flatMap((k) => options.map((o) => [...k, o]));
        }
        spend(env, keys.length);
        for (const key of keys) {
          const id = JSON.stringify(key);
          const group = groups.get(id);
          if (group) group.rows.push(row);
          else {
            if (groups.size >= QUERY_LIMITS.groups)
              throw new QueryError(
                `This makes more than ${QUERY_LIMITS.groups} groups. Use a wider bucket or a filter.`,
                `${at}.groupBy`,
              );
            groups.set(id, { key, rows: [row] });
          }
        }
      }
      fillGroups(groups, { ...spec, filter }, fields, resolved, env);
    }
    const onlyFor = new Map();
    for (const [key, a] of Object.entries(aggregates)) {
      const where = `${at}.aggregates.${key}`;
      if (!AGGREGATES.includes(a.fn))
        throw new QueryError(`"${a.fn}" is not a calculation. Use ${AGGREGATES.join(', ')}.`, `${where}.fn`);
      if (groupBy.some((g) => g.field === key))
        throw new QueryError(`"${key}" is already used by groupBy.`, where);
      if (a.fn !== 'count' || a.field) known(a.field ?? '', `${where}.field`);
      onlyFor.set(key, readFilter(a.filter, source, names, env, `${where}.filter`));
      const from = a.field ? fieldColumn(a.field) : undefined;
      if (a.field && exprs.has(a.field)) {
        inheritFormatFrom(from, a.field, compute, resolved);
        asFormatted(from, a.field);
      }
      const number = a.fn === 'count' || a.fn === 'count_unique';
      columns.push(
        number
          ? { name: key, type: 'number', format: 'number' }
          : { ...from, name: key, property: undefined, type: from?.type === 'date' ? 'date' : 'number' },
      );
      asFormatted(columns.at(-1));
    }
    lines = [...groups.values()].map((group) => {
      const values = {};
      const own = {};
      for (const [i, g] of groupBy.entries()) values[g.field] = group.key[i];
      for (const [key, a] of Object.entries(aggregates)) {
        const only = onlyFor.get(key);
        const used = only ? group.rows.filter((row) => matches(only, row, source, names, env)) : group.rows;
        if (only) own[key] = used.map((r) => r.id);
        values[key] = aggregate(a.fn, used, a.field ? (row) => read(a.field, row) : null, env);
      }
      return { values, ids: group.rows.map((r) => r.id), own };
    });
  }

  for (const [key, text] of Object.entries(derive)) {
    const where = `${at}.derive.${key}`;
    if (columns.some((c) => c.name === key)) throw new QueryError(`"${key}" is already used.`, where);
    for (const { path } of parseAt(text, where)) {
      if (path.startsWith('param.')) needParam(path.slice(6), env, where);
      else if (path.includes('.')) {
        const [query, field] = path.split('.');
        if (!finished.get(query)?.columns.some((c) => c.name === field))
          throw new QueryError(`{${path}} does not exist.`, where);
      } else if (!columns.some((c) => c.name === path))
        throw new QueryError(
          `{${path}} is not in the result. It has: ${columns.map((c) => c.name).join(', ')}.`,
          where,
        );
    }
    const expr = formulaOf(env, text);
    for (const line of lines) {
      line.values[key] = evaluate(
        expr,
        (path) => {
          if (path.startsWith('param.')) return env.params[path.slice(6)] ?? null;
          if (!path.includes('.')) return line.values[path] ?? null;
          const [query, field] = path.split('.');
          const other = finished.get(query);
          return other.rows.length === 1
            ? (other.rows[0][field] ?? null)
            : other.rows.map((r) => r[field] ?? null);
        },
        env,
      );
    }
    columns.push({ name: key, type: 'formula' });
    inheritFormat(columns, key, text, finished);
    asFormatted(columns.at(-1));
  }

  const sorts = spec.sort ?? [];
  for (const [i, s] of sorts.entries()) {
    if (!columns.some((c) => c.name === s.field))
      throw new QueryError(
        `"${s.field}" is not in the result. It has: ${columns.map((c) => c.name).join(', ')}.`,
        `${at}.sort[${i}].field`,
      );
  }
  const order = sorts.length
    ? sorts.map((s) => ({ field: s.field, direction: s.direction ?? 'asc' }))
    : groupBy.map((g) => ({ field: g.field, direction: 'asc' }));
  if (order.length) {
    spend(env, lines.length * order.length);
    const info = new Map(columns.map((c) => [c.name, c.property]));
    lines = lines
      .map((line) => ({
        line,
        keys: order.map((o) => sortKey(line.values[o.field] ?? null, info.get(o.field), env)),
      }))
      .sort((a, b) => {
        for (const [i, o] of order.entries()) {
          const by = compareKeys(a.keys[i], b.keys[i], o.direction);
          if (by) return by;
        }
        return 0;
      })
      .map(({ line }) => line);
  }
  const limit = Math.min(spec.limit ?? QUERY_LIMITS.rows, QUERY_LIMITS.rows);
  if (!Number.isInteger(limit) || limit < 1)
    throw new QueryError('limit is a whole number from 1.', `${at}.limit`);
  const shown = lines.slice(0, limit);
  return {
    columns,
    rows: shown.map((l) => l.values),
    ids: shown.map((l) => l.ids),
    // Where a total has a filter of its own, the records behind that total alone.
    own: shown.map((l) => l.own ?? {}),
    total: lines.length,
    grouped,
  };
}

function needParam(name, env, at) {
  if (!Object.hasOwn(env.params, name)) throw new QueryError(`There is no parameter "${name}".`, at);
}

/** A calculation on money is money, unless it divides money by money. */
function inheritFormat(columns, key, text, finished) {
  const column = columns.find((c) => c.name === key);
  const formats = refsOf(parseFormula(text))
    .map(({ path }) =>
      path.includes('.')
        ? finished?.get(path.split('.')[0])?.columns.find((c) => c.name === path.split('.')[1])
        : columns.find((c) => c.name === path),
    )
    .filter((c) => c?.format === 'currency');
  const from = formats[0];
  if (from && !(formats.length > 1 && text.includes('/')))
    Object.assign(column, { type: 'number', format: from.format });
}
function inheritFormatFrom(column, key, compute, resolved) {
  const visit = (name, depth) => {
    const property = resolved.get(name)?.property;
    if (property) return property.format === 'currency' ? [property] : [];
    return depth > 10 || !Object.hasOwn(compute, name)
      ? []
      : refsOf(parseFormula(compute[name])).flatMap(({ path }) => visit(path, depth + 1));
  };
  const money = visit(key, 0);
  if (money[0] && !(money.length > 1 && compute[key].includes('/')))
    Object.assign(column, { type: 'number', format: 'currency' });
}

function aggregate(fn, rows, read, env) {
  spend(env, rows.length);
  if (fn === 'count' && !read) return rows.length;
  const values = rows.flatMap((row) => [read(row)].flat(4).filter((v) => v !== null && v !== ''));
  if (fn === 'count') return values.length;
  if (fn === 'count_unique') return new Set(values).size;
  if (
    (fn === 'min' || fn === 'max') &&
    values.length &&
    values.every((v) => typeof v === 'string' && DATE.test(v))
  ) {
    return values.reduce((a, b) => ((fn === 'min') === a < b ? a : b));
  }
  const numbers = values.map(toNumber).filter((n) => n !== null);
  if (fn === 'sum') return cleanNumber(numbers.reduce((a, b) => a + b, 0));
  if (!numbers.length) return null;
  if (fn === 'avg') return cleanNumber(numbers.reduce((a, b) => a + b, 0) / numbers.length);
  return numbers.reduce((a, b) => (fn === 'min' ? Math.min(a, b) : Math.max(a, b)));
}

/** Adds groups with no rows, so a quiet week shows as zero instead of disappearing. */
function fillGroups(groups, spec, fields, resolved, env) {
  const groupBy = spec.groupBy;
  if (!groupBy.some((g) => g.fill)) return;
  const axes = groupBy.map((g, i) => {
    const seen = [...new Set([...groups.values()].map((group) => group.key[i]))];
    if (!g.fill) return seen;
    const property = resolved.get(g.field)?.property;
    if (property?.type === 'select') return [...new Set([...property.options.map((o) => o.name), ...seen])];
    const dates = seen.filter(isDate).sort();
    let from = dates[0];
    let to = dates.at(-1);
    // When the query is limited to a period, show that whole period.
    for (const condition of conditions(spec.filter)) {
      if (condition.op !== 'within' || ![g.field, fields[g.field]].includes(condition.field)) continue;
      const wanted =
        condition.value !== null && typeof condition.value === 'object' && 'param' in condition.value
          ? env.params[condition.value.param]
          : condition.value;
      const range = typeof wanted === 'string' ? resolveRange(wanted, env.today, env.weekStart) : null;
      if (range) [from, to] = [range.from, range.to];
    }
    if (!from || !to) return seen;
    const bucket = g.bucket ?? 'day';
    const out = [];
    for (
      let day = startOf(bucket, from, env.weekStart);
      day <= to && out.length < QUERY_LIMITS.fill;
      day = next(bucket, day)
    )
      out.push(day);
    return [...new Set([...out, ...seen])];
  });
  let keys = [[]];
  for (const axis of axes)
    keys = keys.flatMap((k) => axis.map((v) => [...k, v])).slice(0, QUERY_LIMITS.groups);
  for (const key of keys) {
    const id = JSON.stringify(key);
    if (!groups.has(id)) groups.set(id, { key, rows: [] });
  }
}
