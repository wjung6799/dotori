// Where a visitor's request goes. Pure, so it can be tested; middleware.js does the rest.
import { encodePath, isAppPath } from './model.js';

/**
 * `live` is { on }, or null when nobody could say. Returns { to: 'app' } to leave the request
 * alone, { to: 'website', path } for a page of the website, or { to: 'redirect', path }.
 *
 * While the website is off, or nobody can say, visitors get the pages built into the app, as always.
 */
export function routeFor(pathname, live) {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Not an address anybody made. The website says that it does not exist.
  }
  path = path.length > 1 ? path.replace(/\/+$/, '') || '/' : path;
  // The inside address of a page. Visitors are sent to the one they should see.
  if (path === '/website' || path.startsWith('/website/'))
    return { to: 'redirect', path: encodePath(path.slice(8) || '/') };
  if (!live?.on || isAppPath(path)) return { to: 'app' };
  return { to: 'website', path: `/website${path === '/' ? '' : encodePath(path)}` };
}
