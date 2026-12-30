// Finding the child of a family that a written name means.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { studentFinder } from '../../lib/workspace/studentNames.js';

const find = (names, name) => studentFinder(names.map((n) => ({ name: n })))(name)?.name ?? null;

test('the same name, however it was typed', () => {
  for (const typed of ['Minjun Kim', ' minjun  kim ', 'KIM, Minjun'])
    assert.equal(find(['Seoah Kim', 'Minjun Kim'], typed), 'Minjun Kim');
  assert.equal(find(['김민준', '김서아'], '김서아'), '김서아');
});
test('a part of the name, when only one child fits', () => {
  assert.equal(find(['Seoah Kim', 'Minjun Kim'], 'Minjun'), 'Minjun Kim');
  assert.equal(find(['Seoah', 'Minjun'], 'Minjun Kim'), 'Minjun');
  assert.equal(find(['Seoah Kim', 'Minjun Kim'], 'Kim'), null);
  assert.equal(find(['Minjun', 'Minjun Kim'], 'Minjun'), 'Minjun');
});
test('nobody is guessed', () => {
  assert.equal(find(['Minjun Kim'], 'Seoah Kim'), null);
  assert.equal(find(['Minjun Kim'], ''), null);
  assert.equal(find(['Minjun Kim'], undefined), null);
  assert.equal(find([], 'Minjun Kim'), null);
  assert.equal(find([undefined, 'Minjun Kim'], 'Minjun'), 'Minjun Kim');
});
