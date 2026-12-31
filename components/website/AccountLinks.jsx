'use client';

import { signOut } from 'next-auth/react';

const HOME = {
  admin: { href: '/admin/classes', label: 'toAdmin' },
  tutor: { href: '/tutor', label: 'toDashboard' },
  family: { href: '/dashboard', label: 'toDashboard' },
};

/** The way to the family, teacher and office pages, which are not part of the website. */
export function AccountLinks({ role, words }) {
  if (!role)
    return (
      <li>
        <a href="/login" data-strong="true">
          {words.logIn}
        </a>
      </li>
    );
  const home = HOME[role] ?? HOME.family;
  return (
    <>
      <li>
        <a href={home.href} data-strong="true">
          {words[home.label]}
        </a>
      </li>
      <li>
        <button type="button" onClick={() => signOut({ callbackUrl: '/' })}>
          {words.signOut}
        </button>
      </li>
    </>
  );
}
