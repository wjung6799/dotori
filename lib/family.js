import User from '@/lib/models/User';

// A family can have more than one parent login. The family's own account holds
// everything: its students, seats, bills, credits, bookings, reports and
// feedback. A second parent's login points at it with `familyId` and owns
// nothing itself, so every family-scoped read and write goes through the id
// below, and every email to the family goes to all of its logins.

// The id the family's records are filed under, for whoever is signed in.
export function familyIdOf(user) {
  return user?.familyId || user?._id || null;
}

// The family account itself, which is where the students list lives. For the
// family's own login this is the user it was given.
export async function familyAccountOf(user) {
  if (!user?.familyId) return user;
  return (await User.findById(user.familyId).select('-passwordHash')) || user;
}

const displayName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.name || '';

// Who an email to this family goes to: the family account first, then each
// linked parent. One message addressed to all of them, greeting each by name.
// `emails` is empty when nobody on the family has an address.
export async function familyRecipients(familyId) {
  if (!familyId) return { owner: null, emails: [], greeting: 'there' };
  const [owner, others] = await Promise.all([
    User.findById(familyId).select('email firstName lastName name').lean(),
    User.find({ familyId }).select('email firstName lastName name').sort({ createdAt: 1 }).lean(),
  ]);
  const people = [owner, ...others].filter((u) => u?.email);
  const seen = new Set();
  const unique = people.filter((u) => {
    const key = u.email.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const names = unique.map(displayName).filter(Boolean);
  return {
    owner,
    emails: unique.map((u) => u.email),
    greeting: names.length ? names.join(' and ') : 'there',
  };
}
