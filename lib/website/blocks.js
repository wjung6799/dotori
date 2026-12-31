// The sections a page of the website may be made of. Everything that handles sections reads this list:
// the checks before saving, the panel of the editor, the pages themselves and the guide AI apps get.
// What is not in it has no way onto a page.
//
// A rule says what a field holds: text, long, choice, number, switch, photo, photos, button, form,
// list, field, fields, color or items. `when` hides a field in the editor while it means nothing.
const text = (label, initial, help) => ({ label, rule: { kind: 'text' }, initial, help });
const long = (label, initial, help) => ({ label, rule: { kind: 'long' }, initial, help });
const choice = (label, options, initial = options[0]) => ({
  label,
  rule: { kind: 'choice', options },
  initial,
});
const photo = (label) => ({ label, rule: { kind: 'photo' } });
const flag = (label, help) => ({ label, rule: { kind: 'switch' }, help });
const buttonOf = (label) => ({ label, rule: { kind: 'button' } });
const align = choice('Words stand', ['left', 'center']);
const joined = flag('In one box with the section above');
const when = (field, conditions) => ({ ...field, when: conditions });
const MARKS =
  '## heading, - list, - [x] line with a check mark, 1. list, > quote, **bold**, *italic*, [link](https://…)';

export const SITE_BLOCKS = {
  hero: {
    label: 'Opening',
    about:
      'The first thing on a page. cover: words on a large photo. split: photo beside the words. plain: words alone. center: a wide band with the photo below. box: the title in a large box. title: a centered title with a small picture above.',
    fields: {
      eyebrow: text('Small line above'),
      title: { label: 'Title', rule: { kind: 'text', lines: true }, initial: 'Title' },
      tagline: text('Bold line under the title'),
      text: long('Text'),
      photo: photo('Photo'),
      layout: choice('Layout', ['cover', 'split', 'plain', 'center', 'box', 'title']),
      align: when(align, { layout: ['box', 'title'] }),
      button: buttonOf('Button'),
      second: buttonOf('Second button'),
    },
  },
  text: {
    label: 'Text',
    about:
      'Headings, paragraphs and lists. plain: on the page. box: in a large see-through box, with the title as its words stand. card: on a white card with the title in the middle. A paragraph wholly in italics is small print.',
    fields: {
      badge: when(text('Badge above the title'), { look: ['box', 'card'] }),
      title: text('Title'),
      aside: text('Quiet words after the title'),
      photo: photo('Round photo under the title'),
      body: { ...long('Text', 'Write here.'), help: MARKS },
      width: choice('Width', ['narrow', 'full']),
      look: choice('Look', ['plain', 'box', 'card']),
      align,
      joined,
    },
  },
  image: {
    label: 'Photo',
    about: 'One photo. banner: a strip across the page, cut from the middle of the photo.',
    fields: {
      title: text('Title'),
      photo: photo('Photo'),
      caption: text('Caption'),
      size: choice('Size', ['normal', 'wide', 'full', 'small', 'banner']),
      joined,
    },
  },
  gallery: {
    label: 'Gallery',
    about: 'Several photos in a grid.',
    fields: {
      title: text('Title'),
      photos: { label: 'Photos', rule: { kind: 'photos' } },
      columns: { label: 'Columns', rule: { kind: 'number', min: 2, max: 4 }, initial: 3 },
    },
  },
  compare: {
    label: 'Before and after',
    about: 'Two photos of the same place with a handle to drag between them.',
    interactive: true,
    fields: {
      before: photo('Before'),
      after: photo('After'),
      beforeLabel: text('Label for before'),
      afterLabel: text('Label for after'),
      caption: text('Caption'),
      direction: choice('Handle moves', ['sideways', 'up and down']),
      start: { label: 'Handle starts at (%)', rule: { kind: 'number', min: 0, max: 100 }, initial: 50 },
    },
  },
  button: {
    label: 'Button',
    about: 'A single call to action, or a document to open.',
    fields: {
      button: buttonOf('Button'),
      style: choice('Style', ['solid', 'outline', 'link']),
      align: choice('Place', ['left', 'center', 'full width']),
      joined,
    },
  },
  notice: {
    label: 'Notice',
    about:
      'A short message in a box. highlight: in the color of highlighted boxes. edge: white with a colored edge. band: across the whole page.',
    fields: {
      title: text('Title', 'Notice'),
      text: long('Text'),
      button: buttonOf('Link'),
      tone: choice('Tone', ['quiet', 'strong', 'highlight', 'edge', 'band']),
      align,
      color: when({ label: 'Color of the edge', rule: { kind: 'color' } }, { tone: ['edge'] }),
      narrow: flag('Only as wide as its words'),
      joined,
    },
  },
  faq: {
    label: 'Questions and answers',
    about: 'Questions that open to show the answer.',
    fields: {
      title: text('Title', 'FAQ'),
      items: {
        label: 'Questions',
        rule: {
          kind: 'items',
          max: 40,
          item: { question: { kind: 'text', label: 'Question' }, answer: { kind: 'long', label: 'Answer' } },
        },
        initial: [{ question: 'Question', answer: 'Answer' }],
      },
    },
  },
  cards: {
    label: 'Points',
    about: 'Short points side by side, such as steps or promises.',
    fields: {
      title: text('Title'),
      text: long('Text'),
      items: {
        label: 'Points',
        rule: {
          kind: 'items',
          max: 12,
          item: {
            icon: { kind: 'text', max: 8, label: 'Emoji' },
            title: { kind: 'text', label: 'Title' },
            badge: { kind: 'text', max: 60, label: 'Badge' },
            text: { kind: 'long', label: 'Text' },
            photo: { kind: 'photo', label: 'Photo' },
            button: { kind: 'button', label: 'Button' },
          },
        },
        initial: [{ title: 'Point', text: '' }],
      },
      look: choice('Look', ['lines', 'boxes', 'small']),
      columns: { label: 'Columns', rule: { kind: 'number', min: 1, max: 4 }, initial: 3 },
      align: when(align, { look: ['boxes', 'small'] }),
      numbered: flag('Number them'),
    },
  },
  quote: {
    label: 'Quote',
    about: 'Words of one person.',
    fields: { text: long('Quote', 'Quote'), by: text('Name') },
  },
  form: {
    label: 'Form',
    about: 'A form. Its answers are emailed to the office and kept under Inquiries.',
    interactive: true,
    fields: {
      form: { label: 'Form', rule: { kind: 'form' } },
      title: text('Title'),
      text: long('Text'),
      look: choice('Look', ['plain', 'box', 'card', 'top edge']),
      beside: flag('Short answers side by side'),
      marks: choice('Answers that must be given show', ['the word', 'a star', 'nothing']),
      wide: flag('Button as wide as the form'),
      foot: text('Small line under the button'),
    },
  },
  list: {
    label: 'List',
    about:
      'Rows of a table of this website, such as programs, people or dates. cards, rows and table fit most lists. agenda: one column per group. people: round photos. posts: news with a picture on top. calendar: months with marked days; a row that covers a whole month colors its heading. mentions: what others wrote about you. lines: one short line per row. pairs: a name left and a value right. legend: small icons in a row.',
    interactive: true,
    fields: {
      list: { label: 'List', rule: { kind: 'list' } },
      title: text('Title'),
      aside: text('Quiet words after the title'),
      text: long('Text'),
      layout: choice('Layout', [
        'cards',
        'rows',
        'table',
        'agenda',
        'people',
        'posts',
        'calendar',
        'mentions',
        'lines',
        'pairs',
        'legend',
      ]),
      look: when(choice('Look', ['plain', 'boxes', 'left edge', 'top edge', 'tint', 'outline']), {
        layout: [undefined, 'cards', 'table', 'agenda', 'people', 'lines'],
      }),
      columns: when(
        { label: 'Columns (0 for as many as fit)', rule: { kind: 'number', min: 0, max: 4 }, initial: 0 },
        { layout: [undefined, 'cards', 'people', 'posts', 'lines'] },
      ),
      lead: when(flag('The first one stands out'), { layout: [undefined, 'cards'], look: ['boxes'] }),
      align: when(align, { layout: ['mentions'] }),
      heading: when(text('Name of the first column'), { layout: ['table'] }),
      fields: { label: 'Fields on each item', rule: { kind: 'fields' } },
      colors: {
        label: 'Color by',
        rule: { kind: 'field', of: 'choice' },
        help: 'Uses the colors chosen for its options in the list.',
      },
      group: when(
        { label: 'Group by', rule: { kind: 'field', of: 'choice' } },
        { layout: ['agenda', 'lines'] },
      ),
      days: when({ label: 'Days to mark', rule: { kind: 'field', of: 'date' } }, { layout: ['calendar'] }),
      from: when(
        { ...text('First month'), help: 'Such as 2026-06. The month of the first row when left out.' },
        { layout: ['calendar'] },
      ),
      months: when(
        { label: 'Months', rule: { kind: 'number', min: 1, max: 24 }, initial: 12 },
        { layout: ['calendar'] },
      ),
      legend: when(flag('Say what the colors mean'), { layout: ['calendar'] }),
      foot: text('Small line below'),
      filters: { label: 'Visitors can filter by', rule: { kind: 'fields' } },
      filterStyle: choice('Filter looks like', ['buttons', 'menu']),
      limit: { label: 'Most to show (0 for all)', rule: { kind: 'number', min: 0, max: 200 }, initial: 0 },
      more: buttonOf('Link below the list'),
      joined,
    },
  },
  timetable: {
    label: 'Weekly schedule',
    about:
      'The timetable of group classes, with open spots, live from Classes in the admin console. The term, the line under the title and the classes are changed there, not here. Nothing about them is written in the draft.',
    live: true,
    fields: {
      title: text('Title', 'Weekly Schedule'),
      list: { label: 'Levels to explain above the classes', rule: { kind: 'list' } },
      listTitle: text('Title of the levels'),
      joined,
    },
  },
  reviews: {
    label: 'Google reviews',
    about:
      'Rating and reviews of the school, live from Google Maps. Shows nothing while Google is not connected.',
    live: true,
    fields: { title: text('Title', 'What families say') },
  },
  booking: {
    label: 'Free diagnostic times',
    about:
      'Open times for the free diagnostic, live from Booking in the admin console. While no time is open, visitors see the text and the form chosen here instead.',
    live: true,
    interactive: true,
    fields: {
      text: long('Text while no time is open'),
      form: { label: 'Form while no time is open', rule: { kind: 'form' } },
      title: text('Title of the form'),
      about: long('Text above the form'),
      foot: text('Small line under the button'),
    },
  },
  instagram: {
    label: 'Instagram',
    about: 'The public profile of an Instagram account, shown by Instagram itself.',
    fields: {
      title: text('Title'),
      profile: {
        label: 'Account name',
        rule: { kind: 'text', max: 40 },
        help: 'Such as dotori.school_yesol. Instagram learns that someone opened the page.',
      },
    },
  },
  facts: {
    label: 'Facts',
    about: 'Public fields of this row as a short list.',
    entryOnly: true,
    fields: { title: text('Title'), fields: { label: 'Fields', rule: { kind: 'fields' } } },
  },
  divider: { label: 'Divider', about: 'A thin line.', fields: {} },
};
/** Any section can stand closer to the one above it. In one box with another section, the box keeps its own rhythm. */
const space = { label: 'Space above', rule: { kind: 'choice', options: ['normal', 'close', 'closer'] } };
for (const spec of Object.values(SITE_BLOCKS)) spec.fields.space = space;

