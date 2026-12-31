// Changes to the draft of the website: what they do, what they refuse, and what they say they touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, emptyDraft, PDF, PHOTO, PHOTO_2, teamTable } from './helpers.mjs';
import { siteOperations } from '../../lib/website/operations.js';

test('a page added with a key can be linked to in the same call', () => {
  const before = emptyDraft();
  const { draft, ids, touched, summary } = apply(
    before,
    {
      op: 'page.add',
      key: 'about',
      path: 'About Us/',
      title: 'About',
      blocks: [{ type: 'text', props: { body: 'Hello [home](page:pg_home)' } }],
      menu: true,
    },
    {
      op: 'block.add',
      in: 'pg_home',
      block: { type: 'button', props: { button: { label: 'More', link: 'page:about' } } },
    },
  );
  const page = draft.pages[1];
  assert.equal(page.id, ids.about);
  assert.match(page.path, /^\/about/i);
  assert.equal(draft.pages[0].blocks[0].props.button.link, `page:${ids.about}`);
  assert.deepEqual(
    draft.menu.map((m) => [m.label, m.link]),
    [['About', `page:${ids.about}`]],
  );
  assert.ok(touched.includes(ids.about) && touched.includes('menu'));
  assert.match(summary, /Added the page “About”/);
  assert.equal(before.pages.length, 1, 'the draft that came in is not changed');
});

test('two pages cannot share an address, and none may take one of the app', () => {
  const { draft } = apply(emptyDraft(), { op: 'page.add', path: '/faq', title: 'FAQ' });
  assert.throws(
    () => apply(draft, { op: 'page.add', path: '/faq', title: 'Again' }),
    /already uses the address/,
  );
  for (const path of ['/admin/x', '/dashboard', '/api', '/cms', '/login', '/website', '/_next'])
    assert.throws(() => apply(draft, { op: 'page.add', path, title: 'X' }), { code: 'invalid' }, path);
});

test('the home page stays, and stays at /', () => {
  const draft = emptyDraft();
  assert.throws(() => apply(draft, { op: 'page.remove', pageId: 'pg_home' }), /home page/);
  assert.throws(() => apply(draft, { op: 'page.update', pageId: 'pg_home', path: '/start' }), /home page/);
  assert.throws(() => apply(draft, { op: 'page.update', pageId: 'pg_home', hidden: true }), /home page/);
});

test('removing a page takes its links out of the menu and the footer', () => {
  const first = apply(
    emptyDraft(),
    { op: 'page.add', key: 'a', path: '/a', title: 'A' },
    { op: 'page.add', key: 'b', path: '/b', title: 'B' },
  );
  const linked = apply(
    first.draft,
    {
      op: 'menu.set',
      items: [
        {
          label: 'Programs',
          link: `page:${first.ids.a}`,
          items: [{ label: 'B', link: `page:${first.ids.b}` }],
        },
        { label: 'Only A', items: [{ label: 'A', link: `page:${first.ids.a}` }] },
      ],
    },
    { op: 'footer.set', links: [{ label: 'A', link: `page:${first.ids.a}` }] },
  );
  const { draft } = apply(linked.draft, { op: 'page.remove', pageId: first.ids.a });
  assert.deepEqual(
    draft.menu.map((m) => [m.label, m.link, m.items?.length]),
    [['Programs', '', 1]],
  );
  assert.equal(draft.footer.links.length, 0);
});

test('a section only takes what it has, and unsafe links never get in', () => {
  const draft = emptyDraft();
  const add = (block) => apply(draft, { op: 'block.add', in: 'pg_home', block });
  assert.throws(() => add({ type: 'text', props: { html: '<script>' } }), /has no "html"/);
  assert.throws(
    () => add({ type: 'button', props: { button: { label: 'x', link: 'javascript:alert(1)' } } }),
    {
      code: 'invalid',
    },
  );
  const { draft: next } = add({
    type: 'text',
    props: { body: 'See [this](javascript:alert(1)) and [that](page:nope)' },
  });
  assert.doesNotMatch(next.pages[0].blocks[0].props.body, /javascript|page:nope/);
  assert.throws(() => add({ type: 'facts', props: {} }), /page of one row/);
  assert.throws(() => add({ type: 'image', props: { photo: 'entry:cover' } }), /page of one row/);
});

