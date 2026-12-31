import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import authConfig from '@/auth.config';
import { routeFor } from '@/lib/website/route';

// Two jobs.
//
// 1. /dashboard, /profile, /admin and /tutor need a login: the `authorized` callback in
//    auth.config.js decides. Uses only the edge-safe config (no Mongo/bcrypt).
// 2. Everything else that looks like a page: once the website made in the editor (Admin → Website) is
//    published, visitors get that one (app/(web)). Until then, and whenever it is switched off or
//    cannot be asked, they get the pages built into the app (app/(site)).
const { auth } = NextAuth(authConfig);

const PRIVATE = /^\/(dashboard|profile|admin|tutor)(\/|$)/;

// Every page view needs this answer, so each instance asks at most this often. Publishing shows up
// within that time.
const FRESH_MS = 15_000;
const RETRY_MS = 1_000;
// A server that just started has to connect to the database first.
const TIMEOUT_MS = 8_000;
let known = { at: 0, live: null };
let asking = null;

async function ask(request) {
  try {
    const response = await fetch(new URL('/api/website/live', request.nextUrl.origin), {
      // On a protected preview deployment the visitor's own cookie opens this address too.
      headers: { cookie: request.headers.get('cookie') ?? '' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    known = { at: Date.now(), live: await response.json() };
  } catch (error) {
    // What was true a moment ago is the best guess. Without one visitors get the built-in pages, so it
    // is asked again soon, but not for every request.
    console.error('Website: could not ask what is live:', error?.message || error);
    known = { ...known, at: known.live ? Date.now() : Date.now() - FRESH_MS + RETRY_MS };
  }
}

async function currentLive(request, event) {
  const age = Date.now() - known.at;
  // app/(web) sends visitors back with this when the website was switched off a moment ago.
  const outdated = request.nextUrl.searchParams.get('website') === 'off';
  if (age < FRESH_MS && !outdated) return known.live;
  asking ??= ask(request).finally(() => (asking = null));
  // Nobody waits for a new answer while there is a recent one.
  if (outdated || !known.live || age > 20 * FRESH_MS) await asking;
  else event.waitUntil(asking);
  return known.live;
}

export async function middleware(request, event) {
  const { pathname } = request.nextUrl;
  if (PRIVATE.test(pathname)) return auth(request, event);
  const { to, path } = routeFor(pathname, await currentLive(request, event));
  if (to === 'app') return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = path;
  return to === 'redirect' ? NextResponse.redirect(url, 307) : NextResponse.rewrite(url);
}

export const config = {
  // Run on the Node.js runtime (not Edge): next-auth pulls in `jose`, which uses
  // DecompressionStream, unsupported in the Edge Runtime. Node middleware is
  // stable as of Next.js 15.5.
  runtime: 'nodejs',
  matcher: [
    '/dashboard/:path*',
    '/profile/:path*',
    '/admin/:path*',
    '/tutor/:path*',
    // Pages: no files (they have a dot), and nothing that belongs to the app.
    '/((?!api/|_next/|_vercel/|assets/|docs/|uploads/|cms|oauth|mcp|login|signup|checkout|order-|forgot-password|reset-password|schedule|dashboard|profile|admin|tutor|.*\\..*).*)',
  ],
};
