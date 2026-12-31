// Changes to the draft of the website, the same for the editor and for AI apps. What they refer to
// is checked in ./draft.js.
import { z } from 'zod';
import { SITE_BLOCKS } from './blocks.js';
import {
  ANSWERS,
  COLUMN_TYPES,
  DATE_STYLES,
  EXTRA_COLORS,
  FIELD_LOOKS,
  FORM_FIELD_TYPES,
  FORM_KINDS,
  ORGANIZATION_KINDS,
  SITE_LANGUAGES,
} from './model.js';

const id = z.string().min(1).max(100);
const key = id
  .optional()
  .describe(
    'A temporary name for what this adds, so later changes in the same call can use it: page:KEY in links, KEY wherever an id goes',
  );
const short = z.string().max(300);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a color like #1f5f8b');
const link = z
  .string()
  .max(2_000)
  .describe('page:<page id>, file:<file id> of a PDF, https://…, mailto:… or tel:…');
const width = z.number().int().min(320).max(1600).nullable();
const entries = z.array(z.object({ id: id.optional(), label: z.string().max(80), link })).max(40);
const menuEntries = z
  .array(
    z.object({
      id: id.optional(),
      label: z.string().max(80),
      link: link.optional(),
      strong: z.boolean().optional().describe('Looks like a button'),
      items: entries.max(20).optional().describe('Entries that open below this one'),
    }),
  )
  .max(40);
const seo = z
  .object({
    title: short,
    description: z.string().max(500),
    image: id.nullable().describe('File id'),
    noindex: z.boolean(),
  })
  .partial();
const place = id
  .nullable()
  .optional()
  .describe('Put it after this id. null puts it first. Left out, it goes last');

const pageLooks = {
  language: z
    .enum(SITE_LANGUAGES)
    .nullable()
    .optional()
    .describe('When this page is not in the language of the website'),
  versionOf: id
    .nullable()
    .optional()
    .describe('Page id of the same page in another language. Visitors can switch between them'),
  width: width.optional().describe('Widest its contents get, in pixels'),
};

export const blockInput = z.object({
  type: z.enum(Object.keys(SITE_BLOCKS)),
  props: z.record(z.string().max(40), z.unknown()).optional(),
});

const columnProps = {
  name: z.string().min(1).max(100),
  type: z.enum(Object.keys(COLUMN_TYPES)),
  options: z.array(z.string().min(1).max(100)).max(60).describe('The options of a choice, in order'),
  help: z.string().max(300).describe('A note for the office about what to write here. Never public'),
};
const column = z
  .object({ key, ...columnProps })
  .partial()
  .required({ name: true, type: true });
const cells = z
  .record(z.string().max(100), z.unknown())
  .describe(
    'Values by column name or id. text and long: words. number: a number. choice: the name of an option. switch: true or false. date: "2027-01-04" or { "start", "end" }. link: as in buttons. photo: a file id. photos: a list of file ids. null empties a cell',
  );
const rowProps = {
  cells,
  slug: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .describe('Last part of its address, for lists whose rows have pages'),
  off: z.boolean().optional().describe('true keeps the row in the table but off the website'),
};

const listFields = z
  .array(
    z.union([
      short,
      z.object({
        column: short,
        label: z
          .string()
          .max(100)
          .optional()
          .describe('Its name for visitors. The name of the column when left out'),
        look: z
          .enum(Object.keys(FIELD_LOOKS))
          .optional()
          .describe('Where and how the value stands on an item'),
        color: color
          .nullable()
          .optional()
          .describe(
            'Color of the words, or of the pill or badge around them. null goes back to the usual one',
          ),
        colors: z
          .record(short, color)
          .optional()
          .describe('Color of each option, for sections that color by this field'),
        dates: z
          .enum(DATE_STYLES)
          .nullable()
          .optional()
          .describe(
            'short: Sept. 7–18. year: Sept 21 – Dec 19, 2026. long: June 22 – July 3. full: November 4, 2026',
          ),
      }),
    ]),
  )
  .max(40)
  .describe('Columns visitors may see, by name or id, in order. Other columns never leave the table');
