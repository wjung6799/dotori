// Notes: their blocks, Markdown in both directions, and putting two people's edits together.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apiToBlock,
  blockToApi,
  blocksToPlainText,
  diffBlocks,
  mergeBlocks,
  normalizeBlocks,
} from '../../lib/workspace/blocks.js';
import { inlineToMarkdown, markdownToInline, safeHref } from '../../lib/workspace/inline.js';
import { markdownToApi, blocksToMarkdown } from '../../lib/workspace/markdown.js';
let n = 0;
const newId = () => `new${++n}`;
const p = (id, text, children = []) => ({
  id,
  type: 'paragraph',
  props: {},
  content: text ? [{ type: 'text', text, styles: {} }] : [],
  children,
});
const texts = (blocks) => blocks.map((b) => `${b.id}:${inlineToMarkdown(b.content)}`);
const stored = (md) =>
  normalizeBlocks(
    markdownToApi(md).map((b) => apiToBlock(b)),
    { newId },
  );
const clean = (list) =>
  list.map(({ id, children, ...rest }) => ({ ...rest, ...(children ? { children: clean(children) } : {}) }));

for (const source of [
  'plain text',
  '**bold** and *italic* and ~~gone~~ and `code`',
  '[a **bold** link](https://example.com/x) after',
  '<u>underlined</u>',
  '***both***',
  '한글 **굵게** 그리고 *기울임*',
])
  test(`inline round-trips ${source}`, () =>
    assert.equal(inlineToMarkdown(markdownToInline(source)), source));
test('unmatched markers stay text', () => {
  for (const s of ['2 * 3 * 4', 'a ** b', '[not a link]', '50% ~~ ok', 'price < 100'])
    assert.deepEqual(markdownToInline(s), [{ type: 'text', text: s, styles: {} }]);
});
test('dangerous links are dropped, text kept', () => {
  for (const href of [
    'javascript:alert(1)',
    'data:text/html,x',
    '//evil.example',
    '/\\evil.example',
    ' javascript:x',
  ])
    assert.equal(safeHref(href), null);
  assert.equal(markdownToInline('[x](javascript:alert(1))')[0].type, 'text');
});
test('normalizing refuses unknown types, repairs ids, drops foreign images', () => {
  assert.throws(() => normalizeBlocks([{ type: 'script' }], { newId }), /Unknown block type/);
  assert.throws(() => normalizeBlocks([{ type: 'constructor' }], { newId }), /Unknown block type/);
  const [a, b] = normalizeBlocks(
    [
      { id: 'same', type: 'paragraph', props: { onclick: 'x', textColor: 'red' }, content: 'one' },
      { id: 'same', type: 'image', props: { url: 'https://tracker.example/p.png' } },
    ],
    { newId },
  );
  assert.deepEqual(a.props, { textColor: 'red' });
  assert.notEqual(b.id, 'same');
  assert.deepEqual(b.props, {});
});
test('an update keeps what it does not mention', () => {
  const existing = normalizeBlocks(
    [{ id: 'c', type: 'checkListItem', props: { checked: true }, content: 'task' }],
    { newId },
  )[0];
  const [updated] = normalizeBlocks([apiToBlock({ type: 'check_list_item', text: 'renamed' }, existing)], {
    newId,
  });
  assert.deepEqual(blockToApi(updated), { id: 'c', type: 'check_list_item', text: 'renamed', checked: true });
});
const base = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
test('merge combines different blocks', () => {
  const m = mergeBlocks(
    base,
    [p('a', 'one mine'), base[1], base[2]],
    [base[0], base[1], p('c', 'three theirs'), p('d', 'four')],
  );
  assert.deepEqual(m.conflicts, []);
  assert.deepEqual(texts(m.blocks), ['a:one mine', 'b:two', 'c:three theirs', 'd:four']);
});
test('merge reports the same block changed twice', () => {
  const m = mergeBlocks(base, [p('a', 'mine'), base[1], base[2]], [p('a', 'yours'), base[1], base[2]]);
  assert.deepEqual(m.conflicts, ['a']);
  assert.equal(texts(m.blocks)[0], 'a:yours');
});
test('deleting what the other side edited is a conflict both ways', () => {
  assert.deepEqual(mergeBlocks(base, [base[0], base[2]], [base[0], p('b', 'edited'), base[2]]).conflicts, [
    'b',
  ]);
  assert.deepEqual(mergeBlocks(base, [base[0], p('b', 'edited'), base[2]], [base[0], base[2]]).conflicts, [
    'b',
  ]);
});
test('merge inserts beside the right neighbour, applies deletes and moves', () => {
  assert.deepEqual(
    texts(mergeBlocks(base, [p('a', 'one'), p('x', 'new'), p('b', 'two')], [p('t', 'top'), ...base]).blocks),
    ['t:top', 'a:one', 'x:new', 'b:two'],
  );
  assert.deepEqual(
    mergeBlocks(base, [base[2], base[0], base[1]], [p('a', 'one!'), base[1], base[2]]).blocks.map(
      (b) => b.id,
    ),
    ['c', 'a', 'b'],
  );
});
test('diff ignores key order', () =>
  assert.deepEqual(
    diffBlocks(
      [p('a', 'one')],
      [
        {
          children: [],
          content: [{ styles: {}, text: 'one', type: 'text' }],
          props: {},
          type: 'paragraph',
          id: 'a',
        },
      ],
    ),
    { added: [], removed: [], changed: [] },
  ));

