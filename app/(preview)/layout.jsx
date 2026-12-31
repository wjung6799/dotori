import '@/components/website/site.css';
import '@/components/website/editing.css';

// The website as it would look, for the office only: the draft, an earlier version, or a release. The
// same document visitors get, and nothing around it.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Preview', robots: { index: false, follow: false } };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function PreviewLayout({ children }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
