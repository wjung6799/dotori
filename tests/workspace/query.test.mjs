// The query language that dashboards and AI apps use to ask about the school's records.
import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import { addMonths, isDate, resolveRange, startOf } from '../../lib/workspace/query/dates.js';
import {
  newEnv,
  normalizeQuery,
  QueryError,
  queryOrder,
  runQuery,
} from '../../lib/workspace/query/engine.js';
import { evaluate, FormulaError, parseFormula, rewriteRefs } from '../../lib/workspace/query/formula.js';
import { formatNumber, formatDate, formatDates } from '../../lib/workspace/query/values.js';
import { present } from '../../lib/workspace/query/present.js';

const env = () => ({ today: '2026-03-11', weekStart: 'monday', budget: { steps: 10_000 } });
const calc = (text, values = {}) => evaluate(parseFormula(text), (path) => values[path] ?? null, env());

describe('formulas', () => {
  for (const [text, expected] of [
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 - 4 - 3', 3],
    ['-2 + 5', 3],
    ['0.1 + 0.2', 0.3],
    ['{revenue} - {cost}', 1200],
    ['if({revenue} > 2000 and not {missing}, "big", "small")', 'big'],
    ['round(10 / 3, 2)', 3.33],
    ['8 / 0', null],
    ['{missing} * 2', null],
    ['{revenue} - {missing}', 3000],
    ['sum({list})', 6],
    ['count({list})', 3],
    ['days_between("2026-03-01", "2026-03-11")', 10],
    ['add_days("2026-02-27", 2)', '2026-03-01'],
    ['max("2026-01-05", "2026-02-01")', '2026-02-01'],
    ['"가나" + "다"', '가나다'],
    ['{list} == 2', true],
    ['{status} == "paid"', true],
    ['{status} != "PAID"', false],
    ['{status} == "open"', false],
    ['"2026-03-09T10:00" == "2026-03-09"', true],
  ])
    test(text, () =>
      assert.deepEqual(calc(text, { revenue: 3000, cost: 1800, list: [1, 2, 3], status: 'Paid' }), expected),
    );
  for (const text of [
    '1 +',
    '{open',
    '"open',
    'fetch(1)',
    'constructor(1)',
    '__proto__',
    'a.b',
    '1; 2',
    '[1]',
    'if(1,2)',
    'process',
  ])
    test(`refuses ${text}`, () => assert.throws(() => parseFormula(text), FormulaError));
  test('stops at size and depth limits', () => {
    assert.throws(() => parseFormula('('.repeat(500) + '1' + ')'.repeat(500)), FormulaError);
    assert.throws(() => parseFormula(Array(400).fill('1').join('+')), FormulaError);
  });
  test('renames references but never text that looks like one', () =>
    assert.equal(
      rewriteRefs('concat("{a}", {a})', () => 'b'),
      'concat("{a}", {b})',
    ));
});

describe('dates and values', () => {
  test('knows real days, week starts and month ends', () => {
    assert.deepEqual(
      [isDate('2026-02-29'), isDate('2028-02-29'), isDate('2026-03-09T24:00')],
      [false, true, false],
    );
    assert.equal(startOf('week', '2026-03-15', 'monday'), '2026-03-09');
    assert.equal(startOf('week', '2026-03-15', 'sunday'), '2026-03-15');
    assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
    assert.deepEqual(resolveRange('next_7_days', '2026-03-11', 'monday'), {
      from: '2026-03-11',
      to: '2026-03-17',
    });
    assert.deepEqual(resolveRange('last_month', '2026-01-11', 'monday'), {
      from: '2025-12-01',
      to: '2025-12-31',
    });
    assert.equal(resolveRange('whenever', '2026-03-11', 'monday'), null);
  });
  test('money has cents only when there are any', () => {
    assert.deepEqual(
      [1800, 12.5, 0].map((n) => formatNumber(n, 'currency')),
      ['$1,800', '$12.50', '$0'],
    );
    assert.equal(formatNumber(0.425, 'percent'), '42.5%');
    assert.equal(formatNumber(1234.567), '1,234.57');
  });
  test('dates are written as they stand', () => {
    assert.equal(formatDate('2026-12-07'), 'Dec 7, 2026');
    assert.match(formatDate('2026-12-07T16:30'), /^Dec 7, 2026, 4:30\sPM$/);
    assert.match(formatDates('2026-12-02', '2026-12-06'), /^Dec 2\s–\s6, 2026$/);
  });
});

