'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { OFFICE_TABS } from '../../desk/nav';
import { useDesk } from '../../desk/useDesk';
import Bills from './Bills';
import Messages from './Messages';
import Requests from './Requests';
import Seats from './Seats';
import Sessions from './Sessions';

const PANELS = { requests: Requests, seats: Seats, bills: Bills, sessions: Sessions, messages: Messages };
// What is typed here must not get lost by a look at another tab. The others start fresh each time, so
// a seat given a moment ago is on its bill.
const KEPT = ['requests', 'messages'];

/** Everything that waits for the office, one kind to a tab. */
export default function Office() {
  const { counts } = useDesk();
  const asked = useSearchParams().get('tab');
  const tab = OFFICE_TABS.some((t) => t.key === asked) ? asked : 'requests';
  const [seen, setSeen] = useState([]);
  useEffect(() => setSeen((now) => (now.includes(tab) ? now : [...now, tab])), [tab]);
  // On a phone the tabs do not all fit.
  const list = useRef(null);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);

  const open = (key) =>
    window.history.replaceState(null, '', key === 'requests' ? '/admin/office' : `/admin/office?tab=${key}`);
  const onKeyDown = (e) => {
    const at = OFFICE_TABS.findIndex((t) => t.key === tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: OFFICE_TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + OFFICE_TABS.length) % OFFICE_TABS.length;
    open(OFFICE_TABS[next].key);
    list.current?.children[next]?.focus();
  };
  return (
    <div className="ws office">
      <h1>School office</h1>
      <div
        ref={list}
        role="tablist"
        aria-label="What to work on"
        className="office-tabs"
        onKeyDown={onKeyDown}
      >
        {OFFICE_TABS.map((t) => (
          <button
            key={t.key}
            id={`office-tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={`office-${t.key}`}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => open(t.key)}
          >
            {t.label}
            {counts[t.count] ? ` (${counts[t.count]})` : ''}
          </button>
        ))}
      </div>
      {OFFICE_TABS.filter((t) => t.key === tab || (KEPT.includes(t.key) && seen.includes(t.key))).map((t) => {
        const Panel = PANELS[t.key];
        return (
          <div
            key={t.key}
            id={`office-${t.key}`}
            role="tabpanel"
            aria-labelledby={`office-tab-${t.key}`}
            hidden={t.key !== tab}
          >
            <Panel />
          </div>
        );
      })}
    </div>
  );
}

/** Goes to another tab from inside one. */
export function TabLink({ tab, children }) {
  return (
    <a
      href={`/admin/office?tab=${tab}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        window.history.replaceState(null, '', `/admin/office?tab=${tab}`);
      }}
    >
      {children}
    </a>
  );
}
