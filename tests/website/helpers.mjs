// A small website to try changes on.
import { applyOperations } from '../../lib/website/draft.js';
import { siteOperations } from '../../lib/website/operations.js';

export const emptyDraft = () => ({
  name: 'Dotori School',
  language: 'en',
  description: 'A small school in Bellevue.',
  theme: {
    accent: '#6b7d57',
    background: '#fff8f0',
    panel: '#fff1df',
    ink: '#3d3327',
    font: 'humanist',
    headings: 'sans',
    corners: 'round',
    header: 'pills',
  },
  logo: null,
  icon: null,
  menu: [],
  footer: { text: '', links: [] },
  pages: [{ id: 'pg_home', path: '/', title: 'Home', seo: {}, blocks: [] }],
  tables: [],
  lists: [],
  forms: [],
  alts: {},
  redirects: [],
  announcement: null,
  organization: null,
});

/** The way every caller does it: checked by the schema first, then applied. */
export const apply = (draft, ...operations) => applyOperations(draft, siteOperations.parse(operations));

export const PHOTO = 'a'.repeat(24);
export const PHOTO_2 = 'b'.repeat(24);
export const PDF = 'c'.repeat(24);
export const files = new Map([
  [
    PHOTO,
    {
      width: 800,
      height: 600,
      sizes: [
        { w: 480, url: '/a-480.webp' },
        { w: 800, url: '/a-800.webp' },
      ],
    },
  ],
  [PHOTO_2, { width: 400, height: 400, sizes: [{ w: 400, url: '/b-400.webp' }] }],
  [PDF, { mime: 'application/pdf', name: 'calendar.pdf', url: '/calendar.pdf' }],
]);

export const teamTable = {
  op: 'table.add',
  key: 'team',
  name: 'Team',
  columns: [
    { name: 'Name', type: 'text' },
    { name: 'Role', type: 'choice', options: ['Teacher', 'Office'] },
    { name: 'Bio', type: 'long' },
    { name: 'Photo', type: 'photo' },
    { name: 'Since', type: 'date' },
    { name: 'Private note', type: 'text' },
    { name: 'Shown', type: 'switch' },
  ],
  rows: [
    {
      key: 'mina',
      cells: {
        Name: 'Mina',
        Role: 'Teacher',
        Bio: 'Reads with children.',
        Photo: PHOTO,
        Since: '2026-09-07',
        'Private note': 'SECRET',
        Shown: true,
      },
    },
    {
      key: 'joon',
      cells: { Name: 'Joon', Role: 'Office', Since: { start: '2025-01-02', end: '2025-03-04' }, Shown: true },
    },
    { key: 'old', off: true, cells: { Name: 'Gone', Role: 'Teacher', Shown: true } },
    { key: 'draft', cells: { Name: 'Not yet', Role: 'Teacher' } },
  ],
};
