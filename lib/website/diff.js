// What would change for visitors if a draft went online, address by address. Read by a person before
// they publish, so it is written in words and leaves nothing out.
import { canonicalJson } from '../workspace/canonical.js';
import { SITE_BLOCKS } from './blocks.js';
import { entryPath, EXTRA_COLORS, FIELD_LOOKS, isFileId } from './model.js';

const same = (a, b) => canonicalJson(a ?? null) === canonicalJson(b ?? null);
const isPhoto = (value) => isFileId(value) || (typeof value === 'string' && value.startsWith('entry:'));
const shown = (value) => (isPhoto(value) ? 'photo' : brief(value));
const brief = (value) => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value.length > 240 ? `${value.slice(0, 239)}…` : value;
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (Array.isArray(value))
    return value.length && isPhoto(value[0])
      ? `${value.length} photos`
      : value.map(shown).filter(Boolean).join(' / ').slice(0, 240);
  if (typeof value === 'object')
    return 'label' in value
      ? String(value.label)
      : Object.values(value).map(shown).filter(Boolean).join(': ').slice(0, 240);
  return String(value);
};
/** An address as people read it: /견적, not /%EA%B2%AC%EC%A0%81. */
const readable = (href) => {
  try {
    return decodeURI(href);
  } catch {
    return href;
  }
};
/** Addresses or photos anywhere inside a value: a button, a gallery, the entries of a list of points. */
const inside = (value, what) => {
  if (typeof value === 'string') return what === 'photo' && isPhoto(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((v) => inside(v, what));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([name, v]) =>
    what === 'href' && name === 'href' && typeof v === 'string' ? [v] : inside(v, what),
  );
};
const places = (hrefs) => hrefs.map(readable).join(' / ') || 'nowhere';
function pair(label, before, after) {
  if (same(before, after)) return [];
  const [was, now] = [shown(before), shown(after)];
  if (was !== now) return [{ label, before: was, after: now }];
  // The same words can lead somewhere else, such as a document under a new name, or stand beside another photo.
  const [from, to] = [inside(before, 'href'), inside(after, 'href')];
  if (!same(from, to)) return [{ label: `${label} leads to`, before: places(from), after: places(to) }];
  const photos = Math.max(inside(before, 'photo').length, inside(after, 'photo').length);
  return [{ label, before: was, after: photos > 1 ? 'other photos' : photos ? 'another photo' : now }];
}

/** A menu in words: Home / Programs › Summer, Fall / Enroll (button). */
const menuWords = (links) =>
  links
    .map(
      (l) =>
        `${l.label}${l.strong ? ' (button)' : ''}${l.items?.length ? ` › ${l.items.map((i) => i.label).join(', ')}` : ''}`,
    )
    .join(' / ');
const targets = (links, under = '') =>
  links.flatMap((l) => [[under + l.label, l.href], ...targets(l.items ?? [], `${under}${l.label} › `)]);
/** Entries that came, went, moved or became a button, and then every entry that leads somewhere else than before. */
function linkDetails(label, before, after) {
  if (same(before, after)) return [];
  const out = [...pair(label, menuWords(before), menuWords(after))];
  const old = new Map(targets(before));
  for (const [name, href] of targets(after))
    if (old.has(name) && old.get(name) !== href)
      out.push({
        label: `${name} leads to`,
        before: places([old.get(name)].filter(Boolean)),
        after: places([href].filter(Boolean)),
      });
  return out.length ? out : [{ label, before: '', after: 'changed' }];
}

function themeDetails(before, after) {
  const { colors: was = {}, ...old } = before;
  const { colors: now = {}, ...next } = after;
  // Choices a design may leave out count too, also when one is taken away again.
  const names = [...new Set([...Object.keys(old), ...Object.keys(next)])];
  return [
    ...names.flatMap((k) => pair(`Design: ${k}`, old[k], next[k])),
    ...Object.keys(EXTRA_COLORS).flatMap((k) => pair(`Color: ${EXTRA_COLORS[k]}`, was[k], now[k])),
  ];
}

