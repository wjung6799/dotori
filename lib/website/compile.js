// Turns a draft into what visitors get. Everything public is put in here by name; whatever is not
// mentioned (hidden pages, rows kept off the website, columns no list shows, notes for the office)
// stays in the draft. Nothing is read or saved here: `files` holds the photos and documents the draft
// refers to, by id, as ./server/files.js gives them.
import { canonicalJson } from '../workspace/canonical.js';
import { documentsOf, ENTRY_GALLERY, isEmptySection, isEntryPhoto, SITE_BLOCKS, TOKEN } from './blocks.js';
import { encodePath, entryPath, linkedFile, linkedPage, slugify } from './model.js';
import { stringsFor } from './strings.js';
import { cellText, columnOf, rowsOf, rowTitle } from './tables.js';
import { mapLinks, plainText } from './text.js';

const KIND = { choice: 'choice', number: 'number', link: 'link' };

/** A short mark that changes with the words, so whoever closed the last popup still sees the next. */
function markOf(text) {
  let a = 0x811c9dc5;
  for (const letter of text) a = Math.imul(a ^ letter.codePointAt(0), 0x01000193);
  return (a >>> 0).toString(36);
}

/**
 * Returns { content, problems }. `live` is what visitors have now: rows keep the address they had
 * there, and old addresses lead to new ones. A problem is { level, message, where }; "stop" keeps the
 * website from being published, "check" is something a person should look at.
 */
