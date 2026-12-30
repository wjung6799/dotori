// How to write a dashboard, for AI apps. The parts and their settings come from the same list that
// the check goes by, so the two cannot drift apart.
import { LIMITS } from './components.js';
import { componentWords } from './words.js';

const EXAMPLE = {
  params: {
    term: {
      type: 'select',
      label: 'Term',
      from: { source: 'classes', field: 'term' },
      default: 'newest_term',
    },
  },
  queries: {
    open: {
      source: 'invoices',
      filter: {
        and: [
          { field: 'status', op: 'equals', value: 'Open' },
          { field: 'term', op: 'equals', value: { param: 'term' } },
        ],
      },
      aggregates: { owed: { fn: 'sum', field: 'outstanding' }, invoices: 'count' },
    },
    months: {
      source: 'invoices',
      filter: { field: 'paid_on', op: 'within', value: 'last_12_months' },
      groupBy: [{ field: 'paid_on', bucket: 'month', fill: true }],
      aggregates: { received: { fn: 'sum', field: 'collected' } },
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
          data: 'open',
          field: 'owed',
          note: 'Invoices: {open.invoices}',
        },
        {
          component: 'BarChart',
          title: 'Received by month',
          data: 'months',
          x: 'paid_on',
          y: 'received',
        },
      ],
    },
  ],
};

export const dashboardGuide = () => `A dashboard is { "params", "queries", "layout" }.
- queries: questions to the school's records, in exactly the form query_school_data takes. Each has a name. How to ask is explained at the end.
- layout: a list of parts from top to bottom. A part is { "component": "Metric", …its settings }. The setting "data" is the name of a query, and every field a part names must be in that query's result.
- params (optional): controls people can set, by name: { "type", "label"?, "default"?, … }. A filter uses one as its value: { "field": "term", "op": "equals", "value": { "param": "term" } }. A control without a default starts empty, and an empty control filters nothing. Types: select, with "options": ["A", { "value": "b", "label": "B" }] or with "from": { "source": "classes", "field": "term" } to take the choices of a field; range, for "within", where "options" may name the periods to offer; date; number; text; and checkbox, which is true or filters nothing. The controls appear above the dashboard by themselves.

Parts and their settings (? means optional):
${componentWords()}

- Texts may hold values: {query.field} for a query that returns a single line, {param.name} for what a control is set to. Values come formatted.
- A query returns a single line when it has aggregates and no groupBy. Metric, Progress and texts need that.
- To compare with an earlier time, give two aggregates their own filter: { "now": { "fn": "sum", "field": "collected", "filter": … }, "before": … }.
- "fill": true in groupBy keeps quiet weeks and months in a chart as zero, over the whole range the filter asks for.
- Name dates and terms by words such as last_12_months or newest_term, so that the dashboard keeps up with the calendar.
- People can click a number, bar or row to see the records behind it. You do not have to add anything for that.
- Up to ${LIMITS.queries} queries, ${LIMITS.params} controls and ${LIMITS.parts} parts.

What makes a good one
- It answers one question somebody has in the office. Put the two to four numbers that matter first, then what explains them, then the list of cases to act on.
- Say what a number is in its label ("Still owed", not "Total"), and add a note only where someone could misread it.
- Use a chart only where the shape matters: BarChart or LineChart for change over time, BarChart for comparing, ShareBar for parts of a whole. A few rows are better as a Table.
- A query that can be empty needs an "empty" text that says what this means ("Nobody is late with a payment.").

Example
${JSON.stringify(EXAMPLE)}

How to go about it
1. Try your definition with preview_dashboard until it has no problems and the numbers are what you expect.
2. Hand it in with save_dashboard_draft, and give the person the link. They look at it and publish it. You cannot publish it.
3. To change an existing one, start from what get_dashboard returns, change only what was asked, and send the whole definition with its revision.`;
