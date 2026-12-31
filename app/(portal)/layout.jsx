import './portal.css';
import '@/components/workspace/workspace.css';
import './desk/desk.css';
import { auth } from '@/auth';
import Providers from '@/components/Providers';
import dbConnect from '@/lib/db';
import Booking from '@/lib/models/Booking';
import SessionCredit from '@/lib/models/SessionCredit';
import User from '@/lib/models/User';
import { getAdminUser } from '@/lib/auth-helpers';
import { getDesk } from '@/lib/workspace/desk';
import DeskShell from './desk/DeskShell';
import PortalShell from './PortalShell';

// Whether a family books sessions with credits at all: they hold a credit they can still
// spend, or have a session booked they may need to move or cancel. Families who
// only take group classes never see the booking page in their menu.
async function booksSessions(signedInId) {
  if (!signedInId) return false;
  try {
    await dbConnect();
    // A second parent's login books on the family's account.
    const me = await User.findById(signedInId).select('familyId').lean();
    const userId = me?.familyId || signedInId;
    const now = new Date();
    const [credit, booking] = await Promise.all([
      SessionCredit.exists({
        userId,
        remainingSessions: { $gt: 0 },
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      }),
      Booking.exists({ userId, status: 'scheduled', startAt: { $gte: now } }),
    ]);
    return Boolean(credit || booking);
  } catch (err) {
    // A database hiccup must not take the menu item from someone who needs it.
    console.error('Portal menu: could not check session credits', err);
    return true;
  }
}

// What the sidebar of the staff console lists. It asks for it again by itself.
async function deskOf() {
  try {
    const admin = await getAdminUser();
    return admin && (await getDesk({ userId: admin._id }));
  } catch (err) {
    console.error('Staff console: could not list what is in the sidebar', err);
    return null;
  }
}

// Root layout for the family portal. This is a SEPARATE root layout from
// app/(site)/layout.jsx — its own <html>/<body> and its own stylesheet — so the
// portal shares no chrome and no css with the marketing site. That separation is
// deliberate: the site sells, the portal operates.
export const metadata = {
  title: {
    default: 'Dotori Portal',
    template: '%s | Dotori Portal',
  },
  description: 'Dotori School family portal.',
  icons: { icon: '/assets/images/logo.png' },
  // Nothing behind the login belongs in an index.
  robots: { index: false, follow: false },
};

export default async function PortalLayout({ children }) {
  const session = await auth();
  const user = session?.user ?? null;
  const isOffice = user?.role === 'admin';
  const canBook = user?.role === 'family' ? await booksSessions(user.id) : false;

  return (
    <html lang="en">
      {/* suppressHydrationWarning: browser extensions inject attributes into
          <body> before React hydrates; ignore that mismatch. */}
      <body className={isOffice ? 'desk' : undefined} suppressHydrationWarning>
        <Providers>
          {isOffice ? (
            <DeskShell
              me={{ id: String(user.id), name: user.name || user.email }}
              email={user.email}
              initial={await deskOf()}
            >
              {children}
            </DeskShell>
          ) : (
            <PortalShell user={user} canBook={canBook}>
              {children}
            </PortalShell>
          )}
        </Providers>
      </body>
    </html>
  );
}
