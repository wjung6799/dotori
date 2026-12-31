import { redirect } from 'next/navigation';

// Requests is a tab of the school office now. Emails and old bookmarks still lead here.
export default function Page() {
  redirect('/admin/office?tab=requests');
}
