// How an AI app learns to change the website. The sections and operations are written out from the
// very rules that check them, so the guide cannot promise something the checks refuse.
import { z } from 'zod';
import { SITE_BLOCKS } from './blocks.js';
import { ANSWERS, COLUMN_TYPES, FIELD_LOOKS, FORM_KINDS, NEEDED_ANSWERS } from './model.js';
import { siteOperation } from './operations.js';

const RULES = `The website has pages made of sections, tables that hold its facts (programs, team, calendar, blog posts…), lists that show rows of a table on pages, and forms.

- Everything you change is a draft. Visitors see it only after a person has looked at it and published it in Dotori. You cannot publish, take a page down, or bring an earlier version back.
- Change facts where they are kept. A date, a teacher or a price that stands in a table is changed with row.update there, once, and every list that shows it follows. Do not type the same facts into a text section.
- Many pages exist in English and in Korean. When a fact or a sentence changes on one, look at its other version (versionOf) and change it there too, or ask the person.
- A list shows the rows that meet its "where", and of those rows only the listed fields. The other columns of a table stay private. Never put phone numbers of families, names of students or notes about them into a table or a page.
- The weekly schedule, Google reviews and open diagnostic times are live from the console and from Google. You can choose where they stand; what they say is changed there.
- Photos: a file id from read_website "files", or the file_id of a picture in a note, which is then copied. Write alt.set for every new photo: what it shows, without the names of children. A file cannot be uploaded from here; ask the person to add it in Dotori under Website, or to put it in a note.
- Links are page:<page id>, file:<file id> of a PDF, https://…, mailto:… or tel:…, in buttons, menus and inside text as [words](page:<page id>).
- One call takes many operations, all or nothing. Give new things a key and use it right away in the same call: add a table with key "camp", then a list with table "camp" and key "weeks", then a section { "type": "list", "props": { "list": "weeks" } }.
- Lists and options that are sent as a whole (menu.set items, fields of a form or a list) replace what was there. Read them first and send all of them.
- Text on the page made for each row may use {{title}}, {{summary}} and {{field name}}.
- A property described with "Only when" is kept but not shown otherwise. A photo, gallery or button section with nothing in it is left out of the page.
- The first opening section of a page is its main heading. Your own scripts, HTML and embeds are not possible.`;

export const EXAMPLE = [
  {
    op: 'site.update',
    announcement: {
      title: 'Spring registration opens March 22',
      text: '…',
      button: 'Got it',
      on: 'home',
      until: '2027-04-05',
    },
  },
  { op: 'row.update', tableId: '<Team>', rowId: '<row>', cells: { Role: 'Lead Teacher' } },
  {
    op: 'table.add',
    key: 'events',
    name: 'Open house events',
    columns: [
      { name: 'Event', type: 'text' },
      { name: 'Day', type: 'date' },
      { name: 'Place', type: 'text' },
    ],
    rows: [{ cells: { Event: 'Spring open house', Day: '2027-03-06', Place: 'Bellevue' } }],
  },
  {
    op: 'list.add',
    key: 'soon',
    table: 'events',
    name: 'Open houses',
    sorts: [{ column: 'Day', direction: 'asc' }],
    fields: ['Day', 'Place'],
  },
  {
    op: 'page.add',
    path: '/open-house',
    title: 'Open House',
    menu: true,
    blocks: [
      { type: 'hero', props: { title: 'Open House', layout: 'box' } },
      { type: 'list', props: { list: 'soon', layout: 'rows' } },
    ],
  },
];

// ── Sections ────────────────────────────────────────────────────────────────