export function compileSite(draft, { files = new Map(), live = null } = {}) {
  const problems = [];
  const report = (level) => (message, where) => {
    if (!problems.some((p) => p.message === message && p.where === where))
      problems.push({ level, message, where });
  };
  const stop = report('stop');
  const check = report('check');
  const pages = draft.pages.filter((p) => !p.hidden);
  const pathOf = new Map(pages.map((p) => [p.id, p.path]));

  // 1. Photos and documents.
  const images = {};
  const undescribed = new Set();
  /** The id of a photo, or null when there is none to show. */
  const image = (id) => {
    const file = id ? files.get(id) : undefined;
    if (!file || !file.sizes?.length) {
      if (id) check('A photo is gone, so visitors will not see it.', 'photos');
      return null;
    }
    if (!images[id]) {
      const alt = draft.alts[id]?.trim() ?? '';
      if (!alt) undescribed.add(id);
      images[id] = { width: file.width, height: file.height, sizes: file.sizes, alt };
    }
    return id;
  };
  const documents = {};
  const document = (id, where) => {
    const file = files.get(id);
    if (!file || file.mime !== 'application/pdf') {
      check('A link opens a document that is gone, so it was left out.', where);
      return null;
    }
    documents[id] = { name: draft.alts[id] || file.name, url: file.url };
    return file.url;
  };

  // 2. Words and links.
  const link = (target, where) => {
    const file = linkedFile(target);
    if (file) return document(file, where);
    const page = linkedPage(target);
    if (page) {
      const path = pathOf.get(page);
      if (!path) check('A link points to a page that is not on the website, so it was left out.', where);
      return path ? encodePath(path) : null;
    }
    return target || null;
  };
  const button = (value, where) => {
    const { label, link: target } = value ?? {};
    if (!label) return undefined;
    const href = link(target ?? '', where);
    if (!href) check(`The button "${label}" does not lead anywhere yet, so visitors will not see it.`, where);
    return href ? { label, href } : undefined;
  };
  const long = (value, where) => mapLinks(value, (target) => link(target, where));
  const menu = (entries, where) =>
    entries.flatMap((entry) => {
      const items = entry.items ? menu(entry.items, where) : [];
      // A heading whose own page is hidden stays while something still opens below it.
      const own =
        (entry.link || !items.length ? button(entry, where) : undefined) ??
        (items.length ? { label: entry.label, href: '' } : undefined);
      return own
        ? [{ ...own, ...(entry.strong ? { strong: true } : {}), ...(items.length ? { items } : {}) }]
        : [];
    });

  // 3. Sections.
  const compileBlock = (block, of) => {
    const spec = SITE_BLOCKS[block.type];
    if (!spec || (spec.entryOnly && !of)) return null;
    const within = block.type === 'list' ? draft.lists.find((l) => l.id === block.props.list) : of;
    const known = new Set((within?.fields ?? []).map((f) => f.id));
    const props = {};
    const photo = (id) => (isEntryPhoto(id) ? (of ? id : null) : image(id));
    for (const [name, { rule }] of Object.entries(spec.fields)) {
      const value = block.props[name];
      if (value === undefined) continue;
      let clean = value;
      if (rule.kind === 'photo') clean = photo(value);
      else if (rule.kind === 'photos') clean = value.map(photo).filter(Boolean);
      else if (rule.kind === 'button') clean = button(value, block.id);
      else if (rule.kind === 'long') clean = long(value, block.id);
      else if (rule.kind === 'field') clean = known.has(value) ? value : null;
      else if (rule.kind === 'fields') clean = value.filter((id) => known.has(id));
      else if (rule.kind === 'items')
        clean = value.map((item) =>
          Object.fromEntries(
            Object.entries(rule.item).flatMap(([key, { kind }]) => {
              const v = item[key];
              if (!v) return [];
              const made =
                kind === 'photo'
                  ? image(v)
                  : kind === 'long'
                    ? long(v, block.id)
                    : kind === 'button'
                      ? button(v, block.id)
                      : v;
              return made ? [[key, made]] : [];
            }),
          ),
        );
      if (clean !== null && clean !== undefined && !(rule.kind === 'photos' && !clean.length))
        props[name] = clean;
    }
    if (block.type === 'form' && !draft.forms.some((f) => f.id === props.form)) {
      check('A form section has no form chosen, so visitors will not see it.', block.id);
      return null;
    }
    if (block.type === 'booking' && !draft.forms.some((f) => f.id === props.form))
      check('While no time is open, visitors see no form. Choose one in this section.', block.id);
    if (block.type === 'list' && !draft.lists.some((l) => l.id === props.list)) {
      check('A list section has no list chosen, so visitors will not see it.', block.id);
      return null;
    }
    return isEmptySection(block.type, props) ? null : { id: block.id, type: block.type, props };
  };

  // 4. Lists. The Korean pages write dates and yes or no in Korean, so a list speaks the language of
  // the first page that shows it.
  const speaks = new Map();
  const daysOf = new Map();
  for (const page of pages)
    for (const { type, props } of page.blocks) {
      for (const id of [props.list])
        if (id && !speaks.has(id)) speaks.set(id, page.language ?? draft.language);
      // Calendars put rows on days, so they alone get dates a program can read.
      if (type === 'list' && props.layout === 'calendar') daysOf.set(props.list, props.days ?? '');
    }
  const lists = draft.lists.flatMap((list) => {
    const table = draft.tables.find((t) => t.id === list.table);
    if (!table) return [];
    const words = stringsFor(speaks.get(list.id) ?? draft.language);
    const fields = list.fields.flatMap((field) => {
      const column = columnOf(table, field.column);
      return column ? [{ field, column }] : [];
    });
    const liveSlugs = new Map(
      (live?.lists.find((l) => l.id === list.id)?.entries ?? []).map((e) => [e.key, e.slug]),
    );
    const slugs = new Set();
    const entries = rowsOf(list, table).map((row) => {
      const title = list.title ? String(row.cells[list.title] ?? '') : rowTitle(table, row);
      if (!title) check(`A row of "${table.name}" has no title in "${list.name}".`, table.id);
      const wish = row.slug || liveSlugs.get(row.id) || slugify(title, 'item');
      let slug = wish;
      for (let n = 2; slugs.has(slug); n++) slug = `${wish}-${n}`;
      slugs.add(slug);
      const [values, choices, days] = [{}, {}, {}];
      for (const { field, column } of fields) {
        const value = row.cells[column.id];
        const text = cellText(column, value, { field, words });
        const shown =
          column.type === 'text' || column.type === 'long'
            ? long(text, table.id)
            : column.type === 'link'
              ? link(text, table.id)
              : text;
        if (shown) values[field.id] = shown;
        if (column.type === 'choice') choices[field.id] = value ? [value] : [];
        if (
          column.type === 'date' &&
          value &&
          daysOf.has(list.id) &&
          [field.id, ''].includes(daysOf.get(list.id))
        )
          days[field.id] = [value.start, value.end ?? value.start];
      }
      const photo = (name) => (list[name] && row.cells[list[name]] ? image(row.cells[list[name]]) : null);
      const [before, after] = [photo('before'), photo('after')];
      const gallery = (list.gallery ? (row.cells[list.gallery] ?? []) : []).map(image).filter(Boolean);
      return {
        key: row.id,
        slug,
        title,
        summary: list.summary ? long(String(row.cells[list.summary] ?? ''), table.id) : '',
        values,
        choices,
        ...(Object.keys(days).length ? { days } : {}),
        cover: photo('cover') ?? after ?? gallery[0] ?? null,
        before,
        after,
        gallery,
      };
    });
    return [
      {
        id: list.id,
        name: list.name,
        path: list.path,
        detail: list.detail,
        fields: fields.map(({ field, column }) => {
          // Only options a visitor meets on some row.
          const used = new Set(entries.flatMap((e) => e.choices[field.id] ?? []));
          const colors = Object.fromEntries(
            Object.entries(field.colors ?? {}).filter(([name]) => used.has(name)),
          );
          return {
            id: field.id,
            label: field.label,
            kind: KIND[column.type] ?? 'text',
            ...(column.type === 'choice' ? { options: column.options.filter((o) => used.has(o)) } : {}),
            ...(field.look ? { look: field.look } : {}),
            ...(field.color ? { color: field.color } : {}),
            ...(Object.keys(colors).length ? { colors } : {}),
          };
        }),
        template: list.detail ? list.template.map((b) => compileBlock(b, list)).filter(Boolean) : [],
        ...(list.width ? { width: list.width } : {}),
        entries,
      },
    ];
  });

  // 5. Pages.
  if (!pages.some((p) => p.path === '/')) stop('The website needs a home page at /.');
  const taken = new Map();
  for (const [path, title] of [
    ...pages.map((p) => [p.path, p.title]),
    ...lists.filter((l) => l.detail).flatMap((l) => l.entries.map((e) => [entryPath(l, e.slug), e.title])),
  ]) {
    if (taken.has(path)) stop(`"${taken.get(path)}" and "${title}" have the same address ${path}.`);
    taken.set(path, title);
  }
  /** Every language a page can be read in, the first of them first. */
  const versions = (page) => {
    const first = page.versionOf ?? page.id;
    const all = pages
      .filter((p) => p.id === first || p.versionOf === first)
      .sort((a, b) => Number(!!a.versionOf) - Number(!!b.versionOf));
    return all.length > 1
      ? { versions: all.map((p) => ({ language: p.language ?? draft.language, href: encodePath(p.path) })) }
      : {};
  };
  const made = pages.map((page) => {
    const blocks = page.blocks.map((b) => compileBlock(b)).filter(Boolean);
    const first = blocks
      .map((b) => b.props.text || b.props.body || '')
      .find((t) => typeof t === 'string' && t);
    return {
      id: page.id,
      path: page.path,
      title: page.title,
      seo: {
        title: page.seo.title || (page.path === '/' ? draft.name : page.title),
        description:
          page.seo.description ||
          (page.path === '/' ? draft.description : '') ||
          plainText(first ?? '') ||
          draft.description,
        image:
          (page.seo.image && image(page.seo.image)) ??
          blocks.find((b) => b.type === 'hero')?.props.photo ??
          null,
        noindex: page.seo.noindex ?? false,
      },
      blocks,
      ...(page.language ? { language: page.language } : {}),
      ...(page.width ? { width: page.width } : {}),
      ...versions(page),
    };
  });

  const { announcement } = draft;
  const content = {
    name: draft.name,
    language: draft.language,
    description: draft.description,
    theme: draft.theme,
    logo: draft.logo && image(draft.logo),
    icon: draft.icon && image(draft.icon),
    menu: menu(draft.menu, 'menu'),
    footer: { text: long(draft.footer.text, 'footer'), links: menu(draft.footer.links, 'footer') },
    pages: made,
    lists,
    forms: draft.forms.map(publicForm),
    redirects: {},
    images,
    ...(Object.keys(documents).length ? { files: documents } : {}),
    ...(announcement
      ? {
          announcement: {
            ...announcement,
            text: long(announcement.text, 'announcement'),
            key: markOf(`${announcement.title}\n${announcement.text}`),
          },
        }
      : {}),
    ...(draft.organization ? { organization: draft.organization } : {}),
  };

  // 6. What a person should look at.
  for (const id of documentsOf({ ...draft, pages, tables: [] }))
    if (documents[id] && !draft.alts[id]) check('A document has no name for visitors yet.', 'photos');
  if (undescribed.size)
    check(
      `${undescribed.size} ${undescribed.size === 1 ? 'photo has' : 'photos have'} no description for people who cannot see it.`,
      'photos',
    );
  for (const list of lists) {
    const has = new Set([...list.fields.map((f) => f.id), 'title', 'summary']);
    for (const block of list.template)
      for (const [, name] of canonicalJson(block.props).matchAll(TOKEN))
        if (!has.has(name))
          check(`The page of "${list.name}" uses {{${name}}}, which is not one of its fields.`, block.id);
  }
  content.redirects = redirects(draft, content, live, pathOf, taken);
  return { content, problems };
}

