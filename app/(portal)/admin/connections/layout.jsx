import './connections.css';

export const metadata = { title: 'AI connections' };

export default function ConnectionsLayout({ children }) {
  return (
    <div className="ws connections">
      {children}
    </div>
  );
}