const ORGANIZATION = {
  kind: 'kind',
  email: 'email',
  phone: 'phone',
  street: 'street',
  city: 'city',
  region: 'region',
  postcode: 'postal code',
  country: 'country',
};
const versionWords = (page) => (page.versions ?? []).map((v) => `${v.language} ${v.href}`).join(' / ');

/** Where each field stands, its color and the colors of its options. Options that only came into use or went out of it are not a change of look. */
function fieldDetails(before, after) {
  return after.fields.flatMap((field) => {
    const was = before.fields.find((f) => f.id === field.id);
    if (!was) return [];
    const names = (f) => f.options ?? Object.keys(f.colors ?? {});
    const colors = (f) =>
      names(f)
        .filter((name) => names(was).includes(name) && names(field).includes(name) && f.colors?.[name])
        .map((name) => `${name} ${f.colors[name]}`)
        .join(', ');
    return [
      ...pair(`${field.label}: stands`, FIELD_LOOKS[was.look ?? 'plain'], FIELD_LOOKS[field.look ?? 'plain']),
      ...pair(`${field.label}: color`, was.color, field.color),
      ...pair(`${field.label}: colors of options`, colors(was), colors(field)),
    ];
  });
}

/** Sections name lists, fields and forms by id. People read their names. */
function naming(...sites) {
  const names = new Map();
  for (const site of sites)
    for (const each of [...(site?.lists ?? []), ...(site?.forms ?? [])]) {
      names.set(each.id, each.name);
      for (const field of each.fields) names.set(field.id, field.label);
    }
  const say = (value) =>
    Array.isArray(value)
      ? value.map(say)
      : typeof value === 'string' && names.has(value)
        ? names.get(value)
        : value;
  return say;
}

function blockDetails(before, after, say) {
  const out = [];
  const old = new Map(before.map((b) => [b.id, b]));
  const label = (b) => SITE_BLOCKS[b.type]?.label ?? b.type;
  const first = (b) =>
    brief(b.props.title ?? b.props.body ?? b.props.text ?? b.props.question ?? b.props.button ?? '');
  for (const block of after) {
    const was = old.get(block.id);
    if (!was) out.push({ label: `New section: ${label(block)}`, before: '', after: first(block) });
    else
      for (const name of new Set([...Object.keys(was.props), ...Object.keys(block.props)]))
        out.push(
          ...pair(
            `${label(block)}: ${SITE_BLOCKS[block.type]?.fields[name]?.label ?? name}`,
            say(was.props[name]),
            say(block.props[name]),
          ),
        );
  }
  for (const block of before)
    if (!after.some((b) => b.id === block.id))
      out.push({ label: `Removed section: ${label(block)}`, before: first(block), after: '' });
  const order = (some, other) => some.filter((b) => other.some((o) => o.id === b.id)).map((b) => b.id);
  if (!same(order(before, after), order(after, before)))
    out.push({ label: 'Order of sections', before: '', after: 'changed' });
  return out;
}

function entryDetails(list, before, after, old) {
  const fields = new Map([...old.fields, ...list.fields].map((f) => [f.id, f.label]));
  return [
    ...pair('Title', before.title, after.title),
    ...pair('Summary', before.summary, after.summary),
    ...[...fields].flatMap(([id, label]) => pair(label, before.values[id], after.values[id])),
    // Words like "Sept. 7–18" stay the same when only the year moves, but a calendar shows it.
    ...[...fields].flatMap(([id, label]) =>
      before.days?.[id] && after.days?.[id]
        ? pair(`${label}: days`, before.days[id].join(' – '), after.days[id].join(' – '))
        : [],
    ),
    ...pair('Main photo', before.cover, after.cover),
    ...pair('Before photo', before.before, after.before),
    ...pair('After photo', before.after, after.after),
    ...(same(before.gallery, after.gallery)
      ? []
      : [{ label: 'Photos', before: `${before.gallery.length}`, after: `${after.gallery.length}` }]),
  ];
}

