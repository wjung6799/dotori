// What an AI app may do, in the words a person decides by. Used when connecting and when changing.
export default function AccessChoices({ access, onChange }) {
  const set = (name) => (e) => onChange({ ...access, [name]: e.target.checked });
  return (
    <fieldset className="access">
      <legend className="flabel">What it may do</legend>
      <label>
        <input type="checkbox" checked disabled readOnly />
        <span>
          <strong>Read notes, dashboards and the website</strong>
          <small>Always included.</small>
        </span>
      </label>
      <label>
        <input type="checkbox" checked={access.write} onChange={set('write')} />
        <span>
          <strong>Write notes, and draft dashboards and website changes</strong>
          <small>
            Every change to a note can be undone. What it does to a dashboard or the website stays a draft
            until one of you publishes it.
          </small>
        </span>
      </label>
      <label>
        <input type="checkbox" checked={access.school} onChange={set('school')} />
        <span>
          <strong>Look up school records</strong>
          <small>
            Families, students, classes, bookings and invoices, with names, emails and phone numbers. It can
            never change them. What it looks up is sent to the company behind the AI app.
          </small>
        </span>
      </label>
    </fieldset>
  );
}

export function AccessPills({ access }) {
  return (
    <span className="pills">
      <span className="pill mute">Reads notes</span>
      {access.write ? <span className="pill info">Writes notes</span> : null}
      {access.school ? <span className="pill warn">Looks up school records</span> : null}
    </span>
  );
}
