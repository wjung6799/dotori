// Applies changes to a copy of the website's draft. Checks everything the changes refer to and saves
// nothing. Whether files exist is the one thing left to the caller: `files` lists the new ones.
import { invalid, WorkspaceError } from '../workspace/errors.js';
import {
  cleanBlock,
  cleanLink,
  documentsOf,
  isEntryPhoto,
  photosIn,
  SITE_BLOCKS,
  SiteBlockError,
} from './blocks.js';
import { newId } from './ids.js';
import { ANSWERS, cleanPath, isPhotoColumn, linkedPage, NEEDED_ANSWERS, pageLink, slugify } from './model.js';
import { cleanCell, columnOf, rowTitle, titleColumn } from './tables.js';
import { mapLinks } from './text.js';

const MAX = { pages: 100, blocks: 100, tables: 40, rows: 1000, lists: 60, forms: 20 };
const words = (text) => text.normalize('NFC').trim();
const oneLine = (text) => words(text).replace(/\s+/g, ' ');
/** An object without what is empty. */
const filled = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(
      ([, v]) => v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length),
    ),
  );

function missing(what, id, available) {
  throw new WorkspaceError(
    'not_found',
    `There is no ${what} "${id}" on the website.`,
    available ? { available } : {},
  );
}
const limit = (message) => new WorkspaceError('invalid', message);
/** A mistake in what was sent, told as one. */
const checked = (run) => {
  try {
    return run();
  } catch (error) {
    if (error instanceof SiteBlockError) throw invalid(error.message);
    throw error;
  }
};
const address = (value) => {
  try {
    return cleanPath(value);
  } catch (error) {
    throw invalid(error.message);
  }
};

/** What a new list shows on the page of one row until somebody changes it. */
const DEFAULT_TEMPLATE = [
  { type: 'hero', props: { title: '{{title}}', text: '{{summary}}', photo: 'entry:cover', layout: 'split' } },
  { type: 'facts', props: {} },
  { type: 'gallery', props: { photos: ['entry:gallery'] } },
];

/**
 * Returns { draft, touched, ids, files, summary }.
 * - touched: what each change was about, so two people changing different things do not get in each
 *   other's way.
 * - ids: the ids given to what was added with a key.
 * - files: photos and documents that are new to the website.
 */
