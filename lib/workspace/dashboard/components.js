// What a dashboard is made of. The check, the screen and the guide for AI apps all go by this list.
//
// A dashboard is { params, queries, layout }: controls people can set, questions to the school's
// records (see ../query/engine.js), and the parts that show the answers, from top to bottom.

export const LIMITS = { queries: 20, params: 8, parts: 60, depth: 4, chars: 60_000 };

// Kinds of property: text (may hold {query.field} and {param.name}), number, flag, one (one of a
// list), query (the name of a query), field (a name in that query's result), fields, columns,
// target. `is` limits a field to a kind of column.
const text = (help, more) => ({ kind: 'text', help, ...more });
const field = (help, more) => ({ kind: 'field', help, ...more });
const number = (help) => ({ kind: 'number', help });
const flag = (help) => ({ kind: 'flag', help });
const must = { required: true };

const title = text('Above the part');
const note = text('A quiet line under the title');
const empty = text('What to say when there is nothing');
const data = { kind: 'query', help: 'Name of a query', required: true };
const chart = {
  title: { ...title, ...must },
  note,
  data,
  x: field('Dates or categories', must),
  y: { kind: 'fields', is: 'number', help: 'A number, or a list of them', required: true },
  series: field('Splits a single y into one color per value, such as status'),
  target: { kind: 'target', help: '{ "value": 40, "label": "Goal" }: a dashed line to compare with' },
  height: number('Pixels, 120 to 480. Default 220'),
  empty,
};

export const COMPONENTS = {
  Grid: {
    help: 'Places parts side by side in equal columns. They wrap on a narrow screen',
    children: true,
    props: { columns: number('1 to 6. Default: as many as fit') },
  },
  Section: { help: 'A titled group of parts', children: true, props: { title: { ...title, ...must }, note } },
  Text: {
    help: 'A sentence or two, for what a number cannot say',
    props: { text: text('The words', must), quiet: flag('Smaller and lighter') },
  },
  Metric: {
    help: 'One headline number, from a query that returns a single line',
    props: {
      label: text('What the number is', must),
      data,
      field: field('The number', must),
      compare: field('The number to compare with. Shows how much it changed', { is: 'number' }),
      compareLabel: text('What it is compared with, such as "last month"'),
      lowerIsBetter: flag('A rise is bad news'),
      note,
    },
  },
  Progress: {
    help: 'How much of a whole is reached, from a query that returns a single line',
    props: {
      label: text('What is filling up', must),
      data,
      value: field('How much there is', { is: 'number', ...must }),
      max: field('How much there could be', { is: 'number', ...must }),
      note,
    },
  },
  BarChart: {
    help: 'Columns over time, or bars per category',
    props: {
      ...chart,
      stacked: flag('Puts the series on top of each other'),
      horizontal: flag('Lying bars. Used by itself when the names are long'),
      labels: flag('Writes the value above every column'),
    },
  },
  LineChart: { help: 'A trend over time', props: { ...chart, area: flag('Shades the area under the line') } },
  ShareBar: {
    help: 'One total split into its parts, with the amount and share of each',
    props: {
      title: { ...title, ...must },
      note,
      data,
      label: field('Name of each part', must),
      value: field('Size of each part', { is: 'number', ...must }),
      empty,
    },
  },
  Table: {
    help: 'Rows and columns',
    props: {
      title,
      note,
      data,
      columns: {
        kind: 'columns',
        help: 'Which, in order: ["number", { "field": "due_on", "label": "Due" }]. Default: all',
      },
      limit: number('Rows to show at first. Default 10'),
      empty,
    },
  },
  Agenda: {
    help: 'What happens on which day, listed under the dates',
    props: {
      title,
      note,
      data,
      date: field('The day, with or without a time', { is: 'date', ...must }),
      label: field('What happens', must),
      detail: field('A few more words, such as the teacher'),
      color: field('Colors each entry by this choice'),
      empty,
    },
  },
};

export const PARAM_TYPES = ['select', 'range', 'date', 'number', 'text', 'checkbox'];

/** Every part of a layout with its place in it, parents before children. */
export function* partsOf(layout, path = 'layout', depth = 1) {
  if (!Array.isArray(layout)) return;
  for (const [i, part] of layout.entries()) {
    const at = `${path}[${i}]`;
    yield { part, path: at, depth };
    if (part && typeof part === 'object') yield* partsOf(part.children, `${at}.children`, depth + 1);
  }
}

/** The words that name a part: its title, or whatever comes closest. */
export const nameOfPart = (part) => part.title ?? part.label ?? part.text ?? part.component;
