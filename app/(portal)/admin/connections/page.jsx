import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth-helpers';
import { mcpUrl, originOf } from '@/lib/workspace/oauth';
import Connections from './Connections';

export default async function ConnectionsPage() {
  if (!(await getAdminUser())) redirect('/login?callbackUrl=/admin/connections');
  return <Connections url={mcpUrl(originOf(await headers()))} />;
}