/** A form as visitors see it. Which answer is which stays on the server. */
const publicForm = ({ kind: _, fields, ...form }) => ({
  ...form,
  fields: fields.map(({ as: __, options, ...field }) => ({
    ...field,
    help: field.help ?? '',
    options: (options ?? []).map((label) => ({ id: label, label })),
  })),
});

/** Addresses visitors have now that are somewhere else next time, with the redirects there already were. */
function movedAddresses(live, next) {
  const moved = new Map();
  for (const page of live.pages) {
    const now = next.pages.find((p) => p.id === page.id);
    if (now && now.path !== page.path) moved.set(page.path, now.path);
  }
  const now = new Map(
    next.lists
      .filter((l) => l.detail)
      .flatMap((l) => l.entries.map((e) => [`${l.id}:${e.key}`, entryPath(l, e.slug)])),
  );
  for (const l of live.lists.filter((each) => each.detail))
    for (const e of l.entries) {
      const to = now.get(`${l.id}:${e.key}`);
      if (to && to !== entryPath(l, e.slug)) moved.set(entryPath(l, e.slug), to);
    }
  return {
    ...Object.fromEntries(Object.entries(live.redirects).map(([from, to]) => [from, moved.get(to) ?? to])),
    ...Object.fromEntries(moved),
  };
}

