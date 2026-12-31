import '@/app/(studio)/studio.css';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth-helpers';
import { getWebsite } from '@/lib/website/server/website';
import TablePage from './TablePage';

export const metadata = { title: 'Table' };

/** A table of the website (programs, team, calendar…), as a page of the console. */
export default async function Page({ params }) {
  const { id } = await params;
  if (!(await getAdminUser())) redirect(`/login?callbackUrl=/admin/tables/${encodeURIComponent(id)}`);
  const site = await getWebsite();
  return <TablePage key={id} id={id} initial={JSON.parse(JSON.stringify(site))} />;
}
