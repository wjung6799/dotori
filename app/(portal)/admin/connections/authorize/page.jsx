import { headers } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth-helpers';
import { nameOf } from '@/lib/workspace/http';
import { originOf, readRequest } from '@/lib/workspace/oauth';
import Authorize from './Authorize';

export const metadata = { title: 'Connect an AI app' };

// Where an AI app sends a person's browser to ask for access. See lib/workspace/oauth.js.
export default async function AuthorizePage({ searchParams }) {
  const params = Object.fromEntries(
    Object.entries(await searchParams).filter(([, value]) => typeof value === 'string'),
  );
  const user = await getAdminUser();
  if (!user)
    redirect(
      `/login?callbackUrl=${encodeURIComponent(`/admin/connections/authorize?${new URLSearchParams(params)}`)}`,
    );
  const { request, refuse, problem } = readRequest(params, originOf(await headers()));
  if (refuse) redirect(refuse);
  if (problem)
    return (
      <div className="consent card">
        <h1>This link does not work</h1>
        <p>{problem}</p>
        <Link className="btn btn-ghost" href="/admin/connections">
          AI connections
        </Link>
      </div>
    );
  return (
    <Authorize
      app={{ name: request.name, place: request.place }}
      me={{ name: nameOf(user), email: user.email }}
      params={params}
    />
  );
}
