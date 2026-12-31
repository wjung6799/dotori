'use client';

import { useState } from 'react';

/**
 * Two photos of one place with a handle between them. The handle is a real range input, so it works
 * with a finger, a mouse, the arrow keys and a screen reader. Without scripts both photos still show.
 */
export function Compare({ before, after, labels, hint, start, vertical, ratio }) {
  const [at, setAt] = useState(start);
  return (
    <div
      className="s-compare"
      data-vertical={vertical || undefined}
      style={{ '--at': `${at}%`, aspectRatio: ratio }}
    >
      <div className="s-compare-after">{after}</div>
      <div className="s-compare-before">{before}</div>
      <span className="s-compare-label" data-side="before" data-hidden={at < 14 || undefined}>
        {labels[0]}
      </span>
      <span className="s-compare-label" data-side="after" data-hidden={at > 86 || undefined}>
        {labels[1]}
      </span>
      <span aria-hidden className="s-compare-line">
        <span className="s-compare-grip" />
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label={hint}
        aria-valuetext={`${labels[0]} ${at}%`}
        {...(vertical ? { 'aria-orientation': 'vertical' } : {})}
      />
    </div>
  );
}
