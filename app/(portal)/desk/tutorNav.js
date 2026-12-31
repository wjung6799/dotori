// Instructors get the same console shape as everyone else. Their pages used to
// live on the marketing site behind a tab bar, which meant the one role that
// works in the system every day was the one without a dashboard.
//
// Some staff also teach: an admin whose account is linked to a Tutor profile gets
// the same pages as a folder in the sidebar of the staff console (./nav.js).
export const TUTOR_NAV = [
  {
    section: null,
    links: [
      { href: '/tutor', label: 'Overview', icon: '◎', exact: true },
      { href: '/tutor/availability', label: 'My availability', icon: '🗓' },
      { href: '/tutor/bookings', label: 'My bookings', icon: '📋' },
    ],
  },
  {
    section: 'Students',
    links: [
      { href: '/tutor/feedback', label: 'Feedback', icon: '💬' },
      { href: '/tutor/placement', label: 'Class placement', icon: '📥' },
    ],
  },
  {
    section: 'Money',
    links: [
      { href: '/tutor/credits', label: 'Session tokens', icon: '🎟' },
      { href: '/tutor/rates', label: 'My rates', icon: '🏷' },
    ],
  },
];
