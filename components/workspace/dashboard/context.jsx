'use client';

import { createContext, useContext } from 'react';

/**
 * What every part of a dashboard shares: { data, marks, say(text), open({ data, rows, field, title }) }.
 * `open` shows the records behind some rows of a query, and is missing where that makes no sense,
 * such as in the preview of an old version.
 */
export const DashContext = createContext(null);
export const useDash = () => useContext(DashContext);

/** The records behind some rows of a query, or behind one number in them. */
export const idsBehind = (query, rows, field) => [
  ...new Set(rows.flatMap((i) => query.own[i]?.[field] ?? query.ids[i] ?? [])),
];