const HOLDS = {
  button: '{ label, link }',
  color: 'color like #1f5f8b',
  photo: 'file id',
  photos: 'list of file ids',
  form: 'form id or key',
  list: 'list id or key',
  fields: 'list of fields of that list, by name or id',
  switch: 'true or false',
  long: 'text with Markdown',
};
function holds(rule) {
  if (rule.kind === 'text') return rule.lines ? 'text, up to 4 lines' : 'text';
  if (rule.kind === 'choice') return rule.options.join(' | ');
  if (rule.kind === 'number') return `${rule.min} to ${rule.max}`;
  if (rule.kind === 'field')
    return `a field of that list ${rule.of === 'date' ? 'that holds dates' : 'with options'}, by name or id`;
  if (rule.kind === 'items')
    return `list of up to ${rule.max} { ${Object.entries(rule.item)
      .map(([name, r]) => `${name}: ${holds(r)}`)
      .join(', ')} }`;
  return HOLDS[rule.kind] ?? rule.kind;
}
const conditions = (when) =>
  Object.entries(when)
    .map(
      ([name, values]) => `${name} is ${values.map((v) => (v === undefined ? 'not set' : v)).join(' or ')}`,
    )
    .join(' and ');

const sections = () =>
  Object.entries(SITE_BLOCKS)
    .map(([type, spec]) =>
      [
        `${type}: ${spec.about}${spec.entryOnly ? ' Only on the page of one row.' : ''}`,
        ...Object.entries(spec.fields)
          .filter(([name]) => name !== 'space')
          .map(
            ([name, { label, rule, help, when }]) =>
              `  ${name}: ${holds(rule)} (${label}${help ? `. ${help}` : ''})${when ? ` Only when ${conditions(when)}.` : ''}`,
          ),
      ].join('\n'),
    )
    .join('\n');

// ── Operations ──────────────────────────────────────────────────────────────

/** A JSON schema in one line, the way a person would jot it down. */
function shape(schema) {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return schema.enum.join(' | ');
  if (schema.anyOf) return [...new Set(schema.anyOf.map(shape))].join(' | ');
  if (schema.type === 'array') return `[${shape(schema.items)}]`;
  if (schema.type === 'object' && schema.properties)
    return `{ ${Object.entries(schema.properties)
      .map(([name, of]) => `${name}${schema.required?.includes(name) ? '' : '?'}: ${shape(of)}`)
      .join(', ')} }`;
  if (schema.type === 'object') return '{ name: value }';
  return (
    { string: 'text', integer: 'number', boolean: 'true or false' }[schema.type] ?? schema.type ?? 'any value'
  );
}

/** What the names inside mean, once each. */
function meanings(schema, found = new Map()) {
  for (const [name, of] of Object.entries(schema.properties ?? {})) {
    if (of.description) found.set(`${name}: ${of.description}`, true);
    meanings(of, found);
  }
  for (const inner of [schema.items, ...(schema.anyOf ?? []), ...(schema.oneOf ?? [])])
    if (inner) meanings(inner, found);
  return found;
}

function operations() {
  const schema = z.toJSONSchema(siteOperation, { io: 'input', unrepresentable: 'any', reused: 'inline' });
  const all = schema.oneOf ?? schema.anyOf;
  const lines = all.map(({ properties: { op, ...properties }, required }) => {
    const body = shape({ type: 'object', properties, required });
    return `${op.const} ${body}`;
  });
  return `${lines.join('\n')}\n\nWhat the names mean:\n${[...meanings({ anyOf: all }).keys()].join('\n')}`;
}

const pairs = (all) =>
  Object.entries(all)
    .map(([name, words]) => `${name}: ${words}`)
    .join('. ');

let written = null;
export function websiteGuide() {
  written ??= [
    RULES,
    `# Sections\nEvery section also has space: normal | close | closer (room above it).\n${sections()}`,
    `# Operations\nA ? marks what can be left out. In an update, what is left out stays as it is.\n${operations()}`,
    `# Words used above\nColumn types: ${pairs(COLUMN_TYPES)}.\nLooks of a field: ${pairs(FIELD_LOOKS)}.\nKinds of form: ${pairs(FORM_KINDS)}. Each needs questions answered as: ${pairs(
      Object.fromEntries(Object.entries(NEEDED_ANSWERS).map(([kind, needed]) => [kind, needed.join(', ')])),
    )}.\nAnswers: ${pairs(ANSWERS)}.`,
    `# Example\n${JSON.stringify(EXAMPLE)}`,
  ].join('\n\n');
  return written;
}
