// The editor and the dashboards in it load after the page, but not their styles: while React waits
// for a stylesheet it holds back what it wanted to show, and letters typed into the note's name
// meanwhile would be lost.
import '@blocknote/core/style.css';
import '@blocknote/mantine/style.css';
import '@/components/workspace/workspace.css';
import '@/components/workspace/dashboard/dashboard.css';
import './notes.css';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth-helpers';
import { nameOf } from '@/lib/workspace/http';
import NotesShell from './NotesShell';

export const metadata = { title: 'Notes' };

export default async function NotesLayout({ children }) {
  const user = await getAdminUser();
  if (!user) redirect('/login?callbackUrl=/admin/notes');
  return <NotesShell me={{ id: String(user._id), name: nameOf(user) }}>{children}</NotesShell>;
}