/** Pictures on the page of one row can point at the photos chosen for that row. */
export const ENTRY_PHOTOS = ['entry:cover', 'entry:before', 'entry:after'];
export const ENTRY_GALLERY = 'entry:gallery';
export const isEntryPhoto = (value) => ENTRY_PHOTOS.includes(value) || value === ENTRY_GALLERY;
export const TOKEN = /\{\{\s*([\w-]+)\s*\}\}/g;

export class SiteBlockError extends Error {}

const plain = (value, max) =>
  String(value)
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
    .slice(0, max);
const isLink = (value) =>
  /^(page|file):[\w-]{1,80}$/.test(value) || /^(https?:\/\/|mailto:|tel:)\S+$/i.test(value);
const isId = (value) => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

/** Checks a link on its own, for menus. */
export function cleanLink(value) {
  const link = plain(value ?? '', 2_000).trim();
  if (link && !isLink(link))
    throw new SiteBlockError(
      `"${link}" is not a link. Use page:<page id>, file:<file id>, https://…, mailto:… or tel:….`,
    );
  return link;
}

function cleanPhoto(value, at) {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'string' && (isId(value) || isEntryPhoto(value))) return value;
  throw new SiteBlockError(`${at} needs a file id.`);
}

export const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function cleanValue(rule, value, at) {
  if (value === null || value === undefined) return undefined;
  switch (rule.kind) {
    case 'text': {
      const words = plain(value, rule.max ?? 300);
      return rule.lines
        ? words
            .split('\n')
            .map((line) => line.replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .slice(0, 4)
            .join('\n')
        : words.replace(/\s+/g, ' ').trim();
    }
    case 'color':
      if (value === '') return undefined;
      if (!isColor(value)) throw new SiteBlockError(`${at} must be a color like #1f5f8b.`);
      return value;
    case 'long':
      return plain(value, 20_000).trimEnd();
    case 'choice':
      if (!rule.options.includes(value))
        throw new SiteBlockError(`${at} must be one of: ${rule.options.join(', ')}.`);
      return value;
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new SiteBlockError(`${at} must be a number.`);
      return Math.min(rule.max, Math.max(rule.min, Math.round(n)));
    }
    case 'switch':
      return value === true;
    case 'photo':
      return cleanPhoto(value, at);
    case 'photos':
      if (!Array.isArray(value) || value.length > 60)
        throw new SiteBlockError(`${at} needs a list of up to 60 file ids.`);
      return [...new Set(value.map((v) => cleanPhoto(v, at)).filter((v) => v !== undefined))];
    case 'button': {
      const button = value;
      const label = plain(button.label ?? '', 80).trim();
      return label ? { label, link: cleanLink(button.link) } : undefined;
    }
    case 'form':
    case 'list':
    case 'field':
      if (value === '') return undefined;
      if (!isId(value)) throw new SiteBlockError(`${at} needs an id.`);
      return value;
    case 'fields':
      if (!Array.isArray(value) || value.length > 40 || !value.every(isId))
        throw new SiteBlockError(`${at} needs a list of field ids.`);
      return [...new Set(value)];
    case 'items':
      if (!Array.isArray(value) || value.length > rule.max)
        throw new SiteBlockError(`${at} needs a list of up to ${rule.max}.`);
      return value.map((raw, i) => {
        const item = raw ?? {};
        return Object.fromEntries(
          Object.entries(rule.item).flatMap(([name, r]) => {
            const clean = cleanValue(r, item[name], `${at}[${i}].${name}`);
            return clean === undefined ? [] : [[name, clean]];
          }),
        );
      });
  }
}

