// What a dashboard may be, what it shows, and how its charts are laid out.
import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import { checkDashboard } from '../../lib/workspace/dashboard/check.js';
import { runDashboard } from '../../lib/workspace/dashboard/evaluate.js';
import { diffDashboards } from '../../lib/workspace/dashboard/diff.js';
import { dashboardWords, componentWords } from '../../lib/workspace/dashboard/words.js';
import {
  chartData,
  colorsFor,
  compact,
  linePositions,
  OTHER,
  scaleFor,
  SERIES,
  spread,
  textWidth,
} from '../../lib/workspace/dashboard/chartMath.js';
import { fill, showValue, showParam, titled } from '../../lib/workspace/dashboard/show.js';
import { COMPONENTS } from '../../lib/workspace/dashboard/components.js';
import { normalizeQuery } from '../../lib/workspace/query/engine.js';

const source = (id, props, rows) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  properties: new Map(Object.entries(props).map(([k, v]) => [k, { id: k, ...v }])),
  rows,
  byId: new Map(rows.map((r) => [r.id, r])),
});
const row = (id, title, props) => ({ id, title, props });
const TERMS = [
  { name: 'Fall 2026', slug: 'fall-2026', also: ['this_term'] },
  { name: 'Winter 2027', slug: 'winter-2027', also: ['next_term', 'newest_term'] },
];
const STATUS = [
  { name: 'Draft', slug: 'draft', tone: 'mute' },
  { name: 'Open', slug: 'open', tone: 'warn' },
  { name: 'Paid', slug: 'paid', tone: 'ok' },
  { name: 'Void', slug: 'void', tone: 'mute' },
];
const world = () => {
  const families = source('families', { name: { type: 'title' }, email: { type: 'text' } }, [
    row('k', 'Kim', { email: 'kim@x' }),
    row('l', 'Lee', { email: null }),
  ]);
  const invoices = source(
    'invoices',
    {
      number: { type: 'title' },
      family: { type: 'relation', of: 'families', one: true },
      term: { type: 'select', options: TERMS },
      status: { type: 'select', options: STATUS, status: true },
      total: { type: 'number', format: 'currency' },
      due_on: { type: 'date' },
      overdue: { type: 'checkbox' },
    },
    [
      row('1', 'D-1', {
        family: ['k'],
        term: 'Fall 2026',
        status: 'Paid',
        total: 300,
        due_on: '2026-10-05',
        overdue: false,
      }),
      row('2', 'D-2', {
        family: ['l'],
        term: 'Winter 2027',
        status: 'Open',
        total: 450.5,
        due_on: '2026-12-20',
        overdue: true,
      }),
      row('3', 'D-3', {
        family: ['k'],
        term: 'Winter 2027',
        status: 'Open',
        total: 200,
        due_on: '2027-01-05',
        overdue: false,
      }),
      row('4', 'D-4', {
        family: ['k'],
        term: 'Winter 2027',
        status: 'Draft',
        total: 100,
        due_on: null,
        overdue: false,
      }),
    ],
  );
  return {
    sources: new Map([
      ['families', families],
      ['invoices', invoices],
    ]),
    today: '2026-12-30',
  };
};
const good = () => ({
  params: { term: { type: 'select', from: { source: 'invoices', field: 'term' }, default: 'newest_term' } },
  queries: {
    owed: {
      source: 'invoices',
      filter: {
        and: [
          { field: 'status', op: 'equals', value: 'open' },
          { field: 'term', op: 'equals', value: { param: 'term' } },
        ],
      },
      aggregates: { total: { fn: 'sum', field: 'total' }, count: 'count' },
    },
    all: { source: 'invoices', aggregates: { total: { fn: 'sum', field: 'total' } } },
    share: {
      source: 'invoices',
      aggregates: {
        mine: { fn: 'sum', field: 'total', filter: { field: 'status', op: 'equals', value: 'Open' } },
      },
      derive: { part: '{mine} / {all.total}' },
      formats: { part: 'percent' },
    },
    list: {
      source: 'invoices',
      fields: ['number', 'family', 'family.email', 'status', 'total', 'due_on'],
      sort: ['due_on'],
    },
    months: {
      source: 'invoices',
      fields: ['due_on', 'total', 'status'],
      groupBy: [{ field: 'due_on', bucket: 'month' }, 'status'],
      aggregates: { total: { fn: 'sum', field: 'total' } },
    },
  },
  layout: [
    {
      component: 'Grid',
      columns: 2,
      children: [
        {
          component: 'Metric',
          label: 'Still owed for {param.term}',
          data: 'owed',
          field: 'total',
          note: '{owed.count} invoices',
        },
        { component: 'Progress', label: 'Open part', data: 'share', value: 'mine', max: 'mine' },
      ],
    },
    {
      component: 'Section',
      title: 'Money',
      children: [
        {
          component: 'BarChart',
          title: 'By month',
          data: 'months',
          x: 'due_on',
          y: 'total',
          series: 'status',
          stacked: true,
        },
        {
          component: 'Table',
          title: 'Invoices',
          data: 'list',
          columns: ['number', { field: 'family_email', label: 'Mail' }, 'total'],
          limit: 2,
        },
        { component: 'ShareBar', title: 'By status', data: 'months', label: 'status', value: 'total' },
        {
          component: 'Agenda',
          title: 'Due',
          data: 'list',
          date: 'due_on',
          label: 'number',
          detail: 'family',
          color: 'status',
        },
        { component: 'Text', text: 'Open is {share.part} of everything.' },
      ],
    },
  ],
});
const paths = (input) => checkDashboard(input, world()).problems.map((p) => p.path);
const change = (edit) => {
  const d = good();
  edit(d);
  return d;
};