/** What would change for visitors, address by address. */
export function diffSites(before, after) {
  const out = [];
  const say = naming(before, after);
  const add = (change) =>
    change.kind === 'changed' && !change.details.length ? undefined : out.push(change);
  if (before) {
    add({
      kind: 'changed',
      what: 'design',
      title: 'Design and website settings',
      details: [
        ...pair('Name', before.name, after.name),
        ...pair('Description', before.description, after.description),
        ...pair('Language', before.language, after.language),
        ...pair('Logo', before.logo, after.logo),
        ...pair('Browser icon', before.icon, after.icon),
        ...themeDetails(before.theme, after.theme),
        ...pair('Footer', before.footer.text, after.footer.text),
        ...linkDetails('Footer links', before.footer.links, after.footer.links),
        ...Object.keys(ORGANIZATION).flatMap((k) =>
          pair(`For search engines: ${ORGANIZATION[k]}`, before.organization?.[k], after.organization?.[k]),
        ),
      ],
    });
    add({
      kind: 'changed',
      what: 'menu',
      title: 'Menu',
      details: [...linkDetails('Menu', before.menu, after.menu)],
    });
  }
  // A message over the page is the first thing a visitor meets, so it is named on its own.
  const [told, tells] = [before?.announcement, after.announcement];
  if (tells)
    add({
      kind: told ? 'changed' : 'added',
      what: 'design',
      title: 'Popup',
      details: [
        ...pair('Title', told?.title, tells.title),
        ...pair('Text', told?.text, tells.text),
        ...pair('Button', told?.button, tells.button),
        ...pair('Opens on', told?.on, tells.on),
        ...pair('First day it no longer opens', told?.until, tells.until),
      ],
    });
  else if (told)
    add({
      kind: 'removed',
      what: 'design',
      title: 'Popup',
      details: [{ label: 'Title', before: shown(told.title), after: '' }],
    });
  for (const page of after.pages) {
    const was = before?.pages.find((p) => p.id === page.id);
    if (!was) add({ kind: 'added', what: 'page', title: page.title, path: page.path, details: [] });
    else {
      const details = [
        ...pair('Title', was.title, page.title),
        ...pair('Search title', was.seo.title, page.seo.title),
        ...pair('Search description', was.seo.description, page.seo.description),
        ...pair('Shared picture', was.seo.image, page.seo.image),
        ...pair('Hidden from search', was.seo.noindex, page.seo.noindex),
        ...pair('Language', was.language, page.language),
        ...pair('In other languages', versionWords(was), versionWords(page)),
        ...pair('Widest, in pixels', was.width, page.width),
        ...blockDetails(was.blocks, page.blocks, say),
      ];
      if (was.path !== page.path)
        add({ kind: 'moved', what: 'page', title: page.title, path: page.path, from: was.path, details });
      else add({ kind: 'changed', what: 'page', title: page.title, path: page.path, details });
    }
  }
  for (const page of before?.pages ?? [])
    if (!after.pages.some((p) => p.id === page.id))
      add({ kind: 'removed', what: 'page', title: page.title, path: page.path, details: [] });
  for (const list of after.lists) {
    const was = before?.lists.find((l) => l.id === list.id);
    if (was)
      add({
        kind: 'changed',
        what: 'page',
        title: `Page of each item in ${list.name}`,
        details: [
          ...blockDetails(was.template, list.template, say),
          ...pair(
            'Public fields',
            was.fields.map((f) => f.label),
            list.fields.map((f) => f.label),
          ),
          ...pair('Widest, in pixels', was.width, list.width),
        ],
      });
    if (was)
      add({
        kind: 'changed',
        what: 'design',
        title: `How fields of ${list.name} look`,
        details: fieldDetails(was, list),
      });
    for (const entry of list.entries) {
      const old = was?.entries.find((e) => e.key === entry.key);
      const path = list.detail ? entryPath(list, entry.slug) : undefined;
      if (!old)
        add({
          kind: 'added',
          what: 'entry',
          title: entry.title,
          path,
          details: list.fields.flatMap((f) =>
            entry.values[f.id] ? [{ label: f.label, before: '', after: entry.values[f.id] }] : [],
          ),
        });
      else {
        const details = entryDetails(list, old, entry, was);
        const from = was.detail ? entryPath(was, old.slug) : undefined;
        if (from && path && from !== path)
          add({ kind: 'moved', what: 'entry', title: entry.title, path, from, details });
        else add({ kind: 'changed', what: 'entry', title: entry.title, path, details });
      }
    }
    const order = (some, other) => some.filter((e) => other.some((o) => o.key === e.key)).map((e) => e.key);
    if (was && !same(order(was.entries, list.entries), order(list.entries, was.entries)))
      add({
        kind: 'changed',
        what: 'page',
        title: `Order of ${list.name}`,
        details: [{ label: 'Order', before: '', after: 'changed' }],
      });
  }
  for (const list of before?.lists ?? []) {
    const now = after.lists.find((l) => l.id === list.id);
    for (const entry of list.entries)
      if (!now?.entries.some((e) => e.key === entry.key))
        add({
          kind: 'removed',
          what: 'entry',
          title: entry.title,
          path: list.detail ? entryPath(list, entry.slug) : undefined,
          details: [],
        });
  }
  for (const form of after.forms) {
    const was = before?.forms.find((f) => f.id === form.id);
    if (!was)
      add({
        kind: 'added',
        what: 'form',
        title: form.name,
        details: form.fields.map((f) => ({
          label: f.label,
          before: '',
          after: f.required ? 'required' : 'optional',
        })),
      });
    else {
      // What stands inside and under a field is read by visitors like the question itself.
      const inside = form.fields.flatMap((f) => {
        const old = was.fields.find((o) => o.id === f.id);
        return old
          ? [
              ...pair(`${f.label}: help`, old.help, f.help),
              ...pair(`${f.label}: example`, old.example, f.example),
              ...pair(`${f.label}: options in a menu`, !!old.menu, !!f.menu),
              ...pair(
                `${f.label}: options`,
                old.options.map((o) => o.label),
                f.options.map((o) => o.label),
              ),
            ]
          : [];
      });
      add({
        kind: 'changed',
        what: 'form',
        title: form.name,
        details: [
          ...pair('Name', was.name, form.name),
          ...pair(
            'Fields',
            was.fields.map((f) => `${f.label}${f.required ? ' *' : ''}`),
            form.fields.map((f) => `${f.label}${f.required ? ' *' : ''}`),
          ),
          ...inside,
          ...pair('Button', was.button, form.button),
          ...pair('Message after sending', was.done, form.done),
        ],
      });
    }
  }
  for (const form of before?.forms ?? [])
    if (!after.forms.some((f) => f.id === form.id))
      add({ kind: 'removed', what: 'form', title: form.name, details: [] });
  for (const [from, to] of Object.entries(after.redirects))
    if (before && before.redirects[from] !== to)
      add({ kind: 'added', what: 'redirect', title: `${from} → ${to}`, path: from, details: [] });
  // Better or missing descriptions of photos count too: they are read out to people.
  if (before) {
    const details = Object.entries(after.images).flatMap(([id, image]) =>
      before.images[id] ? pair('Photo description', before.images[id].alt, image.alt) : [],
    );
    add({ kind: 'changed', what: 'design', title: 'Photo descriptions', details });
  }
  // A document goes out whole, so each one is named, with the address visitors open it at.
  const documents = (site) => Object.entries(site?.files ?? {});
  for (const [id, file] of documents(after)) {
    const was = before?.files?.[id];
    if (!was)
      add({
        kind: 'added',
        what: 'document',
        title: file.name,
        path: file.url,
        details: [],
      });
    else
      add({
        kind: 'changed',
        what: 'document',
        title: file.name,
        path: file.url,
        details: pair('Name', was.name, file.name),
      });
  }
  for (const [id, file] of documents(before))
    if (!after.files?.[id]) add({ kind: 'removed', what: 'document', title: file.name, details: [] });
  return out;
}