test('tables: ragged rows are filled, editor and API shapes agree', () => {
  const [t] = normalizeBlocks(
    [apiToBlock({ type: 'table', rows: [['Class', 'Teacher'], ['**Phonics**']] })],
    { newId },
  );
  assert.equal(t.content.rows[1].cells.length, 2);
  assert.deepEqual(blockToApi(t), {
    id: t.id,
    type: 'table',
    rows: [
      ['Class', 'Teacher'],
      ['**Phonics**', ''],
    ],
    header: true,
  });
  // What the editor hands back for the same table: explicit defaults everywhere.
  const fromEditor = {
    ...structuredClone(t),
    content: {
      type: 'tableContent',
      columnWidths: [undefined, undefined],
      headerRows: 1,
      rows: t.content.rows.map((r) => ({
        cells: r.cells.map((c) => ({
          ...c,
          props: {
            colspan: 1,
            rowspan: 1,
            backgroundColor: 'default',
            textColor: 'default',
            textAlignment: 'left',
          },
        })),
      })),
    },
  };
  assert.deepEqual(normalizeBlocks([fromEditor], { newId })[0], t);
  assert.match(blocksToPlainText([t]), /Phonics/);
  const [kept] = normalizeBlocks(
    [apiToBlock({ type: 'table', rows: [['x']] }, { ...t, content: { ...t.content, headerRows: 0 } })],
    { newId },
  );
  assert.equal(kept.content.headerRows, 0);
});

const NOTE = `# Fall open house

Bring the **new** flyers.
Second line of the same paragraph.

## To do

- [ ] Order snacks
    - [x] Ask Mrs. Lee about allergies
- [ ] Print name tags

1. Doors open
2. Welcome
    - Slides
3. Tours

> Parents asked about parking.

| Room | Teacher |
| --- | --- |
| 1 | Mrs. Jung |
| 2 | A \\| B |

\`\`\`js
const a = "- not a list";
\`\`\`

---

끝`;
test('Markdown becomes the expected blocks', () => {
  assert.deepEqual(
    clean(markdownToApi(NOTE)).map((b) => b.type),
    [
      'heading',
      'paragraph',
      'heading',
      'check_list_item',
      'check_list_item',
      'numbered_list_item',
      'numbered_list_item',
      'numbered_list_item',
      'quote',
      'table',
      'code',
      'divider',
      'paragraph',
    ],
  );
  const blocks = markdownToApi(NOTE);
  assert.equal(blocks[1].text, 'Bring the **new** flyers.\nSecond line of the same paragraph.');
  assert.deepEqual(blocks[3].children, [
    { type: 'check_list_item', checked: true, text: 'Ask Mrs. Lee about allergies' },
  ]);
  assert.deepEqual(blocks[9].rows, [
    ['Room', 'Teacher'],
    ['1', 'Mrs. Jung'],
    ['2', 'A | B'],
  ]);
  assert.equal(blocks[10].text, 'const a = "- not a list";');
});
test('Markdown round-trips', () => assert.equal(blocksToMarkdown(stored(NOTE)), NOTE));
test('Markdown edge cases', () => {
  assert.deepEqual(markdownToApi(''), []);
  assert.deepEqual(markdownToApi('* * *'), [{ type: 'divider' }]);
  assert.deepEqual(markdownToApi('a | b'), [{ type: 'paragraph', text: 'a | b' }]);
  assert.deepEqual(markdownToApi('```\nno end'), [{ type: 'code', text: 'no end' }]);
  assert.deepEqual(
    markdownToApi('- a\n\n  more\n- b').map((b) => b.type),
    ['bulleted_list_item', 'paragraph', 'bulleted_list_item'],
  );
  assert.deepEqual(
    markdownToApi('- a\n  carried on\n- b').map((b) => b.text),
    ['a\ncarried on', 'b'],
  );
  assert.deepEqual(markdownToApi('#hashtag')[0].type, 'paragraph');
  assert.deepEqual(markdownToApi('![x](https://e.com/a.png)')[0].text, '[x](https://e.com/a.png)');
  assert.deepEqual(markdownToApi('- [ ]'), [{ type: 'check_list_item', checked: false, text: '' }]);
  const deep = markdownToApi('- a\n  - b\n    - c\n  - d\n- e');
  assert.equal(deep.length, 2);
  assert.deepEqual(
    deep[0].children.map((c) => c.text),
    ['b', 'd'],
  );
  assert.equal(deep[0].children[0].children[0].text, 'c');
});
