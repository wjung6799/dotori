// What visitors get: only what is meant to be public, at the right address, in the right words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, emptyDraft, files, PDF, PHOTO, teamTable } from './helpers.mjs';
import { addresses, compileSite, findView } from '../../lib/website/compile.js';
import { diffSites } from '../../lib/website/diff.js';

const team = (extra = {}) => ({
  op: 'list.add',
  key: 'l',
  table: 'team',
  name: 'Team',
  where: [{ column: 'Shown', is: [true] }],
  sorts: [{ column: 'Since', direction: 'asc' }],
  summary: 'Bio',
  cover: 'Photo',
  detail: true,
  path: '/team',
  fields: ['Role', { column: 'Since', dates: 'year' }],
  template: [
    { type: 'hero', props: { title: '{{title}}', text: '{{summary}}', photo: 'entry:cover' } },
    { type: 'facts', props: {} },
  ],
  ...extra,
});
const withTeam = () =>
  apply(emptyDraft(), teamTable, team(), {
    op: 'block.add',
    in: 'pg_home',
    block: { type: 'list', props: { list: 'l' } },
  });

test('columns no list shows, rows kept back and hidden pages never leave the draft', () => {
  const { draft } = apply(withTeam().draft, {
    op: 'page.add',
    key: 'h',
    path: '/later',
    title: 'Later',
    blocks: [{ type: 'text', props: { body: 'UNFINISHED' } }],
  });
  draft.pages[1].hidden = true;
  const { content } = compileSite(draft, { files });
  const out = JSON.stringify(content);
  for (const secret of ['SECRET', 'Private note', 'Gone', 'Not yet', 'UNFINISHED', 'Later'])
    assert.ok(!out.includes(secret), secret);
  assert.equal(content.lists[0].entries.length, 2);
});

test('rows come in the order of the list and get pages of their own', () => {
  const { content, problems } = compileSite(withTeam().draft, { files });
  assert.deepEqual(
    content.lists[0].entries.map((e) => e.title),
    ['Joon', 'Mina'],
  );
  assert.deepEqual(
    addresses(content).map((a) => a.path),
    ['/', '/team/joon', '/team/mina'],
  );
  const mina = findView(content, '/team/mina');
  assert.equal(mina.blocks[0].props.title, 'Mina');
  assert.equal(mina.blocks[0].props.photo, PHOTO);
  assert.deepEqual(mina.blocks[1].props.values, [
    { label: 'Role', value: 'Teacher', kind: 'choice' },
    { label: 'Since', value: 'Sept 7, 2026', kind: 'text' },
  ]);
  const joon = findView(content, '/team/joon');
  assert.equal(joon.blocks[0].props.photo, undefined, 'an empty photo is left out');
  assert.equal(findView(content, '/team/gone'), null);
  assert.ok(
    problems.every((p) => p.level === 'check'),
    JSON.stringify(problems),
  );
});

test('a row keeps its public address when its title changes', () => {
  const { draft, ids } = withTeam();
  const live = compileSite(draft, { files }).content;
  const renamed = apply(draft, {
    op: 'row.update',
    tableId: ids.team,
    rowId: ids.mina,
    cells: { Name: 'Mina Kim' },
  }).draft;
  const next = compileSite(renamed, { files, live }).content;
  assert.ok(findView(next, '/team/mina'));
  const moved = apply(renamed, {
    op: 'row.update',
    tableId: ids.team,
    rowId: ids.mina,
    slug: 'mina-kim',
    cells: {},
  }).draft;
  const after = compileSite(moved, { files, live: next }).content;
  assert.equal(after.redirects['/team/mina'], '/team/mina-kim');
});

test('a page that moved leaves a redirect, and moving on does not chain', () => {
  const first = apply(emptyDraft(), { op: 'page.add', key: 'p', path: '/one', title: 'P' });
  const one = compileSite(first.draft, { files }).content;
  const to = (path, draft) => apply(draft, { op: 'page.update', pageId: first.ids.p, path }).draft;
  const second = to('/two', first.draft);
  const two = compileSite(second, { files, live: one }).content;
  assert.deepEqual(two.redirects, { '/one': '/two' });
  const three = compileSite(to('/three', second), { files, live: two }).content;
  assert.deepEqual(three.redirects, { '/one': '/three', '/two': '/three' });
  const back = compileSite(to('/one', second), { files, live: two }).content;
  assert.deepEqual(back.redirects, { '/two': '/one' });
});

test('two things at one address stop the website from going online', () => {
  const { draft } = withTeam();
  draft.pages.push({ id: 'pg_x', path: '/team/mina', title: 'Clash', seo: {}, blocks: [] });
  const { problems } = compileSite(draft, { files });
  assert.ok(problems.some((p) => p.level === 'stop' && /same address/.test(p.message)));
});

