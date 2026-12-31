'use client';

import { useEffect } from 'react';

export default function NotesFrame({ children }) {
  // The editor is the largest part of these screens. Fetched early, it is there when a note opens.
  useEffect(() => void import('./Editor').catch(() => {}), []);
  return <div className="ws notes">{children}</div>;
}
