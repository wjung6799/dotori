import LiteracyClient from './LiteracyClient';
import { getPublicSchedule } from '@/lib/publicSchedule';

// Rendered on every request: the weekly timetable follows the class catalog,
// and an admin's change should show on the next page load. The site is low
// traffic, so freshness is worth more than a cached page.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'English Literacy Program in Bellevue | Dotori School',
  description:
    'Every student starts with a placement assessment and is placed by demonstrated literacy into four levels: Acorn, Sprout, Sapling, and Oak. Core Literacy, Book Club, Vocabulary Builders, and a publishing Writer’s Workshop, in small groups in Bellevue.',
};

// The English Literacy program: diagnostic-based placement, four leveled
// courses, and the weekly schedule. Copy (EN + KO) lives in LiteracyClient.
// The timetable is either the built-in Fall 2026 sheet ('legacy') or the term
// the office chose in the class catalog; see lib/publicSchedule.js.
export default async function ProgramsPage() {
  const schedule = await getPublicSchedule();
  return <LiteracyClient schedule={schedule} />;
}