/** Turns what an editor or an AI sent into a section we are willing to store. */
export function cleanBlock(input, newId, existing) {
  const type = String(input.type ?? existing?.type ?? '');
  const spec = Object.hasOwn(SITE_BLOCKS, type) ? SITE_BLOCKS[type] : undefined;
  if (!spec)
    throw new SiteBlockError(
      `"${type}" is not a section. Use one of: ${Object.keys(SITE_BLOCKS).join(', ')}.`,
    );
  const given = input.props ?? {};
  const unknown = Object.keys(given).find((name) => !Object.hasOwn(spec.fields, name));
  if (unknown)
    throw new SiteBlockError(
      `A ${type} section has no "${unknown}". It has: ${Object.keys(spec.fields).join(', ') || 'nothing to set'}.`,
    );
  const props = {};
  for (const [name, field] of Object.entries(spec.fields)) {
    const value = Object.hasOwn(given, name) ? given[name] : existing ? existing.props[name] : field.initial;
    const clean = cleanValue(field.rule, value, `${type}.${name}`);
    if (clean !== undefined && clean !== '') props[name] = clean;
  }
  return { id: existing?.id ?? (isId(input.id) ? input.id : newId()), type, props };
}

/** Documents that links lead to, in buttons and inside text. */
export const filesLinked = (part) => [
  ...new Set(
    [...(JSON.stringify(part ?? null) ?? '').matchAll(/(?:"|\]\()file:([\w-]{1,80})(?="|\))/g)].map(
      (m) => m[1],
    ),
  ),
];

