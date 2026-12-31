// Which pages a visitor gets: those built into the app, or the website made in the editor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeFor } from '../../lib/website/route.js';
import { readAnswers } from '../../lib/website/answers.js';
import { overlapOf } from '../../lib/website/conflict.js';
import { stringsFor } from '../../lib/website/strings.js';

const live = { on: true };

test('until something is published, nothing changes for visitors', () => {
  for (const state of [null, { on: false }])
    for (const path of ['/', '/about', '/shop', '/login', '/blog/x'])
      assert.deepEqual(routeFor(path, state), { to: 'app' }, path);
});

test('once it is live, pages come from the website and the app keeps its own', () => {
  assert.deepEqual(routeFor('/', live), { to: 'website', path: '/website' });
  assert.deepEqual(routeFor('/about', live), { to: 'website', path: '/website/about' });
  assert.deepEqual(routeFor('/about/', live), { to: 'website', path: '/website/about' });
  assert.deepEqual(routeFor('/blog/a-post', live), { to: 'website', path: '/website/blog/a-post' });
  for (const path of [
    '/login',
    '/signup',
    '/checkout',
    '/admin/website',
    '/dashboard',
    '/cms/x',
    '/order-status',
    '/schedule',
  ])
    assert.deepEqual(routeFor(path, live), { to: 'app' }, path);
});

test('addresses in any script arrive as they were written', () => {
  assert.deepEqual(routeFor(encodeURI('/견적'), live), {
    to: 'website',
    path: `/website${encodeURI('/견적')}`,
  });
});

test('the inside address is not a second copy of the website', () => {
  assert.deepEqual(routeFor('/website/about', live), { to: 'redirect', path: '/about' });
  assert.deepEqual(routeFor('/website', live), { to: 'redirect', path: '/' });
  assert.deepEqual(routeFor('/website/about', null), { to: 'redirect', path: '/about' });
});

test('strange addresses do no harm', () => {
  assert.equal(routeFor('/%E0%A4%A', live).to, 'website');
  assert.equal(routeFor('/__proto__', live).to, 'website');
  assert.equal(routeFor('/constructor', live).to, 'website');
});

const form = {
  fields: [
    { id: 'n', label: 'Name', type: 'text', required: true, as: 'name' },
    { id: 'e', label: 'Email', type: 'email', required: true, as: 'email' },
    { id: 'p', label: 'Phone', type: 'phone', required: false },
    { id: 't', label: 'Track', type: 'choice', required: false, options: ['Math', 'Both'] },
    { id: 'l', label: 'Note', type: 'long', required: false },
  ],
};
const words = stringsFor('en');

test('answers are read by the questions of the form, and nothing else gets in', () => {
  const { answers, wrong } = readAnswers(
    form,
    { n: ' Mina\r\nBcc: x@y.z ', e: 'Mina@Example.com', t: 'Math', l: 'a\nb', extra: 'no' },
    words,
  );
  assert.deepEqual(wrong, {});
  assert.deepEqual(
    answers.map((a) => [a.id, a.value]),
    [
      ['n', 'Mina Bcc: x@y.z'],
      ['e', 'mina@example.com'],
      ['t', 'Math'],
      ['l', 'a\nb'],
    ],
  );
});

test('what is missing or wrong is said by question', () => {
  const { wrong } = readAnswers(form, { e: 'nope', p: '12', t: 'Physics', l: 'x'.repeat(6000) }, words);
  assert.deepEqual(Object.keys(wrong).sort(), ['e', 'l', 'n', 'p', 't']);
  assert.match(wrong.n, /Name is needed/);
  for (const values of [null, undefined, 'x', [], { n: { $gt: '' }, e: ['a@b.c'] }])
    assert.ok(readAnswers(form, values, words).wrong.n);
});

test('changes to different parts go together, and to the same part they do not', () => {
  const since = [{ touched: ['pg_a.title', 'sk_1'] }];
  assert.deepEqual(overlapOf(['pg_b.title', 'sk_2'], since), []);
  assert.deepEqual(overlapOf(['sk_1'], since), ['sk_1']);
  assert.deepEqual(overlapOf(['pg_a'], since), ['pg_a'], 'removing a page somebody is renaming');
  assert.deepEqual(overlapOf(['pg_a.path'], since), []);
  assert.deepEqual(overlapOf(['menu'], [{ touched: ['*'] }]), ['menu']);
});
