'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ago, api } from '@/components/workspace/api';
import { Check, Copy } from '@/components/workspace/icons';
import { attempt, cx, Dialog, toast } from '@/components/workspace/ui';
import AccessChoices, { AccessPills } from './AccessChoices';

export function CopyBox({ text, label }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="copy-box">
      <code>{text}</code>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label={`Copy ${label}`}
        onClick={() =>
          attempt(async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          })
        }
      >
        {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

const WAYS = [
  ['chatgpt', 'ChatGPT'],
  ['claude', 'Claude app'],
  ['code', 'Claude Code'],
  ['key', 'Something else'],
];

function HowTo({ url, onMakeKey }) {
  const [way, setWay] = useState('chatgpt');
  return (
    <section className="card">
      <div className="card-head">
        <h2>Connect an AI app</h2>
      </div>
      <div className="ways" role="tablist" aria-label="Which app">
        {WAYS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`way-${id}`}
            aria-selected={way === id}
            aria-controls="way-panel"
            className={cx(way === id && 'on')}
            onClick={() => setWay(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="way-panel" aria-labelledby={`way-${way}`}>
        {way === 'chatgpt' ? (
          <>
            <ol className="steps">
              <li>
                In ChatGPT on the web, open{' '}
                <a href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer">
                  Plugins
                </a>
                , press the plus, and choose <strong>Add custom MCP server</strong>.
              </li>
              <li>
                Name it Dotori, choose <strong>OAuth</strong>, and paste this as the Server URL:
                <CopyBox text={url} label="the address" />
              </li>
              <li>
                Choose <strong>Create as a plugin</strong> and connect. This site opens, and you choose what
                ChatGPT may do.
              </li>
              <li>
                In a new chat type <code>@</code>, pick Dotori, and say what you want. ChatGPT asks before it
                changes something.
              </li>
            </ol>
            <p className="muted small">
              If you do not see <strong>Add custom MCP server</strong>, your ChatGPT plan or workspace does
              not offer it. In a Business workspace an owner or admin has to add it.
            </p>
          </>
        ) : way === 'claude' ? (
          <ol className="steps">
            <li>
              In Claude, on the web or in the desktop app, open <strong>Settings</strong>, then{' '}
              <strong>Connectors</strong>, and choose <strong>Add custom connector</strong>.
            </li>
            <li>
              Name it Dotori and paste this address:
              <CopyBox text={url} label="the address" />
            </li>
            <li>Press Connect. This site opens, and you choose what Claude may do.</li>
          </ol>
        ) : way === 'code' ? (
          <ol className="steps">
            <li>
              Run this in a terminal:
              <CopyBox text={`claude mcp add --transport http dotori ${url}`} label="the command" />
            </li>
            <li>
              Start Claude Code, type <code>/mcp</code>, pick <strong>dotori</strong> and sign in. This site
              opens, and you choose what it may do.
            </li>
          </ol>
        ) : (
          <ol className="steps">
            <li>
              Make an access key for an app that cannot sign in here by itself.
              <div>
                <button type="button" className="btn btn-primary btn-sm" onClick={onMakeKey}>
                  Make a key
                </button>
              </div>
            </li>
            <li>
              In the app, use this address, with the key in the header <code>Authorization: Bearer …</code>
              <CopyBox text={url} label="the address" />
            </li>
          </ol>
        )}
      </div>
    </section>
  );
}

const STOPPED = {
  expired: 'Signed out after a long time. Connect it again to use it.',
  password: "Stopped when its owner's password was reset. Connect it again to use it.",
  not_office: 'Stopped, because its owner no longer has an office account.',
  no_account: 'Stopped, because its owner no longer has an account.',
};

const placeOf = (c) =>
  c.kind === 'key'
    ? `Access key ending in ${c.keyEnd}`
    : c.returnsTo === 'this computer'
      ? 'App on a computer'
      : c.returnsTo;
const day = (value) =>
  new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function Connection({ connection: c, onChange, onActivity, onDisconnect }) {
  return (
    <li className={cx('connection', c.stopped && 'stopped')}>
      <div className="who">
        <strong>{c.name}</strong>
        <span className="muted small">
          {placeOf(c)} · {c.mine ? 'yours' : c.owner} ·{' '}
          {c.lastUsedAt ? `last used ${ago(c.lastUsedAt)}` : 'not used yet'}
          {c.kind === 'key' && !c.stopped ? ` · works until ${day(c.expiresAt)}` : ''}
        </span>
        {c.stopped ? (
          <span className="small stopped-why">{STOPPED[c.stopped]}</span>
        ) : (
          <AccessPills access={c.access} />
        )}
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onActivity}>
          Activity
        </button>
        {c.mine && !c.stopped ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onChange}>
            Change
          </button>
        ) : null}
        <button type="button" className="btn danger btn-sm" onClick={onDisconnect}>
          {c.stopped ? 'Remove' : 'Disconnect'}
        </button>
      </div>
    </li>
  );
}