const listProps = {
  name: z.string().min(1).max(100),
  where: z
    .array(
      z.object({
        column: short,
        is: z
          .array(z.union([short, z.boolean()]))
          .min(1)
          .max(40)
          .describe('Any of these values'),
      }),
    )
    .max(8)
    .describe('Conditions a row has to meet, all of them. An empty list shows every row'),
  sorts: z
    .array(z.object({ column: short, direction: z.enum(['asc', 'desc']) }))
    .max(5)
    .describe('An empty list keeps the order of the table'),
  title: short.nullable().describe('Column with the title for visitors. The first column when null'),
  summary: short.nullable().describe('Column with the words under the title'),
  cover: short.nullable().describe('Photo column'),
  before: short.nullable().describe('Photo column'),
  after: short.nullable().describe('Photo column'),
  gallery: short.nullable().describe('Column of several photos'),
  fields: listFields,
  detail: z.boolean().describe('Whether each row gets a page of its own'),
  path: z.string().max(300).describe('Pages of single rows open under this address, such as /blog'),
  width: width.describe('Widest the page of one row gets, in pixels'),
  template: z
    .array(blockInput)
    .max(100)
    .describe(
      'Sections of the page of one row. Text may use {{title}}, {{summary}} and {{field name}}; photos may be entry:cover, entry:before, entry:after or entry:gallery',
    ),
};

const formField = z.object({
  id: id.optional(),
  label: z.string().min(1).max(200),
  type: z.enum(FORM_FIELD_TYPES),
  required: z.boolean().optional(),
  as: z
    .enum(Object.keys(ANSWERS))
    .optional()
    .describe('What the answer is, so the office finds it in its place. Each at most once in a form'),
  help: z.string().max(500).optional(),
  example: z
    .string()
    .max(200)
    .optional()
    .describe('Grey words inside the empty field. For a menu: the name of its empty choice'),
  menu: z.boolean().optional().describe('Offer the options in a menu, also when there are only a few'),
  lines: z.number().int().min(2).max(12).optional().describe('How many lines tall a long answer starts'),
  options: z.array(z.string().min(1).max(200)).max(60).optional().describe('For choice and choices'),
});
const formProps = {
  name: z.string().min(1).max(100),
  kind: z
    .enum(Object.keys(FORM_KINDS))
    .describe(
      'message: emails the office. waitlist: also joins the 1:1 waitlist. diagnostic: emails the office and confirms to the parent',
    ),
  fields: z.array(formField).min(1).max(40),
  button: z.string().min(1).max(60),
  done: z.string().max(1_000).describe('Shown after sending'),
};

