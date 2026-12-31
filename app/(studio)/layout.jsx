import '@/app/(portal)/portal.css';
import '@/components/workspace/workspace.css';
import '@/app/(portal)/desk/desk.css';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './studio.css';
import { redirect } from 'next/navigation';
import { Toaster } from '@/components/workspace/ui';
import { getAdminUser } from '@/lib/auth-helpers';

// The editor of the public website takes the whole screen, so it has a root layout of its own instead
// of the sidebar of app/(portal). It uses the same colors and parts.
export const dynamic = 'force-dynamic';
export const metadata = {
  title: { default: 'Website | Dotori Portal', template: '%s | Dotori Portal' },
  icons: { icon: '/assets/images/logo.png' },
  robots: { index: false, follow: false },
};

export default async function StudioLayout({ children }) {
  if (!(await getAdminUser())) redirect('/login?callbackUrl=/admin/website');
  return (
    <html lang="en">
      <body className="desk" suppressHydrationWarning>
        <div className="ws studio-root">
          {children}
          <Toaster />
        </div>
      </body>
    </html>
  );
}
