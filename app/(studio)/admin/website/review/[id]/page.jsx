import { redirect } from 'next/navigation';
import { reviewRelease } from '@/lib/website/server/publish';
import { getAdminUser } from '@/lib/auth-helpers';
import Review from '../../Review';

export const metadata = { title: 'Review the website' };

export default async function ReviewPage({ params }) {
  if (!(await getAdminUser())) return null;
  const review = await reviewRelease((await params).id).catch(() => null);
  // Dropped, or replaced by a newer request.
  if (!review) redirect('/admin/website');
  return <Review initial={JSON.parse(JSON.stringify(review))} />;
}
