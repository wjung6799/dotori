import { MIN_REVIEW_STARS } from '@/lib/googleReviews';

// "What families say" on the home page: the school's Google reviews, as shaped
// by lib/googleReviews. Server-safe (no hooks, no client JS). Given null (not
// configured, or Google failed) it renders nothing at all.
//
// Google's display rules are requirements here, not decoration: every review
// credits its author (name, photo, profile link) and links to itself on Google
// Maps; the source reads "Google Maps" exactly, untranslated and on one line;
// how the reviews are ordered and filtered is stated under them; translated
// reviews say so. No Google logo files.

const linkStyle = { color: '#8b7355', fontWeight: 600 };

export default function GoogleReviews({ data }) {
  if (!data) return null;
  const { rating, count, mapsUrl, reviews = [] } = data;

  return (
    <section className="container" style={{ maxWidth: 1000, margin: '56px auto' }}>
      <h2 style={{ textAlign: 'center', color: '#4a3c28', marginBottom: '0.5rem' }}>What families say</h2>
      <p style={{ textAlign: 'center', marginBottom: '2rem', fontSize: '1.05rem' }}>
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" style={linkStyle}>
          <span aria-hidden="true" style={{ color: '#b07d24' }}>★</span> {rating.toFixed(1)} · {count.toLocaleString('en-US')}{' '}
          {count === 1 ? 'review' : 'reviews'} on <GoogleMapsText />
        </a>
      </p>

      {reviews.length > 0 && (
        <>
          <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))' }}>
            {reviews.map((r, i) => (
              <ReviewCard key={r.url || i} review={r} fallbackUrl={mapsUrl} />
            ))}
          </div>
          <p style={{ textAlign: 'center', color: '#6b5b47', fontSize: '0.85rem', marginTop: '1.25rem' }}>
            Reviews are shown as ranked by <GoogleMapsText style={{ color: '#1F1F1F', fontWeight: 400 }} />.{' '}
            Only reviews rated {MIN_REVIEW_STARS} stars or higher are shown here; the overall rating includes every review.
          </p>
        </>
      )}

      <p style={{ textAlign: 'center', marginTop: '1.75rem' }}>
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary"
          style={{ display: 'inline-block', flex: 'none', padding: '0.7rem 1.5rem' }}
        >
          See all reviews on <GoogleMapsText />
        </a>
      </p>
    </section>
  );
}

function ReviewCard({ review: r, fallbackUrl }) {
  const translatedFrom = r.translatedFrom ? languageName(r.translatedFrom) : null;
  return (
    <figure
      style={{
        background: '#fff',
        borderRadius: 16,
        padding: '1.75rem',
        boxShadow: '0 8px 20px rgba(139,115,85,0.08)',
        margin: 0,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
      }}
    >
      <Stars rating={r.rating} />
      {/* Clamped so one long review doesn't stretch the row; the full text is
          one click away on Google Maps. */}
      <blockquote
        style={{
          color: '#4a3c28',
          fontSize: '1rem',
          lineHeight: 1.6,
          margin: '0.6rem 0 0',
          whiteSpace: 'pre-line',
          overflowWrap: 'anywhere',
          display: '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: '6',
          overflow: 'hidden',
        }}
      >
        {r.text}
      </blockquote>
      {r.translatedFrom ? (
        <p style={{ color: '#9b8b77', fontSize: '0.82rem', marginTop: '0.4rem' }}>
          {translatedFrom ? `Translated from ${translatedFrom}` : 'Translated from the original language'}
        </p>
      ) : null}

      <figcaption style={{ marginTop: 'auto', paddingTop: '1.1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AuthorPhoto src={r.authorPhoto} name={r.author} />
          <div style={{ minWidth: 0, lineHeight: 1.35 }}>
            {r.authorUrl ? (
              <a href={r.authorUrl} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, color: '#4a3c28', overflowWrap: 'anywhere' }}>
                {r.author}
              </a>
            ) : (
              <span style={{ color: '#4a3c28', fontWeight: 600, overflowWrap: 'anywhere' }}>{r.author}</span>
            )}
            {r.when ? <span style={{ display: 'block', color: '#9b8b77', fontSize: '0.85rem' }}>{r.when}</span> : null}
          </div>
        </div>
        <a
          href={r.url || fallbackUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ ...linkStyle, display: 'inline-block', marginTop: '0.9rem', fontSize: '0.9rem' }}
        >
          View on <GoogleMapsText />
        </a>
      </figcaption>
    </figure>
  );
}

// 40px circle. The initial sits underneath the photo, so a missing URL, or one
// that fails to load (alt="" shows no broken-image icon), still looks intended.
function AuthorPhoto({ src, name }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        flex: 'none',
        width: 40,
        height: 40,
        borderRadius: '50%',
        overflow: 'hidden',
        background: '#efe7dd',
        color: '#8b7355',
        fontWeight: 700,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {(name || '?').trim().charAt(0).toUpperCase()}
      {src ? (
        <img
          src={src}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          referrerPolicy="no-referrer"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : null}
    </span>
  );
}

// Glyphs, not an icon library. One label for the whole row so screen readers
// hear "5 out of 5 stars", not five separate characters.
function Stars({ rating }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span role="img" aria-label={`${filled} out of 5 stars`} style={{ fontSize: '1.15rem', letterSpacing: '0.12em', lineHeight: 1 }}>
      <span style={{ color: '#b07d24' }}>{'★'.repeat(filled)}</span>
      <span style={{ color: '#d9cbb5' }}>{'☆'.repeat(5 - filled)}</span>
    </span>
  );
}

// Google's attribution text: exactly "Google Maps", never translated by the
// browser, never split across lines.
function GoogleMapsText({ style }) {
  return (
    <span translate="no" style={{ whiteSpace: 'nowrap', fontStyle: 'normal', letterSpacing: 'normal', ...style }}>
      Google Maps
    </span>
  );
}

function languageName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || null;
  } catch {
    return null;
  }
}
