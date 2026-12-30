'use client';

import { useState } from 'react';
import { api } from '@/components/workspace/api';
import AccessChoices from '../AccessChoices';

export default function Authorize({ app, me, params }) {
  const [access, setAccess] = useState({ write: true, school: false });
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState('');
  const answer = async (allow) => {
    setBusy(allow ? 'connect' : 'cancel');
    setProblem('');
    try {
      const { redirect } = await api('connections/authorize', {
        method: 'POST',
        body: { params, allow, access },
      });
      window.location.assign(redirect);
    } catch (error) {
      setProblem(error.message);
      setBusy(null);
    }
  };
  return (
    <div className="consent card">
      <h1>Connect {app.name} to Dotori?</h1>
      <p className="muted">
        {app.place === 'this computer'
          ? 'An app on this computer is asking.'
          : `You will go back to ${app.place} afterwards.`}{' '}
        It will work as {me.name} ({me.email}).
      </p>
      <AccessChoices access={access} onChange={setAccess} />
      {problem ? <div className="notice err">{problem}</div> : null}
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(busy)}
          onClick={() => answer(true)}
        >
          {busy === 'connect' ? 'Connecting…' : 'Connect'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={Boolean(busy)}
          onClick={() => answer(false)}
        >
          Cancel
        </button>
      </div>
      <p className="small muted mb0">
        Did not start this yourself just now? Press Cancel. You can disconnect it at any time under AI
        connections.
      </p>
    </div>
  );
}
