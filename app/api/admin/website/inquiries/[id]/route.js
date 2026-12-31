import { deleteInquiry, markInquiry } from '@/lib/website/server/inquiries';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const PATCH = adminRoute(async ({ actor, params, body }) =>
  markInquiry(actor, params.id, (await body()).done),
);

export const DELETE = adminRoute(({ params }) => deleteInquiry(params.id));