test('what cannot be shown is left out and said', () => {
  const { draft } = apply(
    emptyDraft(),
    { op: 'page.add', key: 'x', path: '/x', title: 'X' },
    {
      op: 'block.add',
      in: 'pg_home',
      block: { type: 'button', props: { button: { label: 'Go', link: 'page:x' } } },
    },
    { op: 'block.add', in: 'pg_home', block: { type: 'image', props: { photo: 'd'.repeat(24) } } },
    {
      op: 'block.add',
      in: 'pg_home',
      block: { type: 'text', props: { body: `Get the [calendar](file:${PDF}).` } },
    },
    { op: 'block.add', in: 'pg_home', block: { type: 'image', props: { photo: PHOTO } } },
  );
  draft.pages[1].hidden = true;
  const { content, problems } = compileSite(draft, { files });
  assert.deepEqual(
    content.pages[0].blocks.map((b) => b.type),
    ['text', 'image'],
  );
  assert.match(content.pages[0].blocks[0].props.body, /\(\/calendar\.pdf\)/);
  const said = problems.map((p) => p.message).join('\n');
  assert.match(said, /not on the website/);
  assert.match(said, /photo is gone/);
  assert.match(said, /no description/);
});

test('pages in two languages know each other, and lists speak the language of their page', () => {
  const { draft } = apply(
    emptyDraft(),
    teamTable,
    {
      op: 'list.add',
      key: 'l',
      table: 'team',
      name: 'Team',
      fields: ['Shown', { column: 'Since', dates: 'full' }],
    },
    { op: 'page.add', key: 'en', path: '/team', title: 'Team' },
    {
      op: 'page.add',
      path: '/team/ko',
      title: '선생님',
      language: 'ko',
      versionOf: 'en',
      blocks: [{ type: 'list', props: { list: 'l' } }],
    },
  );
  const { content } = compileSite(draft, { files });
  assert.deepEqual(content.pages.find((p) => p.path === '/team').versions, [
    { language: 'en', href: '/team' },
    { language: 'ko', href: '/team/ko' },
  ]);
  const [shown, since] = content.lists[0].fields.map((f) => f.id);
  const mina = content.lists[0].entries.find((e) => e.title === 'Mina');
  assert.equal(mina.values[shown], '예');
  assert.equal(mina.values[since], '2026년 9월 7일');
  assert.equal(content.lists[0].entries.find((e) => e.title === 'Not yet').values[shown], '아니오');
});

test('forms do not tell visitors what the answers are used for', () => {
  const { draft } = apply(emptyDraft(), {
    op: 'form.add',
    name: 'Contact',
    fields: [
      { label: 'Name', type: 'text', required: true, as: 'name' },
      { label: 'Email', type: 'email', required: true, as: 'email' },
      { label: 'Topic', type: 'choice', options: ['Math', 'English'] },
    ],
  });
  const [form] = compileSite(draft, { files }).content.forms;
  assert.equal(form.kind, undefined);
  assert.ok(form.fields.every((f) => !('as' in f)));
  assert.deepEqual(form.fields[2].options, [
    { id: 'Math', label: 'Math' },
    { id: 'English', label: 'English' },
  ]);
});

test('the same draft always gives the same content', () => {
  const { draft } = withTeam();
  const [a, b] = [
    compileSite(draft, { files }).content,
    compileSite(structuredClone(draft), { files }).content,
  ];
  assert.deepEqual(a, b);
  assert.deepEqual(diffSites(a, b), []);
});

test('changes are told in words', () => {
  const { draft, ids } = withTeam();
  const before = compileSite(draft, { files }).content;
  const next = apply(
    draft,
    { op: 'row.update', tableId: ids.team, rowId: ids.mina, cells: { Role: 'Office' } },
    { op: 'row.remove', tableId: ids.team, rowId: ids.joon },
    { op: 'site.update', announcement: { title: 'Winter', text: 'Closes soon', button: 'OK', on: 'home' } },
    { op: 'page.add', path: '/faq', title: 'FAQ' },
  ).draft;
  const said = diffSites(before, compileSite(next, { files, live: before }).content);
  const has = (kind, title) => said.some((c) => c.kind === kind && c.title === title);
  assert.ok(
    has('changed', 'Mina') && has('removed', 'Joon') && has('added', 'Popup') && has('added', 'FAQ'),
    JSON.stringify(said),
  );
  const mina = said.find((c) => c.title === 'Mina');
  assert.deepEqual(mina.details, [{ label: 'Role', before: 'Teacher', after: 'Office' }]);
  assert.ok(diffSites(null, before).length > 0);
});
