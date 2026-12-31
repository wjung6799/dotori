// The sidebar of the staff console: what lies in which folder, and what is lit.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { foldersFor, placeOf } from '../../app/(portal)/desk/nav.js';

const desk = {
  tables: [
    { id: 'tb_fao7x5vn7k6n', name: 'Our teachers' },
    { id: 'tb_kxeys5xt9568', name: 'Academic calendar' },
    { id: 'tb_new000000000', name: 'Events' },
  ],
  dashboards: [{ id: 'd1', name: 'Payments' }],
  counts: { requests: 2, bills: 1, messages: 3, inquiries: 4 },
};
const at = (path, given = desk) => {
  const { folder, item } = placeOf(foldersFor(given), path);
  return [folder?.name, item?.name];
};

describe('the sidebar of the staff console', () => {
  it('keeps a renamed table where it was, and shows a new one', () => {
    assert.deepEqual(at('/admin/tables/tb_fao7x5vn7k6n'), ['People & news', 'Our teachers']);
    assert.deepEqual(at('/admin/tables/tb_new000000000'), ['More tables', 'Events']);
  });
  it('knows where a page inside a screen belongs', () => {
    assert.deepEqual(at('/admin'), ['Office', 'Families & records']);
    assert.deepEqual(at('/admin/office'), ['Office', 'School office']);
    assert.deepEqual(at('/admin/dashboards'), ['Dashboards', undefined]);
    assert.deepEqual(at('/admin/dashboards/d1'), ['Dashboards', 'Payments']);
    assert.deepEqual(at('/admin/connections/authorize'), [undefined, 'AI connections']);
    assert.deepEqual(at('/admin/nowhere'), [undefined, undefined]);
  });
  it('counts what waits in the office', () => {
    const items = foldersFor(desk).flatMap((f) => f.items);
    assert.equal(items.find((i) => i.name === 'School office').count, 6);
    assert.equal(items.find((i) => i.name === 'Website inquiries').count, 4);
  });
  it('has no empty folders, also before the server has answered', () => {
    const names = foldersFor().map((f) => f.name);
    assert.deepEqual(names, ['Programs & classes', 'Inquiries', 'Office', 'Dashboards']);
  });
  it("lists the instructor's screens for an admin who teaches", () => {
    assert.deepEqual(at('/tutor/bookings'), [undefined, undefined]);
    assert.deepEqual(at('/tutor/bookings', { ...desk, teaches: true }), ['My teaching', 'My bookings']);
    assert.deepEqual(at('/tutor', { ...desk, teaches: true }), ['My teaching', 'Overview']);
  });
});