test('changing a section keeps what was not mentioned, and null clears', () => {
  const { draft, ids } = apply(emptyDraft(), {
    op: 'block.add',
    key: 'hero',
    in: 'pg_home',
    block: { type: 'hero', props: { title: 'Hi', text: 'Words', photo: PHOTO } },
  });
  const one = apply(draft, { op: 'block.update', blockId: ids.hero, props: { title: 'Hello' } });
  assert.equal(one.draft.pages[0].blocks[0].props.text, 'Words');
  assert.deepEqual(one.touched, [ids.hero]);
  const two = apply(one.draft, { op: 'block.update', blockId: ids.hero, props: { photo: null } });
  assert.equal(two.draft.pages[0].blocks[0].props.photo, undefined);
});

test('a table is filled in by column name, and refuses what does not fit', () => {
  const { draft, ids, files } = apply(emptyDraft(), teamTable);
  const table = draft.tables[0];
  const column = (name) => table.columns.find((c) => c.name === name).id;
  const mina = table.rows.find((r) => r.id === ids.mina);
  assert.equal(mina.cells[column('Role')], 'Teacher');
  assert.deepEqual(mina.cells[column('Since')], { start: '2026-09-07' });
  assert.deepEqual(files, [PHOTO], 'photos new to the website are reported');
  const change = (cells) => apply(draft, { op: 'row.update', tableId: table.id, rowId: ids.mina, cells });
  assert.throws(() => change({ Role: 'Pilot' }), /has no option "Pilot"/);
  assert.throws(() => change({ Since: '2026-02-30' }), /needs a day/);
  assert.throws(() => change({ Since: { start: '2026-02-03', end: '2026-01-01' } }), /ends before/);
  assert.throws(() => change({ Salary: 1 }), /no column/);
  assert.throws(() => change({ Name: null }), /needs a "Name"/);
  const next = change({ Bio: null }).draft.tables[0].rows.find((r) => r.id === ids.mina);
  assert.equal(next.cells[column('Bio')], undefined);
  assert.equal(next.cells[column('Role')], 'Teacher');
});

test('options that are in use cannot go, and a new name follows everywhere', () => {
  const made = apply(emptyDraft(), teamTable, {
    op: 'list.add',
    key: 'teachers',
    table: 'team',
    name: 'Teachers',
    where: [{ column: 'Role', is: ['Teacher'] }],
    fields: [{ column: 'Role', look: 'pill', colors: { Teacher: '#112233' } }],
  });
  const tableId = made.ids.team;
  assert.throws(
    () => apply(made.draft, { op: 'column.update', tableId, column: 'Role', options: ['Teacher'] }),
    /still say "Office"/,
  );
  const { draft } = apply(made.draft, {
    op: 'option.rename',
    tableId,
    column: 'Role',
    from: 'Teacher',
    to: 'Tutor',
  });
  const list = draft.lists[0];
  assert.deepEqual(list.where[0].is, ['Tutor']);
  assert.deepEqual(list.fields[0].colors, { Tutor: '#112233' });
  const role = draft.tables[0].columns.find((c) => c.name === 'Role');
  assert.ok(!draft.tables[0].rows.some((r) => r.cells[role.id] === 'Teacher'));
});

test('a column or table a list depends on is not pulled away under it', () => {
  const made = apply(emptyDraft(), teamTable, {
    op: 'list.add',
    key: 'l',
    table: 'team',
    name: 'Team',
    where: [{ column: 'Shown', is: [true] }],
    fields: ['Role', 'Since'],
  });
  const tableId = made.ids.team;
  assert.throws(() => apply(made.draft, { op: 'table.remove', tableId }), /is shown by "Team"/);
  assert.throws(
    () => apply(made.draft, { op: 'column.remove', tableId, column: 'Shown' }),
    /chooses its rows/,
  );
  assert.throws(() => apply(made.draft, { op: 'column.remove', tableId, column: 'Name' }), /first column/);
  const { draft } = apply(made.draft, { op: 'column.remove', tableId, column: 'Since' });
  assert.equal(draft.lists[0].fields.length, 1);
});

