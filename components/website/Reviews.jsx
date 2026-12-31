// The school's reviews on Google Maps, as shaped by lib/googleReviews.js.
//
// Google's display rules are requirements here, not decoration: every review credits its author (name,
// photo, link) and links to itself on Google Maps; the source reads "Google Maps" exactly, untranslated
// and on one line; how the reviews are ordered and filtered is stated under them; translated reviews
// say so. No Google logo files.
import { MIN_REVIEW_STARS } from '@/lib/googleReviews';

const outside = { target: '_blank', rel: 'noopener noreferrer' };

const GoogleMaps = () => (
  <span translate="no" className="s-google">
    Google Maps
  </span>
);

const languageName = (code) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || null;
  } catch {
    return null;
  }
};

/** One label for the row, so a screen reader hears "5 out of 5 stars" and not five characters. */
function Stars({ rating }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span role="img" aria-label={`${filled} out of 5 stars`} className="s-stars">
      {'★'.repeat(filled)}
      <span>{'☆'.repeat(5 - filled)}</span>
    </span>
  );
}

function Review({ review: r, all }) {
  const from = r.translatedFrom && languageName(r.translatedFrom);
  return (
    <figure>
      <Stars rating={r.rating} />
      <blockquote>{r.text}</blockquote>
      {r.translatedFrom && (
        <p className="s-review-small">
          {from ? `Translated from ${from}` : 'Translated from the original language'}
        </p>
      )}
      <figcaption>
        <span className="s-review-face" aria-hidden>
          {(r.author || '?').trim().charAt(0).toUpperCase()}
          {r.authorPhoto && (
            <img
              src={r.authorPhoto}
              alt=""
              width={40}
              height={40}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          )}
        </span>
        <span className="s-review-by">
          {r.authorUrl ? (
            <a href={r.authorUrl} {...outside}>
              {r.author}
            </a>
          ) : (
            <strong>{r.author}</strong>
          )}
          {r.when && <span className="s-review-small">{r.when}</span>}
        </span>
        <a className="s-review-link" href={r.url || all} {...outside}>
          View on <GoogleMaps />
        </a>
      </figcaption>
    </figure>
  );
}

export function Reviews({ title, data: { rating, count, mapsUrl, reviews = [] } }) {
  return (
    <div className="s-reviews">
      {title && <h2 className="s-prose-title">{title}</h2>}
      <p className="s-reviews-sum">
        <a href={mapsUrl} {...outside}>
          <span aria-hidden className="s-stars">
            ★
          </span>{' '}
          {rating.toFixed(1)} · {count.toLocaleString('en-US')} {count === 1 ? 'review' : 'reviews'} on{' '}
          <GoogleMaps />
        </a>
      </p>
      {reviews.length > 0 && (
        <>
          <div className="s-reviews-all">
            {reviews.map((r, i) => (
              <Review key={r.url || i} review={r} all={mapsUrl} />
            ))}
          </div>
          <p className="s-review-small">
            Reviews are shown as ranked by <GoogleMaps />. Only reviews rated {MIN_REVIEW_STARS} stars or
            higher are shown here; the overall rating includes every review.
          </p>
        </>
      )}
      <a className="s-button" data-variant="outline" href={mapsUrl} {...outside}>
        See all reviews on <GoogleMaps />
      </a>
    </div>
  );
}
