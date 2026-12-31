import { listInquiries } from '@/lib/website/server/inquiries';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

export const GET = adminRoute(() => listInquiries());
