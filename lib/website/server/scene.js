// Everything a page needs besides the website itself: what comes live from the console, and who is
// looking.
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import { getGoogleReviews } from '@/lib/googleReviews';
import Tutor from '@/lib/models/Tutor';
import { getPublicSchedule } from '@/lib/publicSchedule';

/** Whose open times are on the free diagnostic, as on the page before. */
async function diagnosticTutor() {
  try {
    await dbConnect();
    const tutor = await Tutor.findOne({ name: /yesol/i, active: true }).select('_id').lean();
    return tutor ? String(tutor._id) : null;
  } catch (error) {
    console.error('Website: the tutor for diagnostics could not be looked up', error?.message || error);
    return null;
  }
}

/** Only what the sections of this page show is asked for. */
export async function liveParts(blocks) {
  const has = (type) => blocks.some((b) => b.type === type);
  const [schedule, reviews, tutorId] = await Promise.all([
    has('timetable') ? getPublicSchedule() : null,
    has('reviews') ? getGoogleReviews() : null,
    has('booking') ? diagnosticTutor() : null,
  ]);
  return { schedule, reviews, tutorId };
}

/** 'admin', 'tutor', 'family', or null for a visitor. */
export async function currentRole() {
  const names = (await cookies()).getAll().map((c) => c.name);
  if (!names.some((name) => name.includes('session-token'))) return null;
  try {
    const session = await auth();
    return session?.user ? (session.user.role ?? 'family') : null;
  } catch {
    return null;
  }
}

/** The address of a page from the parts Next gives, as it was written: /견적, not /%EA%B2%AC. */
export function toPath(parts) {
  try {
    return `/${(parts ?? []).map(decodeURIComponent).join('/')}`;
  } catch {
    return '/';
  }
}