export const siteOperation = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('site.update'),
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(500).optional(),
    theme: z
      .object({
        accent: color,
        background: color,
        panel: color,
        ink: color,
        font: z.enum(['sans', 'serif', 'humanist']).describe('humanist is Segoe UI, Tahoma or Verdana'),
        headings: z.enum(['sans', 'serif']),
        corners: z.enum(['square', 'soft', 'round', 'large']),
        header: z
          .enum(['bar', 'center', 'banner', 'pills'])
          .describe('pills: logo left, menu in the middle, stays in view while scrolling'),
        width: z.enum(['normal', 'roomy', 'wide']).describe('1080, 1160 or 1320 pixels'),
        spacing: z.enum(['airy', 'close']),
        titles: z.enum(['large', 'modest']),
        footer: z.enum(['columns', 'center']).describe('center: links, then the words, in the middle'),
        colors: z
          .strictObject(
            Object.fromEntries(
              Object.entries(EXTRA_COLORS).map(([name, about]) => [name, color.nullable().describe(about)]),
            ),
          )
          .partial()
          .describe('Further colors. Only what changes; null goes back to the usual one'),
      })
      .partial()
      .optional(),
    logo: id.nullable().optional().describe('File id'),
    icon: id.nullable().optional().describe('File id of the small browser icon'),
    announcement: z
      .object({
        title: short,
        text: z.string().max(2_000),
        button: z.string().min(1).max(40),
        until: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional()
          .describe('First day it no longer shows'),
        on: z.enum(['home', 'every page']),
      })
      .nullable()
      .optional()
      .describe('The popup: a message that opens over the page once per visit. null takes it away'),
    organization: z
      .object({
        kind: z.enum(ORGANIZATION_KINDS),
        email: short.optional(),
        phone: short.optional(),
        street: short.optional(),
        city: short.optional(),
        region: short.optional(),
        postcode: short.optional(),
        country: short.optional(),
      })
      .nullable()
      .optional()
      .describe('Who runs the website, told to search engines. Only what is public anyway'),
  }),
  z.strictObject({ op: z.literal('menu.set'), items: menuEntries.describe('The whole menu') }),
  z.strictObject({
    op: z.literal('footer.set'),
    text: z.string().max(2_000).optional(),
    links: entries.optional(),
  }),

  z.strictObject({
    op: z.literal('page.add'),
    key,
    path: z.string().max(300),
    title: z.string().min(1).max(200),
    seo: seo.optional(),
    blocks: z.array(blockInput).max(200).optional(),
    after: place,
    menu: z.boolean().optional().describe('Also add it to the menu'),
    ...pageLooks,
  }),
  z.strictObject({
    op: z.literal('page.update'),
    pageId: id,
    path: z.string().max(300).optional(),
    title: z.string().min(1).max(200).optional(),
    seo: seo.optional(),
    hidden: z.boolean().optional().describe('true keeps the page in the draft but off the website'),
    ...pageLooks,
  }),
  z.strictObject({ op: z.literal('page.remove'), pageId: id }),
  z.strictObject({ op: z.literal('page.move'), pageId: id, after: id.nullable() }),

  z.strictObject({
    op: z.literal('block.add'),
    key,
    in: id.describe('Page id, or list id for the page of one row'),
    after: place,
    block: blockInput,
  }),
  z.strictObject({
    op: z.literal('block.update'),
    blockId: id,
    props: z.record(z.string().max(40), z.unknown()).describe('Only what changes. null clears a value'),
  }),
  z.strictObject({ op: z.literal('block.remove'), blockId: id }),
  z.strictObject({ op: z.literal('block.move'), blockId: id, after: id.nullable() }),

  z.strictObject({
    op: z.literal('table.add'),
    key,
    name: z.string().min(1).max(100),
    about: z.string().max(500).optional().describe('A note for the office. Never public'),
    columns: z.array(column).min(1).max(40).describe('The first one is the title of a row and holds text'),
    rows: z
      .array(z.object({ key, ...rowProps }))
      .max(500)
      .optional(),
  }),
  z.strictObject({
    op: z.literal('table.update'),
    tableId: id,
    name: z.string().min(1).max(100).optional(),
    about: z.string().max(500).optional(),
  }),
  z.strictObject({ op: z.literal('table.remove'), tableId: id }),
  z.strictObject({ op: z.literal('column.add'), tableId: id, after: place, column }),
  z.strictObject({
    op: z.literal('column.update'),
    tableId: id,
    column: short.describe('Its name or id'),
    name: columnProps.name.optional(),
    options: columnProps.options.optional().describe('All options, in order. One still in use cannot go'),
    help: columnProps.help.optional(),
  }),
  z.strictObject({ op: z.literal('column.remove'), tableId: id, column: short }),
  z.strictObject({
    op: z.literal('option.rename'),
    tableId: id,
    column: short,
    from: z.string().max(100),
    to: z.string().min(1).max(100),
  }),
  z.strictObject({ op: z.literal('row.add'), tableId: id, key, after: place, ...rowProps }),
  z.strictObject({
    op: z.literal('row.update'),
    tableId: id,
    rowId: id,
    ...rowProps,
    cells: cells.optional().describe('Only what changes. null empties a cell'),
  }),
  z.strictObject({ op: z.literal('row.remove'), tableId: id, rowId: id }),
  z.strictObject({ op: z.literal('row.move'), tableId: id, rowId: id, after: id.nullable() }),

  z.strictObject({
    op: z.literal('list.add'),
    key,
    table: id.describe('Table id'),
    ...z.object(listProps).partial().required({ name: true }).shape,
  }),
  z.strictObject({ op: z.literal('list.update'), listId: id, ...z.object(listProps).partial().shape }),
  z.strictObject({ op: z.literal('list.remove'), listId: id }),

  z.strictObject({
    op: z.literal('form.add'),
    key,
    ...z.object(formProps).partial().required({ name: true, fields: true }).shape,
  }),
  z.strictObject({ op: z.literal('form.update'), formId: id, ...z.object(formProps).partial().shape }),
  z.strictObject({ op: z.literal('form.remove'), formId: id }),

  z.strictObject({
    op: z.literal('alt.set'),
    fileId: id,
    text: z
      .string()
      .max(500)
      .describe(
        'What the photo shows, for people who cannot see it. For a document, the name visitors see. Public',
      ),
  }),
  z.strictObject({
    op: z.literal('redirect.set'),
    from: z.string().max(300),
    to: z
      .string()
      .max(300)
      .nullable()
      .describe('page:<page id> or an address of the website. null removes it'),
  }),
]);
export const siteOperations = z.array(siteOperation).min(1).max(100);