function KeyDialog({ url, onClose, onMade }) {
  const [name, setName] = useState('');
  const [access, setAccess] = useState({ write: true, school: false });
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const make = async (e) => {
    e.preventDefault();
    setBusy(true);
    const result = await attempt(() => api('connections', { method: 'POST', body: { name, access } }));
    setBusy(false);
    if (!result) return;
    setMade(result.key);
    onMade();
  };
  return (
    <Dialog open onClose={onClose} title={made ? 'Your access key' : 'Make an access key'}>
      {made ? (
        <>
          <p className="mt0">
            Copy it now. It is shown only this once. Anyone who has it can do what you just allowed, so keep
            it like a password.
          </p>
          <CopyBox text={made} label="the key" />
          <p className="small muted">For Claude Code, this command adds the connection with the key in it:</p>
          <CopyBox
            text={`claude mcp add --transport http dotori ${url} --header "Authorization: Bearer ${made}"`}
            label="the command"
          />
          <div className="dialog-end">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              I have copied it
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={make}>
          <div className="field">
            <label htmlFor="key-name">What will use it?</label>
            <input
              id="key-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Front desk computer"
              maxLength={60}
              autoFocus
              required
            />
          </div>
          <AccessChoices access={access} onChange={setAccess} />
          <div className="dialog-end">
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
              {busy ? 'Making…' : 'Make the key'}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function ChangeDialog({ connection, onClose, onSaved }) {
  const [access, setAccess] = useState(connection.access);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await attempt(() =>
      api(`connections/${connection.id}`, { method: 'PATCH', body: { access } }),
    );
    setBusy(false);
    if (!ok) return;
    toast('Saved. It applies from the next request.');
    onSaved();
  };
  return (
    <Dialog open onClose={onClose} title={connection.name}>
      <form onSubmit={save}>
        <AccessChoices access={access} onChange={setAccess} />
        <div className="dialog-end">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const KIND = { read: ['mute', 'Read'], write: ['info', 'Wrote'], school: ['warn', 'Records'] };

function ActivityDialog({ connection, onClose }) {
  const [entries, setEntries] = useState(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    api(`connections/${connection.id}/activity`)
      .then((r) => setEntries(r.activity))
      .catch((error) => setProblem(error.message));
  }, [connection.id]);
  return (
    <Dialog open onClose={onClose} title={`What ${connection.name} did`} size="lg">
      {problem ? (
        <div className="notice err">{problem}</div>
      ) : !entries ? (
        <p className="muted">Loading…</p>
      ) : !entries.length ? (
        <div className="empty">
          <p>Nothing yet.</p>
        </div>
      ) : (
        <ul className="activity">
          {entries.map((a) => (
            <li key={a.id}>
              <span className={cx('pill', a.ok ? KIND[a.kind][0] : 'err')}>
                {a.ok ? KIND[a.kind][1] : 'Refused'}
              </span>
              <span className="what">
                {a.link ? <Link href={new URL(a.link).pathname}>{a.summary}</Link> : a.summary}
              </span>
              <time className="muted small" dateTime={a.at} title={new Date(a.at).toLocaleString('en-US')}>
                {ago(a.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
      <p className="small muted">The last 60 entries. They are kept for half a year.</p>
    </Dialog>
  );
}

function DisconnectDialog({ connection: c, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const stop = async () => {
    setBusy(true);
    const ok = await attempt(() => api(`connections/${c.id}`, { method: 'DELETE' }));
    setBusy(false);
    if (!ok) return;
    toast(`${c.name} can no longer get in.`);
    onDone();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={`Disconnect ${c.name}?`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn danger sure" onClick={stop} disabled={busy}>
            {busy ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </>
      }
    >
      <p className="mt0 mb0">
        It loses access right away{c.mine ? '' : `. ${c.owner} connected it`}. The notes it wrote stay. To use
        it again it has to be connected again.
      </p>
    </Dialog>
  );
}

export default function Connections({ url }) {
  const [list, setList] = useState(null);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(null); // { what, connection }

  const reload = useCallback(async () => {
    try {
      const { connections } = await api('connections');
      setList(connections);
      setProblem('');
    } catch (error) {
      setProblem(error.message);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  // Someone who just connected an app in another tab expects to find it here.
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  const close = () => setOpen(null);
  const done = () => {
    close();
    reload();
  };
  return (
    <>
      <div className="page-head">
        <div>
          <h1>AI connections</h1>
          <p className="lede">
            Let ChatGPT or Claude work with your notes, dashboards and website, and look up school records if
            you allow it.
          </p>
        </div>
      </div>
      <HowTo url={url} onMakeKey={() => setOpen({ what: 'key' })} />
      <section className="card">
        <div className="card-head">
          <h2>Connected</h2>
        </div>
        {problem ? (
          <div className="notice err">{problem}</div>
        ) : !list ? (
          <p className="muted mb0">Loading…</p>
        ) : !list.length ? (
          <div className="empty">
            <p>No AI app is connected.</p>
          </div>
        ) : (
          <ul className="connection-list">
            {list.map((c) => (
              <Connection
                key={c.id}
                connection={c}
                onChange={() => setOpen({ what: 'change', connection: c })}
                onActivity={() => setOpen({ what: 'activity', connection: c })}
                onDisconnect={() => setOpen({ what: 'disconnect', connection: c })}
              />
            ))}
          </ul>
        )}
      </section>
      {open?.what === 'key' ? <KeyDialog url={url} onClose={close} onMade={reload} /> : null}
      {open?.what === 'change' ? (
        <ChangeDialog connection={open.connection} onClose={close} onSaved={done} />
      ) : null}
      {open?.what === 'activity' ? <ActivityDialog connection={open.connection} onClose={close} /> : null}
      {open?.what === 'disconnect' ? (
        <DisconnectDialog connection={open.connection} onClose={close} onDone={done} />
      ) : null}
    </>
  );
}
