// The weekly schedule of group classes, as the office set it under Classes: which term, which classes,
// how many spots are left. Same data as the old Programs page (lib/publicSchedule.js).
import { readableOn } from './color';

const COLORS = {
  acorn: '#E89B3C',
  sprout: '#8FAF6A',
  sapling: '#55743F',
  oak: '#5F4630',
  korean: '#7d9bc1',
  math: '#4f8a8b',
  workshop: '#a58ec4',
  neutral: '#cfc6b8',
};

/** Faint blocks behind "Coming soon", so it reads as "a timetable goes here" without naming a time. */
const GHOST = [
  ['acorn', 'sapling', 'oak', 'neutral'],
  ['sprout', 'sapling', 'acorn', 'oak'],
  ['korean', 'sprout', 'sapling', 'neutral'],
  ['sprout', 'oak', 'acorn', 'sapling'],
  ['acorn', 'oak', 'sprout', 'workshop'],
];

function ComingSoon({ term, words, contact }) {
  return (
    <div className="s-soon">
      <div className="s-soon-ghost" aria-hidden>
        {GHOST.map((levels, i) => (
          <div key={i}>
            {levels.map((level, j) => (
              <span key={j} style={{ '--item': COLORS[level] }} />
            ))}
          </div>
        ))}
      </div>
      <div className="s-soon-card">
        <p className="s-soon-tag">{words.soon}</p>
        <h3>{words.soonTitle.replace('{term}', term || words.newTerm)}</h3>
        <p>{words.soonText}</p>
        <a className="s-button" data-variant="outline" href={contact}>
          {words.contact}
        </a>
      </div>
    </div>
  );
}

function ClassBox({ block, korean, words }) {
  const note = korean ? block.noteKo : block.note;
  const teacher = korean ? block.teacherKo : block.teacher;
  const left = block.seats ? block.seats.capacity - block.seats.enrolled : null;
  const count = (text, n) => text.split('|')[n === 1 ? 0 : 1].replace('{n}', n);
  return (
    <li style={{ '--item': COLORS[block.accent] ?? COLORS.neutral }}>
      <h4 className="s-item-title">
        {korean ? block.titleKo : block.title}
        {block.gradeBand && <span className="s-item-beside"> {words.grades[block.gradeBand]}</span>}
        {block.isNew && (
          <span
            className="s-pill"
            style={{ background: COLORS.acorn, color: readableOn(COLORS.acorn, '#4a3c28') }}
          >
            {words.isNew}
          </span>
        )}
      </h4>
      {teacher && <p className="s-item-strong">{teacher}</p>}
      {note && <p className="s-item-note">{note}</p>}
      {block.times.map((time) => (
        <p key={time} className="s-item-line">
          {time}
        </p>
      ))}
      {/* A lesson with one student has no class size to promise. */}
      {block.max ? <p className="s-item-quiet">{count(words.size, block.max)}</p> : null}
      {left !== null &&
        (left > 0 ? (
          <p className="s-item-good">{count(words.left, left)}</p>
        ) : (
          <p className="s-item-bad">{words.full}</p>
        ))}
    </li>
  );
}

export function Timetable({ title, schedule, levels, words, contact }) {
  const korean = words.locale === 'ko-KR';
  const shown = schedule?.source === 'catalog';
  const note = shown ? (korean && schedule.noteKo) || schedule.note : '';
  const days = shown
    ? schedule.days.map((blocks, i) => ({ name: words.days[schedule.dayIndexes?.[i] ?? i], blocks }))
    : [];
  return (
    <>
      <header className="s-section-head">
        <h2>
          {title}
          {shown && schedule.termLabel && <span className="s-aside"> · {schedule.termLabel}</span>}
        </h2>
        {note && (
          <div className="s-text">
            <p>{note}</p>
          </div>
        )}
      </header>
      {!shown && <ComingSoon term={schedule?.termLabel} words={words} contact={contact} />}
      {shown && levels}
      {shown && !days.some((d) => d.blocks.length) && <p className="s-empty">{words.empty}</p>}
      {days.some((d) => d.blocks.length) && (
        // Wide tables of days scroll sideways on a phone; the keyboard can scroll them too.
        <div className="s-scroll" tabIndex={0} role="region" aria-label={title || words.empty}>
          <div
            className="s-timetable"
            style={{ '--days': days.length, '--rows': Math.max(...days.map((d) => d.blocks.length)) + 1 }}
          >
            {days.map(({ name, blocks }) => (
              <section key={name}>
                <h3>{name}</h3>
                <ul>
                  {blocks.map((block) => (
                    <ClassBox key={block.id} block={block} korean={korean} words={words} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