export function applyOperations(before, operations) {
  const draft = structuredClone(before);
  const touched = new Set();
  const ids = {};
  const notes = [];
  const known = filesOf(before);

  const real = (id) => (Object.hasOwn(ids, id) ? ids[id] : id);
  const remember = (key, id) => {
    if (!key) return;
    if (Object.hasOwn(ids, key)) throw invalid(`The key "${key}" is used twice.`);
    ids[key] = id;
  };
  const find = (list, what, name) => (id) =>
    list().find((x) => x.id === real(id)) ??
    missing(
      what,
      id,
      list().map((x) => ({ id: x.id, [name]: x[name] })),
    );
  const page = find(() => draft.pages, 'page', 'path');
  const table = find(() => draft.tables, 'table', 'name');
  const list = find(() => draft.lists, 'list', 'name');
  const form = find(() => draft.forms, 'form', 'name');
  const column = (of, name) =>
    columnOf(of, real(name)) ??
    of.columns.find((c) => c.name === name) ??
    missing(
      `column of "${of.name}" called`,
      name,
      of.columns.map((c) => c.name),
    );
  const row = (of, id) => of.rows.find((r) => r.id === real(id)) ?? missing(`row in "${of.name}"`, id);

  const holders = () => [
    ...draft.pages.map((p) => ({ id: p.id, blocks: p.blocks })),
    ...draft.lists.map((l) => ({ id: l.id, blocks: l.template, list: l })),
  ];
  const holder = (id) => holders().find((h) => h.id === real(id)) ?? missing('page', id);
  const blockAt = (id) => {
    for (const owner of holders()) {
      const index = owner.blocks.findIndex((b) => b.id === real(id));
      if (index >= 0) return { ...owner, index, block: owner.blocks[index] };
    }
    return missing('section', id);
  };

  const link = (value) => {
    const target = linkedPage(value ?? '');
    if (!target) return checked(() => cleanLink(value));
    if (!draft.pages.some((p) => p.id === real(target)))
      throw invalid(`There is no page "${target}". Links use page:<page id>.`, {
        pages: draft.pages.map((p) => ({ id: p.id, path: p.path, title: p.title })),
      });
    return pageLink(real(target));
  };
  /** Links inside a text. One that leads nowhere loses its address and keeps its words. */
  const linked = (text) =>
    mapLinks(text.normalize('NFC'), (target) => {
      try {
        return link(target);
      } catch {
        return null;
      }
    });
  const freePath = (value, own) => {
    const path = address(value);
    const other =
      draft.pages.find((p) => p.path === path && p.id !== own) ??
      draft.lists.find((l) => l.detail && path.startsWith(`${l.path}/`) && rowAt(l, path));
    if (other) throw invalid(`"${other.title ?? other.name}" already uses the address ${path}.`);
    return path;
  };
  const rowAt = (of, path) =>
    draft.tables.find((t) => t.id === of.table)?.rows.some((r) => r.slug && `${of.path}/${r.slug}` === path);

  const place = (into, item, after) => {
    if (after === undefined) return void into.push(item);
    const at = after === null ? -1 : into.findIndex((x) => x.id === real(after));
    if (after !== null && at < 0) missing('place', after);
    into.splice(at + 1, 0, item);
  };
  const move = (from, item, after) => {
    from.splice(from.indexOf(item), 1);
    place(from, item, after);
  };
  const room = (count, most, what) => {
    if (count >= most) throw limit(`The website can hold at most ${most} ${what}.`);
  };

  const menu = (items) =>
    items
      .filter((i) => i.label.trim())
      .map((i) => ({
        id: i.id ?? newId('mi'),
        label: oneLine(i.label),
        link: link(i.link ?? ''),
        ...(i.strong ? { strong: true } : {}),
        ...(i.items?.length ? { items: menu(i.items) } : {}),
      }));

  // ── Pages ───────────────────────────────────────────────────────────────

  const looks = (target, input) => {
    if (input.language !== undefined) {
      if (input.language && input.language !== draft.language) target.language = input.language;
      else delete target.language;
      touched.add(`${target.id}.language`);
    }
    if (input.versionOf !== undefined) {
      if (input.versionOf) {
        // All versions point at the same one.
        const other = page(input.versionOf);
        const first = other.versionOf ?? other.id;
        if (first === target.id) throw invalid('A page cannot be another version of itself.');
        target.versionOf = first;
        for (const p of draft.pages) if (p.versionOf === target.id) p.versionOf = first;
      } else delete target.versionOf;
      touched.add(`${target.id}.language`);
    }
    if (input.width !== undefined) {
      if (input.width) target.width = input.width;
      else delete target.width;
      touched.add(`${target.id}.width`);
    }
    const first = target.versionOf ?? target.id;
    const group = draft.pages.filter((p) => p.id === first || p.versionOf === first);
    const said = (p) => p.language ?? draft.language;
    const twin = group.find((p) => p !== target && said(p) === said(target));
    if (twin)
      throw invalid(
        `"${twin.title}" and "${target.title}" are versions of the same page, so they need different languages.`,
      );
  };

  // ── Sections ────────────────────────────────────────────────────────────

  /** Names an AI wrote are turned into ids: keys of this call, field names, and {{field name}}. */
  const block = (input, of, existing) => {
    const type = input.type ?? existing?.type;
    const spec = SITE_BLOCKS[type];
    if (spec?.entryOnly && !of)
      throw invalid(`A ${type} section belongs on the page of one row. Add it to a list.`);
    const props = { ...input.props };
    /** A field of a list by its id, its name for visitors, or the name of its column. */
    const fieldNamed = (within, name) =>
      within.fields.find((f) => f.id === name) ??
      within.fields.find((f) => f.label === name) ??
      within.fields.find((f) => f.column === name || columnOf(table(within.table), f.column)?.name === name);
    const shownList = () => draft.lists.find((l) => l.id === (props.list ?? existing?.props.list));
    const text = (value) =>
      linked(
        value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (all, name) => {
          if (!of) return all;
          if (name === 'title' || name === 'summary') return `{{${name}}}`;
          const field = fieldNamed(of, name);
          if (!field)
            throw invalid(
              `{{${name}}} is not a field of "${of.name}". It has: ${['title', 'summary', ...of.fields.map((f) => f.label)].join(', ')}.`,
            );
          return `{{${field.id}}}`;
        }),
      );
    const convert = (rule, value) => {
      if (value === null || value === undefined) return value;
      if ((rule.kind === 'text' || rule.kind === 'long') && typeof value === 'string') return text(value);
      if (rule.kind === 'button' && typeof value === 'object')
        return { ...value, link: link(String(value.link ?? '')) };
      if (rule.kind === 'form') return value ? form(String(value)).id : value;
      if (rule.kind === 'list') return value ? list(String(value)).id : value;
      return value;
    };
    const fields = Object.entries(spec?.fields ?? {});
    for (const [name, field] of fields) {
      if (!Object.hasOwn(props, name)) continue;
      props[name] = convert(field.rule, props[name]);
      if (field.rule.kind === 'items' && Array.isArray(props[name])) {
        const { item } = field.rule;
        const strange = props[name]
          .flatMap((each) => Object.keys(each ?? {}))
          .find((k) => !Object.hasOwn(item, k));
        if (strange)
          throw invalid(`An entry of ${name} has no "${strange}". It has: ${Object.keys(item).join(', ')}.`);
        props[name] = props[name].map((each) =>
          Object.fromEntries(Object.entries(each ?? {}).map(([k, v]) => [k, convert(item[k], v)])),
        );
      }
    }
    // Fields are looked up last: which list they belong to is known only now.
    for (const [name, field] of fields) {
      const value = props[name];
      if (value === null || value === undefined) continue;
      const within = type === 'list' ? shownList() : of;
      const one = (wanted) => {
        const found = wanted && within && fieldNamed(within, wanted);
        if (wanted && !found)
          throw invalid(
            `"${wanted}" is not a field here. There are: ${within?.fields.map((f) => f.label).join(', ') || 'none'}.`,
          );
        return found?.id;
      };
      if (field.rule.kind === 'field') props[name] = one(value);
      if (field.rule.kind === 'fields' && Array.isArray(value)) props[name] = value.map(one);
    }
    const clean = checked(() => cleanBlock({ type, props }, () => newId('sk'), existing));
    const own = Object.values(clean.props)
      .flat()
      .find((v) => typeof v === 'string' && isEntryPhoto(v));
    if (!of && own) throw invalid(`${own} can only be used on the page of one row.`);
    return clean;
  };
  const blocks = (all, of) => {
    if (all.length > MAX.blocks) throw limit(`A page can hold at most ${MAX.blocks} sections.`);
    return all.map((b) => block(b, of));
  };

  // ── Tables ──────────────────────────────────────────────────────────────

  const newColumn = (of, input) => {
    const name = oneLine(input.name);
    if (of.columns.some((c) => c.name === name))
      throw invalid(`"${of.name}" already has a column "${name}".`);
    if (!of.columns.length && input.type !== 'text')
      throw invalid('The first column of a table is the title of its rows, so it holds text.');
    const made = { id: newId('cl'), name, type: input.type };
    if (input.type === 'choice') made.options = options(input.options ?? []);
    if (input.help?.trim()) made.help = words(input.help);
    remember(input.key, made.id);
    return made;
  };
  const options = (names) => {
    const all = names.map(oneLine).filter(Boolean);
    const twice = all.find((name, i) => all.indexOf(name) !== i);
    if (twice) throw invalid(`The option "${twice}" is there twice.`);
    return all;
  };
  const cell = (found, value) => {
    const isText = typeof value === 'string';
    if (isText && (found.type === 'text' || found.type === 'long')) value = linked(value);
    if (isText && found.type === 'link') value = link(value);
    return checked(() => cleanCell(found, value));
  };
  const fill = (of, target, input) => {
    for (const [name, value] of Object.entries(input.cells ?? {})) {
      const found = column(of, name);
      const clean = cell(found, value);
      if (clean === undefined) delete target.cells[found.id];
      else target.cells[found.id] = clean;
      touched.add(`${target.id}.${found.id}`);
    }
    if (!rowTitle(of, target)) throw invalid(`A row of "${of.name}" needs a "${titleColumn(of).name}".`);
    if (input.slug !== undefined) {
      const slug = input.slug ? slugify(input.slug, '') : '';
      if (input.slug && !slug) throw invalid(`"${input.slug}" cannot be used in an address.`);
      if (slug && of.rows.some((r) => r !== target && r.slug === slug))
        throw invalid(`Another row of "${of.name}" already uses the address "${slug}".`);
      if (slug) target.slug = slug;
      else delete target.slug;
      touched.add(`${target.id}.slug`);
    }
    if (input.off !== undefined) {
      if (input.off) target.off = true;
      else delete target.off;
      touched.add(`${target.id}.off`);
    }
    return target;
  };
  const addRow = (of, input, after) => {
    room(of.rows.length, MAX.rows, `rows in "${of.name}"`);
    const made = { id: newId('rw'), cells: {} };
    fill(of, made, input);
    remember(input.key, made.id);
    place(of.rows, made, after);
    touched.add(made.id);
    return made;
  };

  // ── Lists ───────────────────────────────────────────────────────────────

  const setList = (target, input) => {
    const of = table(target.table);
    const wants = (name, types) => {
      if (!name) return undefined;
      const found = column(of, name);
      if (!types.includes(found.type))
        throw invalid(
          `"${found.name}" is not ${types.includes('photo') ? 'a photo' : types.includes('photos') ? 'a column of photos' : 'text'}.`,
        );
      return found.id;
    };
    const set = (name, value) => {
      if (value === undefined) delete target[name];
      else target[name] = value;
    };
    if (input.name !== undefined) target.name = oneLine(input.name);
    if (input.where !== undefined)
      set(
        'where',
        input.where.length
          ? input.where.map(({ column: name, is }) => {
              const found = column(of, name);
              if (!['choice', 'switch', 'text'].includes(found.type))
                throw invalid(
                  `A condition can look at text, a choice or a yes or no, and "${found.name}" is none of them.`,
                );
              return {
                column: found.id,
                is: is.map((v) => (found.type === 'switch' ? v === true : (cleanAny(found, v) ?? ''))),
              };
            })
          : undefined,
      );
    if (input.sorts !== undefined)
      set(
        'sorts',
        input.sorts.length
          ? input.sorts.map(({ column: name, direction }) => {
              const found = column(of, name);
              if (isPhotoColumn(found)) throw invalid(`Rows cannot be put in order by "${found.name}".`);
              return { column: found.id, direction };
            })
          : undefined,
      );
    if (input.title !== undefined) set('title', wants(input.title, ['text', 'choice']));
    if (input.summary !== undefined) set('summary', wants(input.summary, ['text', 'long']));
    for (const name of ['cover', 'before', 'after'])
      if (input[name] !== undefined) set(name, wants(input[name], ['photo']));
    if (input.gallery !== undefined) set('gallery', wants(input.gallery, ['photos']));
    if (input.fields !== undefined) {
      const seen = new Set();
      target.fields = input.fields.map((given) => {
        const wish = typeof given === 'string' ? { column: given } : given;
        const found = column(of, wish.column);
        if (isPhotoColumn(found))
          throw invalid(
            `"${found.name}" holds photos. Choose it as cover, before, after or gallery instead.`,
          );
        if (seen.has(found.id)) throw invalid(`"${found.name}" is listed twice.`);
        seen.add(found.id);
        // The same column keeps its field id, so sections and pages that use it go on working.
        const old = target.fields.find((f) => f.column === found.id);
        const field = {
          ...old,
          id: old?.id ?? newId('fd'),
          column: found.id,
          label: wish.label?.trim() || old?.label || found.name,
        };
        if (wish.look !== undefined) field.look = wish.look === 'plain' ? undefined : wish.look;
        if (wish.color !== undefined) field.color = wish.color ?? undefined;
        if (wish.dates !== undefined) {
          if (wish.dates && found.type !== 'date') throw invalid(`"${found.name}" is not a date.`);
          field.dates = wish.dates ?? undefined;
        }
        if (wish.colors !== undefined) {
          const strange = Object.keys(wish.colors).find((name) => !found.options?.includes(name));
          if (strange) throw invalid(`"${found.name}" has no option "${strange}".`);
          field.colors = wish.colors;
        }
        return Object.fromEntries(Object.entries(field).filter(([, v]) => v !== undefined));
      });
      dropFields(target);
    }
    if (input.detail !== undefined) target.detail = input.detail;
    if (input.path !== undefined || (target.detail && !target.path)) {
      const path = address(input.path ?? target.name);
      if (path === '/') throw invalid('Rows need an address of their own, such as /blog.');
      const other = draft.lists.find((l) => l !== target && l.detail && l.path === path);
      if (other && target.detail) throw invalid(`"${other.name}" already uses the address ${path}.`);
      target.path = path;
    }
    if (input.width !== undefined) set('width', input.width ?? undefined);
    if (input.template !== undefined) target.template = blocks(input.template, target);
    else if (target.detail && !target.template.length) target.template = blocks(DEFAULT_TEMPLATE, target);
  };
  const cleanAny = (found, value) =>
    checked(() =>
      cleanCell(found.type === 'choice' && value === '' ? { ...found, type: 'text' } : found, value),
    );
  /** Sections forget fields their list no longer has. */
  const dropFields = (target) => {
    const has = new Set(target.fields.map((f) => f.id));
    for (const { blocks: all, list: of } of holders())
      for (const b of all) {
        if ((b.type === 'list' ? b.props.list : of?.id) !== target.id) continue;
        for (const [name, { rule }] of Object.entries(SITE_BLOCKS[b.type].fields)) {
          if (rule.kind === 'field' && b.props[name] && !has.has(b.props[name])) delete b.props[name];
          if (rule.kind === 'fields' && b.props[name])
            b.props[name] = b.props[name].filter((id) => has.has(id));
        }
      }
  };
  /** Lists forget a column that is gone. */
  const dropColumn = (of, gone) => {
    for (const target of draft.lists.filter((l) => l.table === of.id)) {
      for (const name of ['title', 'summary', 'cover', 'before', 'after', 'gallery'])
        if (target[name] === gone.id) delete target[name];
      // Without its condition a list would suddenly show every row.
      if (target.where?.some((w) => w.column === gone.id))
        throw invalid(`The list "${target.name}" chooses its rows by "${gone.name}". Change the list first.`);
      target.sorts = target.sorts?.filter((s) => s.column !== gone.id);
      if (!target.sorts?.length) delete target.sorts;
      target.fields = target.fields.filter((f) => f.column !== gone.id);
      dropFields(target);
      touched.add(target.id);
    }
  };

  // ── Forms ───────────────────────────────────────────────────────────────

  const setForm = (target, input) => {
    if (input.name !== undefined) target.name = oneLine(input.name);
    if (input.kind !== undefined) target.kind = input.kind;
    if (input.button !== undefined) target.button = oneLine(input.button);
    if (input.done !== undefined) target.done = words(input.done);
    if (input.fields !== undefined) {
      const used = new Set();
      target.fields = input.fields.map((given) => {
        if (given.as) {
          if (used.has(given.as)) throw invalid(`Two questions are the "${ANSWERS[given.as]}".`);
          used.add(given.as);
        }
        const chooses = given.type === 'choice' || given.type === 'choices';
        const all = chooses ? options(given.options ?? []) : [];
        if (chooses && !all.length) throw invalid(`"${given.label}" needs options to choose from.`);
        const id = given.id ?? target.fields.find((f) => f.as && f.as === given.as)?.id;
        return {
          id: id && target.fields.some((f) => f.id === id) ? id : newId('qf'),
          label: oneLine(given.label),
          type: given.type,
          required: given.required ?? false,
          ...filled({
            as: given.as,
            help: given.help && words(given.help),
            example: given.example && oneLine(given.example),
            menu: given.menu,
            lines: given.type === 'long' ? given.lines : undefined,
            options: all,
          }),
        };
      });
    }
    for (const name of NEEDED_ANSWERS[target.kind]) {
      const field = target.fields.find((f) => f.as === name);
      if (!field?.required)
        throw invalid(
          `"${target.name}" has to ask for the ${ANSWERS[name].toLowerCase()} and require it (as: "${name}").`,
        );
    }
    const mail = target.fields.find((f) => f.as === 'email');
    if (mail.type !== 'email') throw invalid(`"${mail.label}" has to be of the type email.`);
  };

  // ── One change after another ────────────────────────────────────────────

  const change = {
    'site.update'({ op: _, theme: design, announcement, organization, ...rest }) {
      for (const [name, value] of Object.entries(rest)) {
        if (value === undefined) continue;
        draft[name] = typeof value === 'string' ? words(value) : value;
        touched.add(`site.${name}`);
      }
      const { colors, ...theme } = design ?? {};
      for (const [name, value] of Object.entries(theme)) {
        draft.theme[name] = value;
        touched.add(`theme.${name}`);
      }
      if (colors) {
        draft.theme.colors = filled({ ...draft.theme.colors, ...colors });
        for (const name of Object.keys(colors)) touched.add(`theme.colors.${name}`);
      }
      if (announcement !== undefined) {
        draft.announcement = announcement?.title.trim()
          ? {
              title: oneLine(announcement.title),
              text: linked(announcement.text),
              button: oneLine(announcement.button),
              ...(announcement.until ? { until: announcement.until } : {}),
              on: announcement.on,
            }
          : null;
        touched.add('site.announcement');
      }
      if (organization !== undefined) {
        draft.organization = organization && filled(organization);
        touched.add('site.organization');
      }
      return design
        ? 'Changed the design'
        : announcement !== undefined
          ? 'Changed the popup'
          : 'Changed website settings';
    },
    'menu.set'({ items }) {
      draft.menu = menu(items);
      touched.add('menu');
      return 'Changed the menu';
    },
    'footer.set'({ text, links }) {
      if (text !== undefined) draft.footer.text = linked(text);
      if (links) draft.footer.links = menu(links);
      touched.add('footer');
      return 'Changed the footer';
    },

    'page.add'(input) {
      room(draft.pages.length, MAX.pages, 'pages');
      const made = {
        id: newId('pg'),
        path: freePath(input.path),
        title: oneLine(input.title),
        seo: filled(input.seo ?? {}),
        blocks: [],
      };
      remember(input.key, made.id);
      place(draft.pages, made, input.after);
      made.blocks = blocks(input.blocks ?? []);
      looks(made, input);
      if (input.menu) {
        draft.menu.push({ id: newId('mi'), label: made.title, link: pageLink(made.id) });
        touched.add('menu');
      }
      touched.add(made.id);
      return `Added the page “${made.title}”`;
    },
    'page.update'(input) {
      const target = page(input.pageId);
      if (input.path !== undefined) {
        const next = freePath(input.path, target.id);
        if (target.path === '/' && next !== '/') throw invalid('The home page stays at /.');
        target.path = next;
        touched.add(`${target.id}.path`);
      }
      if (input.title !== undefined) {
        target.title = oneLine(input.title);
        touched.add(`${target.id}.title`);
      }
      if (input.seo) {
        target.seo = filled({ ...target.seo, ...input.seo });
        for (const name of Object.keys(input.seo)) touched.add(`${target.id}.seo.${name}`);
      }
      if (input.hidden !== undefined) {
        if (input.hidden && target.path === '/') throw invalid('The home page cannot be left out.');
        if (input.hidden) target.hidden = true;
        else delete target.hidden;
        touched.add(`${target.id}.hidden`);
      }
      looks(target, input);
      return `Changed the page “${target.title}”`;
    },
    'page.remove'({ pageId }) {
      const target = page(pageId);
      if (target.path === '/') throw invalid('The website needs its home page.');
      draft.pages = draft.pages.filter((p) => p !== target);
      const leads = (m) => linkedPage(m.link) === target.id;
      const rest = draft.menu.flatMap(({ items: all, ...own }) => {
        const items = all?.filter((i) => !leads(i));
        // A heading whose own page is gone stays while something still opens below it, and one that
        // only opened entries goes with the last of them.
        if (leads(own)) return items?.length ? [{ ...own, link: '', items }] : [];
        if (all && !items.length) return own.link ? [own] : [];
        return [{ ...own, ...(items ? { items } : {}) }];
      });
      if (JSON.stringify(rest) !== JSON.stringify(draft.menu)) {
        draft.menu = rest;
        touched.add('menu');
      }
      if (draft.footer.links.some(leads)) {
        draft.footer.links = draft.footer.links.filter((m) => !leads(m));
        touched.add('footer');
      }
      // The other languages of a page that is gone belong to the first of them.
      const [heir, ...others] = draft.pages.filter((p) => p.versionOf === target.id);
      if (heir) delete heir.versionOf;
      for (const p of others) p.versionOf = heir.id;
      for (const id of [target.id, ...target.blocks.map((b) => b.id)]) touched.add(id);
      return `Removed the page “${target.title}”`;
    },
    'page.move'({ pageId, after }) {
      move(draft.pages, page(pageId), after);
      touched.add('pages.order');
      return 'Reordered pages';
    },

    'block.add'(input) {
      const owner = holder(input.in);
      if (owner.blocks.length >= MAX.blocks) throw limit(`A page can hold at most ${MAX.blocks} sections.`);
      const made = block(input.block, owner.list);
      remember(input.key, made.id);
      place(owner.blocks, made, input.after);
      touched.add(made.id);
      return `Added a section: ${SITE_BLOCKS[made.type].label}`;
    },
    'block.update'({ blockId, props }) {
      const at = blockAt(blockId);
      at.blocks[at.index] = block({ type: at.block.type, props }, at.list, at.block);
      touched.add(at.block.id);
      return `Changed a section: ${SITE_BLOCKS[at.block.type].label}`;
    },
    'block.remove'({ blockId }) {
      const at = blockAt(blockId);
      at.blocks.splice(at.index, 1);
      touched.add(at.block.id);
      return `Removed a section: ${SITE_BLOCKS[at.block.type].label}`;
    },
    'block.move'({ blockId, after }) {
      const at = blockAt(blockId);
      move(at.blocks, at.block, after);
      touched.add(`${at.id}.order`);
      return 'Moved a section';
    },

    'table.add'(input) {
      room(draft.tables.length, MAX.tables, 'tables');
      const made = {
        id: newId('tb'),
        name: oneLine(input.name),
        about: words(input.about ?? ''),
        columns: [],
        rows: [],
      };
      if (draft.tables.some((t) => t.name === made.name))
        throw invalid(`There is a table "${made.name}" already.`);
      remember(input.key, made.id);
      for (const each of input.columns) made.columns.push(newColumn(made, each));
      for (const each of input.rows ?? []) addRow(made, each);
      draft.tables.push(made);
      touched.add(made.id);
      return `Added the table “${made.name}”`;
    },
    'table.update'({ tableId, name, about }) {
      const target = table(tableId);
      if (name !== undefined) target.name = oneLine(name);
      if (about !== undefined) target.about = words(about);
      touched.add(`${target.id}.name`);
      return `Changed the table “${target.name}”`;
    },
    'table.remove'({ tableId }) {
      const target = table(tableId);
      const used = draft.lists.filter((l) => l.table === target.id);
      if (used.length)
        throw invalid(
          `"${target.name}" is shown by ${used.map((l) => `"${l.name}"`).join(', ')}. Remove those lists first.`,
        );
      draft.tables = draft.tables.filter((t) => t !== target);
      touched.add(target.id);
      return `Removed the table “${target.name}”`;
    },
    'column.add'({ tableId, column: input, after }) {
      const of = table(tableId);
      if (after === null) throw invalid('The first column stays first. It is the title of the rows.');
      const made = newColumn(of, input);
      place(of.columns, made, after);
      touched.add(made.id);
      return `Added the column “${made.name}” to ${of.name}`;
    },
    'column.update'({ tableId, column: name, ...input }) {
      const of = table(tableId);
      const target = column(of, name);
      if (input.name !== undefined) {
        const next = oneLine(input.name);
        if (of.columns.some((c) => c !== target && c.name === next))
          throw invalid(`"${of.name}" already has a column "${next}".`);
        target.name = next;
      }
      if (input.help !== undefined) {
        if (input.help.trim()) target.help = words(input.help);
        else delete target.help;
      }
      if (input.options) {
        if (target.type !== 'choice') throw invalid(`"${target.name}" is not a choice.`);
        const next = options(input.options);
        const gone = target.options.filter((o) => !next.includes(o));
        const used = gone.find((o) => of.rows.some((r) => r.cells[target.id] === o));
        if (used)
          throw invalid(
            `Some rows still say "${used}". Change them, or rename the option with option.rename.`,
          );
        target.options = next;
        for (const l of draft.lists)
          for (const f of l.fields)
            if (f.column === target.id && f.colors)
              f.colors = Object.fromEntries(Object.entries(f.colors).filter(([o]) => next.includes(o)));
      }
      touched.add(target.id);
      return `Changed the column “${target.name}” of ${of.name}`;
    },
    'column.remove'({ tableId, column: name }) {
      const of = table(tableId);
      const target = column(of, name);
      if (target === titleColumn(of))
        throw invalid('The first column is the title of the rows, so it stays.');
      dropColumn(of, target);
      of.columns = of.columns.filter((c) => c !== target);
      for (const r of of.rows) delete r.cells[target.id];
      touched.add(target.id);
      return `Removed the column “${target.name}” from ${of.name}`;
    },
    'option.rename'({ tableId, column: name, from, to }) {
      const of = table(tableId);
      const target = column(of, name);
      const next = oneLine(to);
      if (!target.options?.includes(from)) throw invalid(`"${target.name}" has no option "${from}".`);
      if (next !== from && target.options.includes(next))
        throw invalid(`"${target.name}" already has the option "${next}".`);
      const swap = (o) => (o === from ? next : o);
      target.options = target.options.map(swap);
      for (const r of of.rows) if (r.cells[target.id] === from) r.cells[target.id] = next;
      for (const l of draft.lists.filter((each) => each.table === of.id)) {
        for (const w of l.where ?? []) if (w.column === target.id) w.is = w.is.map(swap);
        for (const f of l.fields)
          if (f.column === target.id && f.colors)
            f.colors = Object.fromEntries(Object.entries(f.colors).map(([o, c]) => [swap(o), c]));
      }
      touched.add(target.id);
      return `Renamed an option of “${target.name}”`;
    },
    'row.add'({ tableId, after, ...input }) {
      const of = table(tableId);
      return `Added “${rowTitle(of, addRow(of, input, after))}” to ${of.name}`;
    },
    'row.update'({ tableId, rowId, ...input }) {
      const of = table(tableId);
      return `Changed “${rowTitle(of, fill(of, row(of, rowId), input))}” in ${of.name}`;
    },
    'row.remove'({ tableId, rowId }) {
      const of = table(tableId);
      const target = row(of, rowId);
      of.rows = of.rows.filter((r) => r !== target);
      touched.add(target.id);
      return `Removed “${rowTitle(of, target)}” from ${of.name}`;
    },
    'row.move'({ tableId, rowId, after }) {
      const of = table(tableId);
      move(of.rows, row(of, rowId), after);
      touched.add(`${of.id}.order`);
      return `Reordered ${of.name}`;
    },

    'list.add'({ key, table: of, ...input }) {
      room(draft.lists.length, MAX.lists, 'lists');
      const made = {
        id: newId('ls'),
        name: oneLine(input.name),
        table: table(of).id,
        fields: [],
        detail: false,
        path: '',
        template: [],
      };
      remember(key, made.id);
      draft.lists.push(made);
      setList(made, input);
      touched.add(made.id);
      return `Added the list “${made.name}”`;
    },
    'list.update'({ op: _, listId, ...input }) {
      const target = list(listId);
      setList(target, input);
      for (const name of Object.keys(input)) touched.add(`${target.id}.${name}`);
      return `Changed the list “${target.name}”`;
    },
    'list.remove'({ listId }) {
      const target = list(listId);
      for (const { blocks: all } of holders())
        for (const b of all)
          if (b.props.list === target.id)
            for (const name of ['list', 'fields', 'filters', 'group', 'colors', 'days']) delete b.props[name];
      draft.lists = draft.lists.filter((l) => l !== target);
      touched.add(target.id);
      return `Removed the list “${target.name}”`;
    },

    'form.add'({ key, ...input }) {
      room(draft.forms.length, MAX.forms, 'forms');
      const made = {
        id: newId('fm'),
        name: '',
        kind: 'message',
        fields: [],
        button: 'Send',
        done: 'Thank you! We will be in touch soon.',
      };
      setForm(made, input);
      remember(key, made.id);
      draft.forms.push(made);
      touched.add(made.id);
      return `Added the form “${made.name}”`;
    },
    'form.update'({ formId, ...input }) {
      const target = form(formId);
      setForm(target, input);
      touched.add(target.id);
      return `Changed the form “${target.name}”`;
    },
    'form.remove'({ formId }) {
      const target = form(formId);
      draft.forms = draft.forms.filter((f) => f !== target);
      for (const { blocks: all } of holders())
        for (const b of all) if (b.props.form === target.id) delete b.props.form;
      touched.add(target.id);
      return `Removed the form “${target.name}”`;
    },

    'alt.set'({ fileId, text }) {
      const said = oneLine(text);
      if (said) draft.alts[fileId] = said;
      else delete draft.alts[fileId];
      touched.add(`alt.${fileId}`);
      return 'Described a photo or document';
    },
    'redirect.set'({ from: old, to }) {
      const from = address(old);
      if (to !== null && draft.pages.some((p) => p.path === from))
        throw invalid(`There is a page at ${from}. Move it before sending visitors elsewhere.`);
      draft.redirects = draft.redirects.filter((r) => r.from !== from);
      if (to) draft.redirects.push({ from, to: linkedPage(to) ? link(to) : address(to) });
      touched.add(`redirect.${from}`);
      return 'Changed a redirect';
    },
  };
  for (const operation of operations) notes.push(change[operation.op](operation));

  const said = [...new Set(notes)];
  return {
    draft,
    touched: [...touched],
    ids,
    files: [...filesOf(draft)].filter((id) => !known.has(id)),
    summary:
      said.length > 3
        ? `${said.slice(0, 2).join('. ')}, and ${said.length - 2} more changes`
        : said.join('. '),
  };
}

/** Every photo and document a draft refers to. */
export function filesOf(draft) {
  const out = new Set(documentsOf(draft));
  const add = (id) => id && !isEntryPhoto(id) && out.add(id);
  add(draft.logo);
  add(draft.icon);
  for (const page of draft.pages) {
    add(page.seo.image);
    for (const block of page.blocks) photosIn(block).forEach(add);
  }
  for (const list of draft.lists) for (const block of list.template) photosIn(block).forEach(add);
  for (const table of draft.tables)
    for (const column of table.columns.filter(isPhotoColumn))
      for (const row of table.rows) [row.cells[column.id]].flat().forEach(add);
  return out;
}
