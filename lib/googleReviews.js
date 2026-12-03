// The school's Google reviews for the home page, from the Places API (New)
// Place Details endpoint.
//
// Optional by design. Until GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID are set,
// or whenever Google is slow, refuses, or answers with something odd, this
// returns null and the home page simply has no reviews section. It never throws.
//
// The key travels only in the X-Goog-Api-Key header: never in the URL, a log
// line, or the object handed to the page.

const FIELD_MASK = 'rating,userRatingCount,googleMapsUri,reviews';

// Place Details is billed per call and the home page renders per request, so
// the response sits in Next's data cache for an hour instead.
const REVALIDATE_SECONDS = 3600;
const TIMEOUT_MS = 8000;

// Only reviews rated this or higher are quoted on the page. The overall rating
// and count are Google's own figures and are shown exactly as returned. The
// reviews section says so, since Google requires the filtering to be disclosed.
export const MIN_REVIEW_STARS = 4;

// Google returns at most 5 reviews; the cap just keeps the layout honest.
const MAX_REVIEWS = 5;

export async function getGoogleReviews() {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;
  if (!key || !placeId) return null;

  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELD_MASK },
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      console.error(`Google reviews: Place Details answered HTTP ${res.status}`);
      return null;
    }
    const shaped = shapePlaceDetails(await res.json());
    if (!shaped) console.error('Google reviews: Place Details body was not in the expected shape');
    return shaped;
  } catch (err) {
    // Name and message only: nothing on the error path carries the key, and the
    // request object (which does) is never logged.
    console.error(`Google reviews: request failed (${err?.name || 'Error'}: ${err?.message || 'unknown'})`);
    return null;
  }
}

// Pure: a Place Details body in, the page's plain object (or null) out.
// Exported so it can be checked without a key or a network call.
//
// → { rating, count, mapsUrl, reviews: [{ rating, text, author, authorUrl,
//     authorPhoto, when, url, translatedFrom }] }
//
// null when the summary can't be shown honestly: no numeric rating, no review
// count, or no Google Maps link to send families to.
export function shapePlaceDetails(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;

  const { rating, userRatingCount: count } = body;
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  if (!Number.isInteger(count) || count < 1) return null;
  const mapsUrl = webUrl(body.googleMapsUri);
  if (!mapsUrl) return null;

  const reviews = (Array.isArray(body.reviews) ? body.reviews : [])
    .map(shapeReview)
    .filter(Boolean)
    .slice(0, MAX_REVIEWS);

  return { rating, count, mapsUrl, reviews };
}

function shapeReview(r) {
  if (!r || typeof r !== 'object') return null;
  if (typeof r.rating !== 'number' || r.rating < MIN_REVIEW_STARS || r.rating > 5) return null;

  // `text` is in the response language (English by default) and may be
  // Google's translation; `originalText` is what the family wrote.
  const shown = cleanText(r.text?.text);
  const original = cleanText(r.originalText?.text);
  const text = shown || original;
  if (!text) return null;

  // Google requires every quoted review to credit its author. No name, no quote.
  const author = cleanText(r.authorAttribution?.displayName);
  if (!author) return null;

  // Google also requires telling readers when a review was translated.
  const shownLang = baseLang(r.text?.languageCode);
  const originalLang = baseLang(r.originalText?.languageCode);
  const translated = Boolean(shown && original && shown !== original && shownLang && originalLang && shownLang !== originalLang);

  return {
    rating: r.rating,
    text,
    author,
    authorUrl: webUrl(r.authorAttribution?.uri),
    authorPhoto: webUrl(r.authorAttribution?.photoUri),
    when: cleanText(r.relativePublishTimeDescription),
    url: webUrl(r.googleMapsUri),
    translatedFrom: translated ? r.originalText.languageCode : null,
  };
}

function cleanText(v) {
  return typeof v === 'string' ? v.trim() : '';
}

// 'en-US' → 'en', so a region tag alone doesn't read as a translation.
function baseLang(code) {
  return typeof code === 'string' && code ? code.split('-')[0].toLowerCase() : '';
}

// These land in href/src on a public page, so only plain web links pass.
function webUrl(v) {
  if (typeof v !== 'string' || !v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