describe('checking a dashboard', () => {
  test('a good one passes, is stored in full, and stays the same when checked again', () => {
    const first = checkDashboard(good(), world());
    assert.deepEqual(first.problems, []);
    assert.deepEqual(first.warnings, []);
    assert.deepEqual(first.definition.queries.list.sort, [{ field: 'due_on', direction: 'asc' }]);
    const again = checkDashboard(first.definition, world());
    assert.deepEqual(again.definition, first.definition);
    assert.deepEqual(again.problems, []);
  });
  test('says where each thing is wrong, all at once', () => {
    const bad = change((d) => {
      d.layout[0].children[0].field = 'nope';
      d.layout[0].children[1].data = 'months';
      d.layout[1].children[0].colour = 'red';
      d.layout[1].children[1].columns = ['number', 'wrong'];
      d.layout[1].children[3].date = 'number';
      delete d.layout[1].children[2].title;
      d.layout.push({ component: 'Pie' });
    });
    const { problems } = checkDashboard(bad, world());
    assert.deepEqual(
      problems.map((p) => p.path).sort(),
      [
        'layout[0].children[0].field',
        'layout[0].children[1].data',
        'layout[0].children[1].max',
        'layout[0].children[1].value',
        'layout[1].children[0].colour',
        'layout[1].children[1].columns[1]',
        'layout[1].children[2].title',
        'layout[1].children[3].date',
        'layout[2].component',
      ].sort(),
    );
    assert.match(
      problems.find((p) => p.path.endsWith('columns[1]')).message,
      /It has: number, family, family_email, status, total, due_on\./,
    );
    assert.match(problems.find((p) => p.path === 'layout[2].component').message, /There are: Grid, Section/);
  });
  test('refuses misspelled keys instead of dropping them', () => {
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.group_by = ['term'];
        }),
      ),
      ['queries.owed'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.filter = { field: 'status', operator: 'equals', value: 'Open' };
        }),
      ),
      ['queries.owed.filter'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.filter.field = 'status';
        }),
      ),
      ['queries.owed.filter'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.params.term.kind = 'x';
        }),
      ),
      ['params.term'],
    );
  });
  test('says what was wrong where a value may be written in several ways', () => {
    const { problems } = checkDashboard(
      change((d) => {
        d.queries.all.aggregates.total.fn = 'total';
        d.queries.list.fields = 'number, total';
        d.queries.months.groupBy[0].bucket = 'monthly';
      }),
      world(),
    );
    assert.deepEqual(
      problems.map((p) => p.path),
      ['queries.all.aggregates.total.fn', 'queries.list.fields', 'queries.months.groupBy[0].bucket'],
    );
    assert.match(problems[0].message, /"count_unique"/);
    assert.match(problems[1].message, /one of: array, record/);
  });
  test('checks controls', () => {
    assert.deepEqual(
      paths(
        change((d) => {
          d.params.term.default = 'Spring 1999';
        }),
      ),
      ['params.term.default'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.params.term.from.field = 'total';
        }),
      ),
      ['params.term.from.field'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.params.term.from.source = 'nobody';
        }),
      ),
      ['params.term.from.source'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.params.other = { type: 'select' };
        }),
      ),
      ['params.other'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.filter.and[1].value.param = 'gone';
        }),
      ),
      ['queries.owed.filter.and[1].value'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.layout[0].children[0].label = '{param.gone} {list.total} {nobody.x}';
        }),
      ),
      ['layout[0].children[0].label'],
    );
  });
  test('refuses a choice no record can have, and unknown names', () => {
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.filter.and[0].value = 'Payed';
        }),
      ),
      ['queries.owed.filter.and[0].value'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.list.fields.push('phone');
        }),
      ),
      ['queries.list.fields.phone'],
    );
    for (const name of ['constructor', '1st', 'a b', 'param'])
      assert.equal(
        checkDashboard(
          change((d) => {
            d.queries[name] = { source: 'invoices' };
          }),
          world(),
        ).problems.length > 0,
        true,
        name,
      );
  });
  test('refuses keys a database could trip over', () => {
    assert.deepEqual(
      paths(
        change((d) => {
          d.layout[1].children[1].columns = [{ field: 'number', $where: 'x' }];
        }),
      ),
      ['layout[1].children[1].columns'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.layout[1].children[0].target = { value: 4, 'a.b': 1 };
        }),
      ),
      ['layout[1].children[0].target'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.layout[0].$set = 1;
        }),
      ),
      ['layout[0].$set'],
    );
    assert.deepEqual(
      paths(
        change((d) => {
          d.queries.owed.filter = { $gt: 1 };
        }),
      ),
      ['queries.owed.filter'],
    );
    const sneaky = JSON.parse(JSON.stringify(good()).replace('"columns":2', '"__proto__":{"x":1}'));
    const { definition, problems } = checkDashboard(sneaky, world());
    assert.deepEqual(
      [problems, Object.hasOwn(definition.layout[0], '__proto__'), definition.layout[0].x],
      [[], false, undefined],
    );
  });
  test('is not fooled by odd shapes', () => {
    for (const input of [
      null,
      [],
      'x',
      {},
      { queries: {}, layout: [] },
      { queries: { a: null }, layout: [null] },
      { queries: { a: { source: 'invoices' } }, layout: [{ component: 'constructor' }] },
      { queries: { a: { source: 'invoices' } }, layout: [{ component: 'Grid', children: 'x' }] },
      { queries: { a: { source: 'invoices' } }, layout: [{ component: 'Grid', children: [null, 3, 'x'] }] },
    ])
      assert.equal(checkDashboard(input, world()).problems.length > 0, true, JSON.stringify(input));
  });
  test('says when a query is not used', () => {
    assert.deepEqual(
      checkDashboard(
        change((d) => {
          d.queries.extra = { source: 'families', aggregates: { n: 'count' } };
        }),
        world(),
      ).warnings,
      ['The query "extra" is not shown anywhere.'],
    );
  });
  test('stops very deep and very large ones', () => {
    let part = { component: 'Text', text: 'x' };
    for (let i = 0; i < 5; i++) part = { component: 'Grid', children: [part] };
    assert.equal(
      paths(
        change((d) => {
          d.layout.push(part);
        }),
      ).length > 0,
      true,
    );
    assert.equal(
      paths(
        change((d) => {
          d.layout.push(...Array.from({ length: 61 }, () => ({ component: 'Text', text: 'x' })));
        }),
      ).includes('layout'),
      true,
    );
  });
});

