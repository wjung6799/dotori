import { viewDashboard } from '@/lib/workspace/dashboards';
import { invalid } from '@/lib/workspace/errors';
import { adminRoute } from '@/lib/workspace/http';

export const dynamic = 'force-dynamic';

// GET ?show=live|draft|<version id>&set={"term":"Fall 2026"}: how it is laid out, and the numbers
// with its controls set like that.
export const GET = adminRoute(({ params, query }) => {
  let given;
  try {
    given = JSON.parse(query.get('set') || '{}');
  } catch {
    throw invalid('These filters are not readable.');
  }
  return viewDashboard(params.id, { show: query.get('show') || 'live', given: given ?? {} });
});