const jobs = {
  name: { type: 'title' },
  rev: { type: 'number', format: 'currency' },
  cost: { type: 'number', format: 'currency' },
  date: { type: 'date' },
  st: {
    type: 'select',
    options: [
      { name: 'To do', slug: 'todo' },
      { name: 'Done', slug: 'done', tone: 'ok' },
    ],
  },
  client: { type: 'relation', of: 'clients', one: true },
  helpers: { type: 'relation', of: 'clients', one: false },
};
const source = (id, props, rows) => ({
  id,
  name: id,
  properties: new Map(Object.entries(props).map(([k, v]) => [k, { id: k, ...v }])),
  rows,
  byId: new Map(rows.map((r) => [r.id, r])),
});
const row = (id, title, props) => ({ id, title, props });
const world = (costB = 1400, extra = {}) => {
  const clients = source(
    'clients',
    { name: { type: 'title' }, city: { type: 'text' }, size: { type: 'number' } },
    [row('k', 'Kim', { city: 'Seoul', size: 3 }), row('l', 'Lee', { city: 'Busan', size: 4 })],
  );
  const rows = [
    row('a', 'A', {
      rev: 3000,
      cost: 1800,
      date: '2026-03-05',
      st: 'Done',
      client: ['k'],
      helpers: ['k', 'l'],
    }),
    row('b', 'B', { rev: 2000, cost: costB, date: '2026-03-20', st: 'Done', client: ['l'], helpers: [] }),
    row('c', 'C', { rev: 9000, cost: 100, date: '2026-03-21', st: 'To do', client: ['k'] }),
    row('o', 'Old', { rev: 7000, cost: 100, date: '2026-02-10', st: 'Done', client: [] }),
  ];
  return Object.assign(
    newEnv({
      today: '2026-03-11',
      sources: new Map([
        ['jobs', source('jobs', jobs, rows)],
        ['clients', clients],
      ]),
      params: { period: 'this_month', share: 0.5 },
    }),
    { strict: true },
    extra,
  );
};
const month = {
  source: 'jobs',
  fields: { revenue: 'rev', cost: 'cost', date: 'date' },
  filter: {
    and: [
      { field: 'st', op: 'equals', value: 'done' },
      { field: 'date', op: 'within', value: { param: 'period' } },
    ],
  },
  compute: { profit: '{revenue} - {cost}' },
  aggregates: { profit_total: { fn: 'sum', field: 'profit' }, jobs: { fn: 'count' } },
  derive: { each: '{profit_total} * {param.share}' },
};
const ask = (spec, e = world(), finished) => runQuery('q', normalizeQuery(spec), e, finished);