describe('running a dashboard', () => {
  const run = (definition, given, extra) =>
    runDashboard(checkDashboard(definition, world()).definition, { ...world(), given, ...extra });
  test('a word such as newest_term becomes the term it is now', () => {
    const { params, queries } = run(good());
    assert.deepEqual(
      [params[0].value, params[0].default, params[0].options.length],
      ['Winter 2027', 'Winter 2027', 2],
    );
    assert.deepEqual(queries.owed.rows, [{ total: 650.5, count: 2 }]);
    assert.deepEqual(queries.owed.ids, [['2', '3']]);
    assert.deepEqual([queries.share.ids[0].length, queries.share.own[0].mine], [4, ['2', '3']]);
    assert.deepEqual(queries.owed.own, [{}]);
  });
  test('controls change the numbers; an empty one means all, and nonsense means the start', () => {
    assert.equal(run(good(), { term: 'Fall 2026' }).queries.owed.rows[0].count, 0);
    assert.equal(run(good(), { term: null }).queries.owed.rows[0].count, 2);
    assert.equal(run(good(), { term: 'Nope' }).params[0].value, 'Winter 2027');
    assert.equal(run(good(), { term: { $gt: '' } }).params[0].value, 'Winter 2027');
    assert.equal(run(good(), { strange: 1 }).params.length, 1);
  });
  test('one broken query leaves the others alone', () => {
    const { definition } = checkDashboard(good(), world());
    definition.queries.all.aggregates.total.field = 'gone';
    const { queries } = runDashboard(definition, world());
    assert.match(queries.all.issue.message, /not a field/);
    assert.match(queries.share.issue.message, /^This uses "all", which has a problem/);
    assert.equal(queries.owed.issue, undefined);
    assert.equal(queries.owed.rows.length, 1);
  });
  test('a saved choice that no longer exists finds nothing instead of failing', () => {
    const { definition } = checkDashboard(good(), world());
    definition.queries.owed.filter.and[0].value = 'Retired';
    assert.equal(runDashboard(definition, world()).queries.owed.rows[0].count, 0);
  });
  test('does not go on for ever', () => {
    const big = world();
    const inv = big.sources.get('invoices');
    inv.rows = Array.from({ length: 3000 }, (_, i) => ({ ...inv.rows[i % 4], id: `x${i}` }));
    const heavy = {
      queries: {
        a: {
          source: 'invoices',
          fields: ['number'],
          compute: Object.fromEntries(
            Array.from({ length: 30 }, (_, i) => [
              `c${i}`,
              `if(${Array.from({ length: 40 }, () => '{total} > 1').join(' and ')}, 1, 2)`,
            ]),
          ),
        },
        b: { source: 'invoices', aggregates: { n: { fn: 'count' } } },
      },
      layout: [],
    };
    heavy.queries.a = normalizeQuery(heavy.queries.a);
    const { queries } = runDashboard(heavy, big);
    assert.match(queries.a.issue.message, /too much at once/);
    assert.equal(queries.b.rows[0].n, 3000);
  });
  test('several kinds of control', () => {
    const d = {
      params: {
        when: { type: 'range', default: 'this_month' },
        day: { type: 'date' },
        least: { type: 'number', default: 100 },
        late: { type: 'checkbox' },
        word: { type: 'text', label: 'Number has' },
      },
      queries: {
        a: {
          source: 'invoices',
          fields: ['number'],
          filter: {
            and: [
              { field: 'due_on', op: 'within', value: { param: 'when' } },
              { field: 'total', op: 'gte', value: { param: 'least' } },
              { field: 'overdue', op: 'equals', value: { param: 'late' } },
              { field: 'number', op: 'contains', value: { param: 'word' } },
              { field: 'due_on', op: 'on_or_after', value: { param: 'day' } },
            ],
          },
        },
      },
      layout: [{ component: 'Table', data: 'a' }],
    };
    assert.deepEqual(checkDashboard(d, world()).problems, []);
    const go = (given) =>
      runDashboard(checkDashboard(d, world()).definition, { ...world(), given }).queries.a.rows.map(
        (r) => r.number,
      );
    assert.deepEqual(go(), ['D-2']);
    assert.deepEqual(go({ when: null }), ['D-1', 'D-2', 'D-3', 'D-4']);
    assert.deepEqual(go({ when: '2026-10-01..2026-12-31' }), ['D-1', 'D-2']);
    assert.deepEqual(go({ when: null, least: 400 }), ['D-2']);
    assert.deepEqual(go({ when: null, late: true }), ['D-2']);
    assert.deepEqual(go({ when: null, late: false }), ['D-1', 'D-2', 'D-3', 'D-4']);
    assert.deepEqual(go({ when: null, word: 'd-3' }), ['D-3']);
    assert.deepEqual(go({ when: null, day: '2027-01-01' }), ['D-3']);
    const { params } = runDashboard(checkDashboard(d, world()).definition, world());
    assert.equal(params.find((p) => p.name === 'word').label, 'Number has');
    assert.equal(params.find((p) => p.name === 'when').options[2].label, 'This month');
  });
});

