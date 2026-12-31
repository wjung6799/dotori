import { getWebsite } from '@/lib/website/server/website';
import { getAdminUser } from '@/lib/auth-helpers';
import Studio from './Studio';

export default async function WebsitePage() {
  // The layout sends everyone else away, but a page renders beside it, not after it.
  if (!(await getAdminUser())) return null;
  const site = await getWebsite();
  return <Studio initial={JSON.parse(JSON.stringify(site))} />;
}
