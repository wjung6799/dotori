'use client';

import { createContext, useContext } from 'react';
import { SidebarIcon } from '@/components/workspace/icons';

/** What the console's frame shares with the pages in it. See ./DeskShell.jsx. */
export const DeskContext = createContext(null);
export const useDesk = () => useContext(DeskContext);

/** Brings the sidebar back. On a wide screen it only shows while the sidebar is away. */
export function ShowSidebar() {
  const { toggleSide } = useDesk();
  return (
    <button
      type="button"
      className="icon-btn show-side"
      aria-label="Show the sidebar"
      title="Show the sidebar"
      onClick={toggleSide}
    >
      <SidebarIcon />
    </button>
  );
}
