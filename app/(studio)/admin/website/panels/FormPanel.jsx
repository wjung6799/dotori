'use client';

import { ANSWERS, FORM_KINDS, NEEDED_ANSWERS } from '@/lib/website/model';
import { AddButton, Heading, LongInput, Moves, Row, Select, swapped, SwitchRow, TextInput } from '../fields';
import { useSite } from '../useSite';
import { Remove } from './PagePanel';

const TYPES = {
  text: 'Short text',
  long: 'Long text',
  email: 'Email',
  phone: 'Phone',
  number: 'Number',
  date: 'Date',
  choice: 'One option',
  choices: 'Several options',
  consent: 'Consent',
};
const AFTER = {
  message: 'Sends an email to the office. Answering it answers the family.',
  waitlist: 'Puts the student on the 1:1 waitlist, which has its own page in the console.',
  diagnostic: 'Sends an email to the office, and a confirmation to the parent.',
};
const chooses = (type) => type === 'choice' || type === 'choices';

export default function FormPanel({ id }) {
  const { site, change, show } = useSite();
  const form = site.draft.forms.find((f) => f.id === id);
  if (!form) return <p className="st-help">This form is gone.</p>;
  const update = (patch) => void change([{ op: 'form.update', formId: id, ...patch }]);
  // The questions are saved whole, as they stand when the turn of this change comes.
  const reshape = (edit) =>
    void change(({ draft }) => {
      const now = draft.forms.find((f) => f.id === id);
      return now ? [{ op: 'form.update', formId: id, fields: edit(now.fields) }] : [];
    });
  const set = (field, patch) => reshape((now) => now.map((f) => (f.id === field ? { ...f, ...patch } : f)));
  const needed = NEEDED_ANSWERS[form.kind];
  return (
    <div className="st-stack loose">
      <TextInput label="Name" value={form.name} onChange={(name) => name.trim() && update({ name })} />
      <div className="st-stack">
        <Row label="Answers go to">
          <Select
            label="Answers go to"
            value={form.kind}
            onChange={(kind) => update({ kind })}
            options={Object.entries(FORM_KINDS).map(([value, label]) => ({ value, label }))}
          />
        </Row>
        <p className="st-help">{AFTER[form.kind]} Every answer is also kept under Inquiries.</p>
      </div>
      <section className="st-stack">
        <Heading>Questions</Heading>
        <ul className="st-items">
          {form.fields.map((f, i) => {
            const fixed = needed.includes(f.as);
            return (
              <li key={f.id}>
                <div className="st-line">
                  <TextInput
                    hideLabel
                    label={`Question ${i + 1}`}
                    value={f.label}
                    onChange={(label) => label.trim() && set(f.id, { label })}
                  />
                  <Moves
                    name={f.label}
                    first={!i}
                    last={i === form.fields.length - 1}
                    onMove={(by) =>
                      reshape((now) =>
                        swapped(
                          now,
                          now.findIndex((x) => x.id === f.id),
                          by,
                        ),
                      )
                    }
                    onRemove={fixed ? undefined : () => reshape((now) => now.filter((x) => x.id !== f.id))}
                  />
                </div>
                {fixed ? (
                  <p className="st-help">{ANSWERS[f.as]}. This form cannot do without it.</p>
                ) : (
                  <>
                    <Row label="Kind">
                      <Select
                        label={`Kind of ${f.label}`}
                        value={f.type}
                        onChange={(type) =>
                          set(f.id, {
                            type,
                            options: chooses(type) ? (f.options ?? ['Option']) : undefined,
                          })
                        }
                        options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))}
                      />
                    </Row>
                    <SwitchRow
                      label="Must be answered"
                      checked={f.required}
                      onChange={(required) => set(f.id, { required })}
                    />
                  </>
                )}
                {chooses(f.type) && (
                  <LongInput
                    label="Options, one on each line"
                    rows={3}
                    value={f.options.join('\n')}
                    onChange={(text) => {
                      const options = text
                        .split('\n')
                        .map((o) => o.trim())
                        .filter(Boolean);
                      if (options.length) set(f.id, { options });
                    }}
                  />
                )}
                {f.type !== 'consent' && f.type !== 'date' && f.type !== 'choices' && (
                  <TextInput
                    label={
                      f.type === 'choice' ? 'Name of the empty choice' : 'Example inside the empty field'
                    }
                    value={f.example}
                    onChange={(example) => set(f.id, { example })}
                  />
                )}
              </li>
            );
          })}
        </ul>
        <AddButton onClick={() => reshape((now) => [...now, { label: 'Question', type: 'text' }])}>
          Add a question
        </AddButton>
      </section>
      <TextInput
        label="Button"
        value={form.button}
        onChange={(button) => button.trim() && update({ button })}
      />
      <LongInput label="After sending" rows={3} value={form.done} onChange={(done) => update({ done })} />
      <Remove
        label="Remove this form"
        note="Answers that came in through it stay."
        onSure={async () => {
          if (await change([{ op: 'form.remove', formId: id }])) show({ kind: 'page' });
        }}
      />
    </div>
  );
}
