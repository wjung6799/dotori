// The editor and the dashboards in it load after the page, but not their styles: while React waits
// for a stylesheet it holds back what it wanted to show, and letters typed into the note's name
// meanwhile would be lost.
import '@blocknote/core/style.css';
import '@blocknote/mantine/style.css';
import '@/components/workspace/dashboard/dashboard.css';
import './notes.css';
import { redirect } from 'next/navigation';
import { getAdminUser } from '@/lib/auth-helpers';
import NotesFrame from './NotesFrame';

export const metadata = { title: 'Notes' };

export default async function NotesLayout({ children }) {
  if (!(await getAdminUser())) redirect('/login?callbackUrl=/admin/notes');
  return <NotesFrame>{children}</NotesFrame>;
}
