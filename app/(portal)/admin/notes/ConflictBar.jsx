'use client';

import { useState } from 'react';
import { blockText, findBlock } from '@/lib/workspace/blocks';

/** Shown when two people changed the same paragraph. Saving waits, and neither text is lost. */
export default function ConflictBar({ conflict, onResolve }) {
  const [busy, setBusy] = useState(false);
  const pick = async (choice) => {
    setBusy(true);
    await onResolve(choice);
    setBusy(false);
  };
  return (
    <section role="alertdialog" aria-label="Two versions of the same text" className="note-conflict">
      <h2>{conflict.who} changed the same text</h2>
      <p>
        Your text is safe on this device and not saved yet. Choose what to keep. The other version stays in
        the history.
      </p>
      <div className="note-conflict-list">
        {conflict.blockIds.slice(0, 20).map((id) => (
          <div key={id} className="note-conflict-pair">
            <Side title="Yours" blocks={conflict.mine} id={id} />
            <Side title={conflict.who} blocks={conflict.theirs} id={id} />
          </div>
        ))}
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => pick('both')}>
          Keep both
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => pick('mine')}>
          Use mine
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => pick('theirs')}>
          Use the other
        </button>
      </div>
    </section>
  );
}

function Side({ title, blocks, id }) {
  const found = findBlock(blocks, id);
  return (
    <div>
      <p className="who">{title}</p>
      <p className={found ? 'text' : 'text none'}>{found ? blockText(found.block) || 'Empty' : 'Deleted'}</p>
    </div>
  );
}