describe('queries', () => {
  test("adds up this month's finished jobs and splits the profit", () => {
    const result = ask(month);
    assert.deepEqual(result.rows, [{ profit_total: 1800, jobs: 2, each: 900 }]);
    assert.deepEqual(result.ids, [['a', 'b']]);
    assert.equal(result.columns.find((c) => c.name === 'each').format, 'currency');
    assert.equal(result.columns.find((c) => c.name === 'jobs').format, 'number');
    assert.equal(ask(month, world(1600)).rows[0].each, 800);
  });
  test('groups by week and shows quiet weeks as zero', () => {
    const weekly = ask({
      ...month,
      derive: undefined,
      groupBy: [{ field: 'date', bucket: 'week', fill: true }],
    });
    assert.deepEqual(
      weekly.rows.map((r) => [r.date, r.profit_total]),
      [
        ['2026-02-23', 0],
        ['2026-03-02', 1200],
        ['2026-03-09', 0],
        ['2026-03-16', 600],
        ['2026-03-23', 0],
        ['2026-03-30', 0],
      ],
    );
  });
  test('reads through a link as one value, and through many as a list', () => {
    const e = world();
    const r = ask(
      {
        source: 'jobs',
        fields: ['name', 'client', 'client.city', 'helpers.size', 'helpers'],
        filter: { field: 'client.city', op: 'equals', value: 'seoul' },
      },
      e,
    );
    assert.deepEqual(r.rows[0], {
      name: 'A',
      client: ['k'],
      client_city: 'Seoul',
      helpers_size: [3, 4],
      helpers: ['k', 'l'],
    });
    assert.deepEqual(present(r, e).rows, [
      { name: 'A', client: 'Kim', client_city: 'Seoul', helpers_size: '3, 4', helpers: 'Kim, Lee' },
      { name: 'C', client: 'Kim', client_city: 'Seoul', helpers_size: null, helpers: null },
    ]);
    const some = ask({
      source: 'jobs',
      fields: ['name'],
      filter: { field: 'helpers', op: 'some', value: { field: 'city', op: 'equals', value: 'Busan' } },
    });
    assert.deepEqual(some.rows, [{ name: 'A' }]);
  });
  test('compares linked records by name', () => {
    const names = (filter) => ask({ source: 'jobs', fields: ['name'], filter }).rows.map((r) => r.name);
    assert.deepEqual(names({ field: 'client', op: 'equals', value: 'kim' }), ['A', 'C']);
    assert.deepEqual(names({ field: 'client', op: 'contains', value: 'le' }), ['B']);
    assert.deepEqual(names({ field: 'client', op: 'is_empty' }), ['Old']);
    assert.deepEqual(names({ not: { field: 'client', op: 'any_of', value: ['Kim', 'Lee'] } }), ['Old']);
  });
  test('takes the short ways to write a query', () => {
    const short = {
      source: 'jobs',
      groupBy: ['st'],
      aggregates: { n: 'count', total: { fn: 'sum', field: 'rev' } },
      sort: ['-total'],
    };
    assert.deepEqual(ask(short).rows, [
      { st: 'Done', n: 3, total: 12000 },
      { st: 'To do', n: 1, total: 9000 },
    ]);
    assert.deepEqual(normalizeQuery(normalizeQuery(short)), normalizeQuery(short));
    const byCity = ask({ source: 'jobs', groupBy: ['client.city'], aggregates: { n: 'count' } });
    assert.deepEqual(byCity.rows, [
      { client_city: 'Busan', n: 1 },
      { client_city: 'Seoul', n: 2 },
      { client_city: null, n: 1 },
    ]);
    const computed = ask({
      source: 'jobs',
      fields: ['name'],
      compute: { margin: '({rev} - {cost}) / {rev}' },
      formats: { margin: 'percent' },
      limit: 1,
    });
    assert.equal(computed.rows[0].margin, 0.4);
    assert.equal(computed.columns.find((c) => c.name === 'margin').format, 'percent');
    assert.equal(computed.total, 4);
  });
  test('gives everything about a record when nothing is named', () =>
    assert.deepEqual(
      ask({ source: 'jobs', limit: 1 }).columns.map((c) => c.name),
      ['name', 'rev', 'cost', 'date', 'st', 'client'],
    ));
  test('sorts choices in their own order and keeps empty last', () => {
    const r = ask({ source: 'jobs', fields: ['name', 'st'], sort: ['st', '-name'] });
    assert.deepEqual(
      r.rows.map((x) => x.name),
      ['C', 'Old', 'B', 'A'],
    );
    const links = ask({ source: 'jobs', fields: ['name', 'client'], sort: ['-client'] });
    assert.deepEqual(
      links.rows.map((x) => x.name),
      ['B', 'A', 'C', 'Old'],
    );
  });
  test('uses results of another query and refuses loops', () => {
    const e = world();
    const finished = new Map([['month', runQuery('month', month, e)]]);
    const share = ask(
      { source: 'clients', fields: { name: 'name' }, derive: { gets: '{month.profit_total} * 0.5' } },
      e,
      finished,
    );
    assert.deepEqual(share.rows, [
      { name: 'Kim', gets: 900 },
      { name: 'Lee', gets: 900 },
    ]);
    assert.deepEqual(queryOrder({ a: { source: 'x', derive: { v: '{b.n}' } }, b: { source: 'x' } }), [
      'b',
      'a',
    ]);
    assert.throws(
      () =>
        queryOrder({
          a: { source: 'x', derive: { v: '{b.n}' } },
          b: { source: 'x', derive: { n: '{a.v}' } },
        }),
      /circle/,
    );
  });
  test('fills in every choice, in order', () => {
    const r = ask({
      source: 'jobs',
      filter: { field: 'st', op: 'equals', value: 'Done' },
      groupBy: [{ field: 'st', fill: true }],
      aggregates: { n: 'count' },
    });
    assert.deepEqual(r.rows, [
      { st: 'To do', n: 0 },
      { st: 'Done', n: 3 },
    ]);
  });
  test('names the exact place of a mistake', () => {
    const fails = (spec) => {
      try {
        ask({ source: 'jobs', ...spec });
      } catch (error) {
        return error instanceof QueryError ? error.path : error;
      }
      return 'no error';
    };
    assert.equal(fails({ fields: { x: 'gone' } }), 'queries.q.fields.x');
    assert.equal(fails({ source: 'nowhere' }), 'queries.q.source');
    assert.equal(
      fails({ filter: { and: [{ field: 'st', op: 'equals', value: 'nope' }] } }),
      'queries.q.filter.and[0].value',
    );
    assert.equal(fails({ filter: { field: 'rev', op: 'drop table', value: 1 } }), 'queries.q.filter.op');
    assert.equal(fails({ filter: { field: 'rev', op: 'gt', value: 'lots' } }), 'queries.q.filter.value');
    assert.equal(
      fails({ filter: { field: 'date', op: 'before', value: 'someday' } }),
      'queries.q.filter.value',
    );
    assert.equal(fails({ filter: { field: 'rev', op: 'contains', value: '3' } }), 'queries.q.filter.op');
    assert.equal(
      fails({ filter: { field: 'client.name.x', op: 'equals', value: '3' } }),
      'queries.q.filter.field',
    );
    assert.equal(
      fails({ fields: { __proto__x: 'rev', constructor: 'rev' } }),
      'queries.q.fields.constructor',
    );
    assert.equal(fails({ groupBy: [{ field: 'st', bucket: 'month' }] }), 'queries.q.groupBy[0].bucket');
    assert.equal(fails({ fields: ['name'], sort: ['rev'] }), 'queries.q.sort[0].field');
    assert.equal(fails({ fields: ['name'], limit: 0 }), 'queries.q.limit');
    assert.equal(fails({ fields: ['name'], derive: { x: '{gone} * 2' } }), 'queries.q.derive.x');
  });
  test('a choice nobody has any more finds nothing in a saved dashboard', () =>
    assert.deepEqual(
      ask(
        { source: 'jobs', fields: ['name'], filter: { field: 'st', op: 'equals', value: 'Gone' } },
        world(1400, { strict: false }),
      ).rows,
      [],
    ));
  test('stops when a query asks for too much', () =>
    assert.throws(() => ask(month, world(1400, { budget: { steps: 5 } })), /too much work/));
  test('a cleared filter means all', () =>
    assert.equal(
      ask(
        { source: 'jobs', fields: ['name'], filter: { field: 'st', op: 'equals', value: { param: 'who' } } },
        world(1400, { params: { who: null } }),
      ).rows.length,
      4,
    ));
});
