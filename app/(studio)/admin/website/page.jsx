import { getWebsite } from '@/lib/website/server/website';
import { getAdminUser } from '@/lib/auth-helpers';
import Studio from './Studio';

export default async function WebsitePage({ searchParams }) {
  // The layout sends everyone else away, but a page renders beside it, not after it.
  if (!(await getAdminUser())) return null;
  const site = await getWebsite();
  // A table in the sidebar of the console links to the lists that show it.
  const { list } = await searchParams;
  const start = site.draft.lists.some((l) => l.id === list) ? { kind: 'list', id: list } : undefined;
  return <Studio initial={JSON.parse(JSON.stringify(site))} start={start} />;
}
