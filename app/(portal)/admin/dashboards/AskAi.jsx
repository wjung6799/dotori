'use client';

import Link from 'next/link';
import { attempt, toast } from '@/components/workspace/ui';

/** How to get a dashboard, or a change to one, from an AI app: what to say, ready to copy. */
export default function AskAi({ prompt, children }) {
  const copy = () =>
    attempt(async () => {
      await navigator.clipboard.writeText(prompt);
      toast('Copied. Paste it into Claude and add what you want to see.');
    });
  return (
    <div className="ask-ai">
      <p>{children}</p>
      <blockquote>{prompt}</blockquote>
      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={copy}>
          Copy this text
        </button>
        <Link href="/admin/connections" className="btn btn-ghost btn-sm">
          Connect an AI app
        </Link>
      </div>
      <p className="muted small">
        Works with Claude and other AI apps that are connected and may look up school records. What comes back
        is a draft: nobody relies on it until one of you has looked at it here and published it.
      </p>
    </div>
  );
}