test('sections name fields of a list by label and keep their ids', () => {
  const made = apply(
    emptyDraft(),
    teamTable,
    {
      op: 'list.add',
      key: 'l',
      table: 'team',
      name: 'Team',
      detail: true,
      path: '/team',
      summary: 'Bio',
      cover: 'Photo',
      fields: [{ column: 'Role', label: 'Job' }],
      template: [{ type: 'text', props: { body: '{{title}} works as {{Job}}' } }],
    },
    {
      op: 'block.add',
      key: 'b',
      in: 'pg_home',
      block: { type: 'list', props: { list: 'l', filters: ['Job'] } },
    },
  );
  const list = made.draft.lists[0];
  assert.equal(list.template[0].props.body, `{{title}} works as {{${list.fields[0].id}}}`);
  assert.deepEqual(made.draft.pages[0].blocks[0].props.filters, [list.fields[0].id]);
  assert.throws(
    () =>
      apply(made.draft, { op: 'block.update', blockId: made.ids.b, props: { filters: ['Private note'] } }),
    /not a field here/,
  );
  // A new label keeps the field, so nothing that uses it breaks.
  const next = apply(made.draft, {
    op: 'list.update',
    listId: list.id,
    fields: [{ column: 'Role', label: 'Position' }],
  });
  assert.equal(next.draft.lists[0].fields[0].id, list.fields[0].id);
  // Without the field, the section forgets it.
  const none = apply(made.draft, { op: 'list.update', listId: list.id, fields: [] });
  assert.deepEqual(none.draft.pages[0].blocks[0].props.filters ?? [], []);
  assert.throws(
    () => apply(made.draft, { op: 'page.add', path: '/x', title: 'X', after: 'nope' }),
    /no place/,
  );
});

test('a form has to ask for what its kind needs', () => {
  const fields = [
    { label: 'Your name', type: 'text', required: true, as: 'name' },
    { label: 'Email', type: 'email', required: true, as: 'email' },
  ];
  const { draft, ids } = apply(emptyDraft(), { op: 'form.add', key: 'f', name: 'Contact', fields });
  assert.equal(draft.forms[0].kind, 'message');
  assert.throws(() => apply(draft, { op: 'form.update', formId: ids.f, kind: 'waitlist' }), /has to ask for/);
  assert.throws(
    () =>
      apply(draft, {
        op: 'form.update',
        formId: ids.f,
        fields: [fields[0], { ...fields[1], required: false }],
      }),
    /require it/,
  );
  assert.throws(
    () =>
      apply(draft, { op: 'form.update', formId: ids.f, fields: [fields[0], { ...fields[1], type: 'text' }] }),
    /type email/,
  );
  const renamed = apply(draft, {
    op: 'form.update',
    formId: ids.f,
    fields: [{ ...fields[0], label: 'Name' }, fields[1]],
  });
  assert.equal(renamed.draft.forms[0].fields[0].id, draft.forms[0].fields[0].id);
});

test('versions of a page need different languages and point at the first one', () => {
  const { draft, ids } = apply(
    emptyDraft(),
    { op: 'page.add', key: 'en', path: '/math', title: 'Math' },
    { op: 'page.add', key: 'ko', path: '/math/ko', title: '수학', language: 'ko', versionOf: 'en' },
  );
  assert.equal(draft.pages.find((p) => p.id === ids.ko).versionOf, ids.en);
  assert.throws(
    () => apply(draft, { op: 'page.add', path: '/math/en', title: 'Math 2', versionOf: ids.ko }),
    /different languages/,
  );
  const without = apply(draft, { op: 'page.remove', pageId: ids.en }).draft;
  assert.equal(without.pages.find((p) => p.id === ids.ko).versionOf, undefined);
});

test('the schema refuses what no operation has', () => {
  assert.equal(siteOperations.safeParse([]).success, false);
  assert.equal(siteOperations.safeParse([{ op: 'publish' }]).success, false);
  assert.equal(siteOperations.safeParse([{ op: 'site.update', theme: { accent: 'red' } }]).success, false);
});

test('documents linked from text count as files of the website', () => {
  const { files } = apply(
    emptyDraft(),
    { op: 'block.add', in: 'pg_home', block: { type: 'text', props: { body: `[Calendar](file:${PDF})` } } },
    { op: 'block.add', in: 'pg_home', block: { type: 'gallery', props: { photos: [PHOTO, PHOTO_2] } } },
  );
  assert.deepEqual([...files].sort(), [PDF, PHOTO, PHOTO_2].sort());
});