/** Old addresses lead to where the page is now: those of earlier versions, and those written by hand. */
function redirects(draft, next, live, pathOf, taken) {
  const out = live ? movedAddresses(live, next) : {};
  for (const { from, to } of draft.redirects) {
    const page = linkedPage(to);
    const target = page ? pathOf.get(page) : to;
    if (target) out[from] = target;
  }
  return Object.fromEntries(
    Object.entries(out)
      .filter(([from, to]) => !taken.has(from) && taken.has(to))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

// ── One page, ready to show ─────────────────────────────────────────────────

/** Fills the page of one row. Pictures and fields that are empty take their section with them. */
function entryView(site, list, entry) {
  const text = (value) =>
    value.replace(TOKEN, (_, name) =>
      name === 'title' ? entry.title : name === 'summary' ? entry.summary : (entry.values[name] ?? ''),
    );
  const photo = (value) => (value?.startsWith('entry:') ? entry[value.slice(6)] : value);
  const blocks = list.template.flatMap((block) => {
    const spec = SITE_BLOCKS[block.type];
    const props = {};
    for (const [name, value] of Object.entries(block.props)) {
      const { rule } = spec.fields[name];
      if (rule.kind === 'text' || rule.kind === 'long') props[name] = text(value);
      else if (rule.kind === 'photo') {
        if (photo(value)) props[name] = photo(value);
      } else if (rule.kind === 'photos')
        props[name] = value
          .flatMap((id) => (id === ENTRY_GALLERY ? entry.gallery : [photo(id)]))
          .filter(Boolean);
      else if (rule.kind === 'items')
        props[name] = value.map((item) =>
          Object.fromEntries(
            Object.entries(item).map(([k, v]) => [
              k,
              ['text', 'long'].includes(rule.item[k]?.kind) ? text(v) : v,
            ]),
          ),
        );
      else props[name] = value;
    }
    if (isEmptySection(block.type, props) || (block.type === 'text' && !props.body)) return [];
    if (block.type === 'facts') {
      const wanted = props.fields?.length ? props.fields : list.fields.map((f) => f.id);
      props.values = wanted.flatMap((id) => {
        const field = list.fields.find((f) => f.id === id);
        return entry.values[id] ? [{ label: field.label, value: entry.values[id], kind: field.kind }] : [];
      });
    }
    return [{ ...block, props }];
  });
  return {
    path: entryPath(list, entry.slug),
    title: entry.title,
    seo: {
      title: entry.title,
      description: plainText(entry.summary) || site.description,
      image: entry.cover,
      noindex: false,
    },
    blocks,
    entry,
    list: list.id,
    language: site.language,
    width: list.width,
  };
}

/** The page at an address, or null. */
export function findView(site, path) {
  const page = site.pages.find((p) => p.path === path);
  if (page) return { ...page, entry: null, list: null, language: page.language ?? site.language };
  for (const list of site.lists.filter((l) => l.detail)) {
    const entry = list.entries.find((e) => entryPath(list, e.slug) === path);
    if (entry) return entryView(site, list, entry);
  }
  return null;
}

/** Every address the website answers to. */
export const addresses = (site) => [
  ...site.pages.map((p) => ({ path: p.path, title: p.title, noindex: p.seo.noindex })),
  ...site.lists
    .filter((l) => l.detail)
    .flatMap((l) => l.entries.map((e) => ({ path: entryPath(l, e.slug), title: e.title, noindex: false }))),
];
