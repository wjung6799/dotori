// Press coverage, shown as an "As featured in" strip on the About and home
// pages. Every fact below is copied from the published piece; a new feature is
// one more entry. No quotes from the article and no praise it didn't print.
// The publication's name is set in text on purpose: we don't use their logo.
// person: the team member the piece is about, as named in the CMS; the Our
// Team page lists the piece on that person's profile.
export const PRESS_FEATURES = [
  {
    publication: 'Voyage Washington Magazine',
    person: 'Yesol Jung',
    monthYear: 'November 2026',
    headline: 'Meet Yesol Jung of Dotori School',
    section: 'Local Stories',
    date: 'November 4, 2026',
    isoDate: '2026-11-04',
    url: 'https://voyagewashington.com/interview/meet-yesol-jung-of-dotori-school/',
    linkText: 'Read the interview',
  },
];

// The pieces about one team member, for their profile on the Our Team page.
export function pressFor(name) {
  const n = String(name || '').trim().toLowerCase();
  return n ? PRESS_FEATURES.filter((f) => f.person && f.person.toLowerCase() === n) : [];
}

// Server-safe (no hooks, no client JS). One feature renders as a single strip;
// several wrap into a row inside the same strip.
// compact: the home page's version under the founder cards (centered, slimmer,
// with the cards' shadow). Default: the About page's version inside the white
// founder card, where a border reads better than a second shadow.
export default function PressFeature({ compact = false }) {
  if (!PRESS_FEATURES.length) return null;
  return (
    <div
      style={{
        background: '#fff8f0',
        borderRadius: 16,
        padding: compact ? '1.1rem 1.25rem' : '1.25rem 1.4rem',
        textAlign: compact ? 'center' : 'left',
        ...(compact
          ? { maxWidth: 600, margin: '2rem auto 0', boxShadow: '0 8px 20px rgba(139,115,85,0.08)' }
          : { margin: '0 0 1.5rem', border: '1px solid rgba(139,115,85,0.18)' }),
      }}
    >
      <p
        style={{
          color: '#8b7355',
          fontSize: '0.75rem',
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          marginBottom: '0.5rem',
        }}
      >
        As featured in
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem 2rem', justifyContent: compact ? 'center' : 'flex-start' }}>
        {PRESS_FEATURES.map((f) => (
          <div key={f.url} style={{ flex: '1 1 240px', minWidth: 0 }}>
            <p
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontSize: compact ? '1.2rem' : '1.3rem',
                fontWeight: 700,
                lineHeight: 1.25,
                color: '#4a3c28',
              }}
            >
              {f.publication}
            </p>
            <p style={{ color: '#6b5b47', fontSize: compact ? '0.98rem' : '1.02rem', fontStyle: 'italic', margin: '0.3rem 0 0.4rem' }}>
              “{f.headline}”
            </p>
            {/* Flex so that on a narrow phone the link drops to its own line
                without an orphaned indent. */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                gap: '0.25rem 1rem',
                justifyContent: compact ? 'center' : 'flex-start',
              }}
            >
              <span style={{ color: '#9b8b77', fontSize: '0.88rem' }}>
                {f.section} · <time dateTime={f.isoDate}>{f.date}</time>
              </span>
              <a href={f.url} target="_blank" rel="noopener noreferrer" style={{ color: '#8b7355', fontWeight: 600, fontSize: '0.95rem' }}>
                {f.linkText} <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