describe('texts', () => {
  test('are filled in with formatted values', () => {
    const { definition, data } = checkDashboard(good(), world());
    assert.equal(
      fill('{owed.total} from {owed.count} for {param.term}, {nobody.x}', data),
      '$650.50 from 2 for Winter 2027, –',
    );
    const words = dashboardWords(definition, data);
    assert.match(words, /^Controls: Term: Winter 2027/);
    assert.match(words, /Still owed for Winter 2027: \$650\.50\. 2 invoices/);
    assert.match(words, /Open is 61\.9% of everything\./);
    assert.match(words, /Table "Invoices"\nNumber \| Mail \| Total\nD-1 \| kim@x \| \$300/);
    assert.match(words, /## Money/);
  });
  test('periods read as people write them', () => {
    const at = (value, bucket) => showValue(value, { type: 'date', bucket });
    assert.equal(at('2026-12-01', 'month'), 'Dec 2026');
    assert.equal(at('2026-10-01', 'quarter'), 'Oct – Dec 2026');
    assert.equal(at('2026-01-01', 'year'), '2026');
    assert.match(at('2026-12-28', 'week'), /^Dec 28, 2026\s–\sJan 3, 2027$/);
    assert.equal(at('2026-12-28'), 'Dec 28, 2026');
    assert.equal(titled('paid_on'), 'Paid on');
    assert.equal(
      showParam({ type: 'range', value: '2026-12-01..2026-12-06' }).replace(/\s/g, ' '),
      'Dec 1 – 6, 2026',
    );
    assert.equal(showParam({ type: 'select', value: null }), 'all');
  });
  test('the guide names every part and every required setting', () => {
    const words = componentWords();
    for (const name of Object.keys(COMPONENTS)) assert.match(words, new RegExp(`^${name}: `, 'm'));
    assert.match(words, /\n {2}field: The number\n/);
    assert.match(words, /\n {2}note\?: /);
  });
});

describe('comparing two versions', () => {
  const stored = (edit) => checkDashboard(change(edit ?? (() => {})), world()).definition;
  test('nothing changed', () => {
    const d = diffDashboards(stored(), stored());
    assert.deepEqual([d.marks, d.added, d.changed, d.removed, d.moved], [{}, [], [], [], false]);
  });
  test('a changed query marks the parts that use it, also through another query', () => {
    const d = diffDashboards(
      stored(),
      stored((x) => {
        x.queries.all.filter = { field: 'overdue', op: 'equals', value: true };
      }),
    );
    // Values filled in later are left open in the names people read.
    assert.deepEqual(d.changed, ['Open part', 'Open is … of everything.']);
    assert.deepEqual(d.marks, { 'layout[0].children[1]': 'changed', 'layout[1].children[4]': 'changed' });
  });
  test('a changed control marks what it filters', () => {
    const d = diffDashboards(
      stored(),
      stored((x) => {
        x.params.term.default = 'this_term';
      }),
    );
    assert.deepEqual(d.changed, ['Still owed for …']);
  });
  test('added, removed, moved, renamed', () => {
    const d = diffDashboards(
      stored(),
      stored((x) => {
        const [bars] = x.layout[1].children.splice(0, 1);
        x.layout[1].children.push(bars, { component: 'Metric', label: 'New', data: 'all', field: 'total' });
        x.layout[1].children.shift();
        x.layout[0].children[0].label = 'Owed';
      }),
    );
    assert.deepEqual([d.added, d.removed, d.moved], [['New'], ['Invoices'], true]);
    assert.deepEqual(d.changed, ['Owed']);
    assert.equal(d.marks['layout[1].children[4]'], 'added');
  });
});

describe('chart data', () => {
  const columns = [
    { name: 'day', type: 'date' },
    { name: 'month', type: 'date', bucket: 'month' },
    { name: 'site', type: 'text' },
    { name: 'status', type: 'choice', status: true, options: STATUS },
    { name: 'subject', type: 'choice', options: ['Reading', 'Writing', 'Math'].map((name) => ({ name })) },
    { name: 'cost', type: 'number', format: 'currency' },
    { name: 'n', type: 'number' },
  ];
  const chart = (rows, x, y, series) => chartData({ query: { columns, rows }, x, y, series, nameOf: titled });
  test('keeps two students with one name apart, and adds up one day', () => {
    const same = [
      { site: 'Kim', day: '2026-03-02', cost: 100 },
      { site: 'Kim', day: '2026-03-02', cost: 50 },
    ];
    assert.equal(chart(same, 'site', ['cost']).places.length, 2);
    const byDay = chart(same, 'day', ['cost']);
    assert.deepEqual(
      byDay.places.map((p) => [p.label, p.rows]),
      [['Mar 2', [0, 1]]],
    );
    assert.deepEqual(byDay.series[0].values, [150]);
  });
  test('a choice keeps its color whatever the filter leaves out', () => {
    const all = chart(
      [
        { month: '2026-01-01', subject: 'Reading', cost: 1 },
        { month: '2026-01-01', subject: 'Math', cost: 2 },
      ],
      'month',
      ['cost'],
      'subject',
    );
    const few = chart([{ month: '2026-02-01', subject: 'Math', cost: 2 }], 'month', ['cost'], 'subject');
    assert.deepEqual(
      all.series.map((s) => [s.name, s.color]),
      [
        ['Reading', SERIES[0]],
        ['Math', SERIES[2]],
      ],
    );
    assert.deepEqual(
      few.series.map((s) => [s.name, s.color]),
      [['Math', SERIES[2]]],
    );
    assert.equal(all.places[0].label, 'Jan 2026');
    assert.equal(few.places[0].label, 'Feb');
  });
  test('a state has the color it means, and two muted ones differ', () => {
    const colors = colorsFor(columns[3], ['Paid', 'Void', 'Draft', 'Strange']);
    assert.equal(colors.get('Paid'), '#1c8463');
    assert.equal(colors.get('Open'), '#e08e36');
    assert.notEqual(colors.get('Void'), colors.get('Draft'));
    assert.equal(colors.get('Strange'), OTHER);
  });
  test('folds what has no color of its own into Other, without losing a row', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((site, i) => ({
      month: '2026-02-01',
      site,
      cost: i + 1,
    }));
    const { series } = chart(rows, 'month', ['cost'], 'site');
    assert.deepEqual(
      series.map((s) => [s.name, s.values[0]]),
      [
        ['a', 1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
        ['e', 5],
        ['Other', 21],
      ],
    );
    assert.deepEqual(series.at(-1).rows[0], [5, 6, 7]);
    assert.equal(chart(rows.slice(0, 6), 'month', ['cost'], 'site').series.length, 6);
  });
  test('a missing number is a gap and not zero', () =>
    assert.deepEqual(
      chart(
        [
          { day: '2026-03-01', cost: null },
          { day: '2026-03-02', cost: 5 },
        ],
        'day',
        ['cost'],
      ).series[0].values,
      [null, 5],
    ));
  test('several numbers are several series, in fixed colors', () =>
    assert.deepEqual(
      chart([{ site: 'a', cost: 1, n: 2 }], 'site', ['cost', 'n']).series.map((s) => [
        s.name,
        s.color,
        s.values,
      ]),
      [
        ['Cost', SERIES[0], [1]],
        ['N', SERIES[1], [2]],
      ],
    ));
});

describe('the axis', () => {
  test('uses round steps that cover the data', () => {
    assert.deepEqual(scaleFor([1800, 900], { zero: true }).ticks, [0, 500, 1000, 1500, 2000]);
    assert.deepEqual(scaleFor([-300, 700], { zero: true }), {
      min: -500,
      max: 750,
      ticks: [-500, -250, 0, 250, 500, 750],
    });
    assert.deepEqual(scaleFor([1, 2, 3], { zero: true, whole: true }).ticks, [0, 1, 2, 3]);
    assert.deepEqual(scaleFor([0.1, 0.2, 0.3], { zero: true }).ticks, [0, 0.1, 0.2, 0.3]);
  });
  test('still works with nothing, one value or only zeros', () => {
    for (const values of [[], [0], [5], [-5], [0, 0]]) {
      const { min, max, ticks } = scaleFor(values, { zero: true });
      assert.ok(min < max && ticks.length > 1, JSON.stringify(values));
    }
  });
  test('writes short numbers', () => {
    assert.equal(compact(1500, { format: 'currency' }), '$1.5K');
    assert.equal(compact(0.4, { format: 'percent' }), '40%');
    assert.equal(compact(12), '12');
  });
  test('keeps the real distance between dates', () => {
    const places = ['2026-03-01', '2026-03-02', '2026-03-11'].map((value) => ({ value }));
    assert.deepEqual(linePositions(places, true), [0, 0.1, 1]);
    assert.deepEqual(linePositions(places, false), [0, 0.5, 1]);
  });
  test('moves labels apart, and gives up when they would leave their lines', () => {
    assert.deepEqual(spread([50, 52], 14, 14, 0, 100), [50, 64]);
    assert.deepEqual(spread([98, 99], 14, 14, 0, 100), [86, 100]);
    assert.equal(spread([50, 50, 50, 50], 14, 14, 0, 100), null);
    assert.ok(textWidth('도토리', 10) > textWidth('abc', 10));
  });
});
