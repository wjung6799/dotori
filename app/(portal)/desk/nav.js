// The part of the sidebar's tree that is the same for everyone: the school's screens and the tables of
// the website, in folders. Notes come before it (../admin/notes/NotesTree.jsx).
import { TUTOR_NAV } from './tutorNav.js';

/** Where the tables the website started with belong. The office can rename them; the id stays. */
const TABLES = {
  tb_kl9z9sx08og2: ['programs', '📚'], // Programs
  tb_tdpnhaqf7bos: ['programs', '🌰'], // Placement levels
  tb_hx71jyjk5um3: ['programs', '☀️'], // Summer camp sessions
  tb_sq4cvhr1yyl2: ['programs', '✏️'], // Test dates we prep for
  tb_fao7x5vn7k6n: ['people', '👩‍🏫'], // Team
  tb_yxithfb1nykx: ['people', '📝'], // Blog posts
  tb_56dh1eiikk2u: ['people', '📰'], // Press
  tb_kxeys5xt9568: ['calendar', '🗓'], // Academic calendar
};

export const OFFICE_TABS = [
  { key: 'requests', label: 'Requests', count: 'requests', words: 'placement requests waitlist seats' },
  { key: 'seats', label: 'Seats', words: 'enrollments place a student' },
  { key: 'bills', label: 'Bills', count: 'bills', words: 'invoices payments' },
  { key: 'sessions', label: 'Sessions', words: 'session credits packs' },
  { key: 'messages', label: 'Messages', count: 'messages', words: 'family questions' },
];

/**
 * [{ key, name, icon, items: [{ href, name, icon, words, count }] }]. `words` are other names the search
 * finds a screen by, `count` how much is waiting there. A folder with one table in it is that table.
 */
export function foldersFor({ tables = [], dashboards = [], counts = {}, teaches = false } = {}) {
  const placed = tables.map((t) => {
    const [folder, icon] = TABLES[t.id] ?? ['more', '📋'];
    return { folder, item: { href: `/admin/tables/${t.id}`, name: t.name, icon, words: 'table website' } };
  });
  const inFolder = (key) => placed.filter((p) => p.folder === key).map((p) => p.item);
  const waiting = (counts.requests ?? 0) + (counts.bills ?? 0) + (counts.messages ?? 0);
  return [
    {
      key: 'programs',
      name: 'Programs & classes',
      icon: '📚',
      items: [
        ...inFolder('programs'),
        {
          href: '/admin/classes',
          name: 'Classes',
          icon: '🗓',
          words: 'class catalog timetable roster registration',
        },
        {
          href: '/admin/booking',
          name: 'Tutors & availability',
          icon: '🔁',
          words: 'weekly sessions booking',
        },
      ],
    },
    { key: 'people', name: 'People & news', icon: '👩‍🏫', items: inFolder('people') },
    { key: 'calendar', name: 'Academic calendar', icon: '🗓', items: inFolder('calendar'), flat: true },
    {
      key: 'inquiries',
      name: 'Inquiries',
      icon: '📥',
      items: [
        {
          href: '/admin/inquiries',
          name: 'Website inquiries',
          icon: '📥',
          count: counts.inquiries,
          words: 'contact form',
        },
        { href: '/admin/waitlist', name: '1:1 waitlist', icon: '⏳' },
        { href: '/admin/surveys', name: 'Enrollment forms', icon: '📝', words: 'survey' },
      ],
    },
    {
      key: 'office',
      name: 'Office',
      icon: '🏫',
      items: [
        { href: '/admin/office', name: 'School office', icon: '🗂', count: waiting },
        {
          href: '/admin',
          name: 'Families & records',
          icon: '📇',
          words: 'students enrollments reports shop orders',
        },
        { href: '/admin/rates', name: 'Tutor rates', icon: '🏷', words: 'prices packages' },
      ],
    },
    { key: 'more', name: 'More tables', icon: '📋', items: inFolder('more') },
    {
      key: 'dashboards',
      name: 'Dashboards',
      icon: '📊',
      href: '/admin/dashboards',
      items: dashboards.map((d) => ({ href: `/admin/dashboards/${d.id}`, name: d.name, icon: '📈' })),
    },
    {
      key: 'teaching',
      name: 'My teaching',
      icon: '🍎',
      items: teaches
        ? TUTOR_NAV.flatMap((g) => g.links).map((l) => ({ href: l.href, name: l.label, icon: l.icon }))
        : [],
    },
  ].filter((f) => f.items.length || f.href);
}

/** Screens outside the tree. */
export const OTHERS = [
  { href: '/admin/notes', name: 'All notes', icon: '📒', words: 'templates' },
  { href: '/admin/website', name: 'Website', icon: '🌐', words: 'homepage pages publish design popup menu' },
  { href: '/admin/connections', name: 'AI connections', icon: '🔌', words: 'chatgpt claude mcp' },
];

const holds = (href, path) =>
  path === href || (href !== '/admin' && href !== '/tutor' && path.startsWith(`${href}/`));

/** The way to an address: { folder, item }, for the line at the top and for what is lit in the tree. */
export function placeOf(folders, path) {
  for (const folder of folders) {
    const item = folder.items.find((i) => holds(i.href, path));
    if (item) return { folder, item };
  }
  for (const folder of folders) if (folder.href && holds(folder.href, path)) return { folder, item: null };
  const item = OTHERS.find((i) => holds(i.href, path));
  return { folder: null, item: item ?? null };
}
