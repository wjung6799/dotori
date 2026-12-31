import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SITE_BLOCKS } from '../../lib/website/blocks.js';
import { applyOperations } from '../../lib/website/draft.js';
import { EXAMPLE, websiteGuide } from '../../lib/website/guide.js';
import { siteOperation, siteOperations } from '../../lib/website/operations.js';
import { apply, emptyDraft, teamTable } from './helpers.mjs';

test('the guide names every section and every operation there is', () => {
  const guide = websiteGuide();
  for (const type of Object.keys(SITE_BLOCKS)) assert.match(guide, new RegExp(`^${type}: `, 'm'));
  for (const { shape } of siteOperation.options)
    assert.ok(guide.includes(`\n${shape.op.value} {`), shape.op.value);
  assert.doesNotMatch(guide, /undefined|\[object/);
});

test('the example in the guide works as it stands', () => {
  const { draft, ids } = apply(emptyDraft(), teamTable);
  const row = draft.tables[0].rows[0].id;
  const example = JSON.parse(
    JSON.stringify(EXAMPLE)
      .replace('<Team>', ids.team)
      .replace('<row>', row)
      .replace('Lead Teacher', 'Office'),
  );
  const { draft: after } = applyOperations(draft, siteOperations.parse(example));
  assert.equal(after.pages.at(-1).path, '/open-house');
  assert.equal(after.pages.at(-1).blocks[1].props.list, after.lists[0].id);
  assert.equal(after.announcement.until, '2027-04-05');
});

test('a misspelled name in an operation is refused, not ignored', () => {
  assert.equal(siteOperation.safeParse({ op: 'page.remove', page_id: 'x' }).success, false);
  assert.equal(
    siteOperation.safeParse({ op: 'block.move', blockId: 'x', after: null, position: 1 }).success,
    false,
  );
});