/** Files that links on the website open: in menus, sections and the rows of tables. */
export const documentsOf = ({ menu, footer, announcement, pages, lists, tables }) =>
  filesLinked([
    menu,
    footer,
    announcement,
    pages.map((p) => p.blocks),
    lists.map((l) => l.template),
    tables.map((t) => t.rows),
  ]);

/** Sections with nothing to show in them are left out altogether. */
export function isEmptySection(type, props) {
  if (type === 'image') return !props.photo;
  if (type === 'gallery') return !props.photos?.length;
  if (type === 'compare') return !(props.before && props.after);
  if (type === 'button') return !props.button;
  return type === 'instagram' && !props.profile;
}

/** Every picture a section shows. */
export function photosIn(block) {
  const out = [];
  const spec = SITE_BLOCKS[block.type];
  for (const [name, field] of Object.entries(spec?.fields ?? {})) {
    const value = block.props[name];
    if (field.rule.kind === 'photo' && value) out.push(value);
    if (field.rule.kind === 'photos') out.push(...(value ?? []));
    if (field.rule.kind === 'items') {
      const keys = Object.entries(field.rule.item)
        .filter(([, r]) => r.kind === 'photo')
        .map(([key]) => key);
      for (const item of value ?? []) for (const key of keys) if (item[key]) out.push(item[key]);
    }
  }
  return out.filter((id) => !isEntryPhoto(id));
}
