import '@/components/workspace/workspace.css';
import './connections.css';
import { Toaster } from '@/components/workspace/ui';

export const metadata = { title: 'AI connections' };

export default function ConnectionsLayout({ children }) {
  return (
    <div className="ws connections">
      {children}
      <Toaster />
    </div>
  );
}
