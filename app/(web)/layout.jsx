import '@/components/website/site.css';
import { liveSite } from '@/lib/website/server/live';

// The public website that is made in the editor (Admin → Website). A separate root layout with its own
// styles: it shares nothing with app/(site), which serves the pages that are built into the app, or
// with the portal. middleware.js decides which of the two a visitor gets.
export const dynamic = 'force-dynamic';
export const viewport = { width: 'device-width', initialScale: 1 };

export default async function WebLayout({ children }) {
  const live = await liveSite();
  return (
    <html lang={live?.content.language ?? 'en'}>
      {/* Browser extensions put attributes on <body> before React wakes up; ignore that. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
