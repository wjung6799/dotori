import { encodePath } from '@/lib/website/model';
import { stringsFor } from '@/lib/website/strings';
import { AccountLinks } from './AccountLinks';
import { Announce } from './Announce';
import { readableOn } from './color';
import { MenuGroup } from './MenuGroup';
import { Picture } from './Picture';
import { outside, RichText, siteHref } from './Text';

const RADIUS = { square: '0px', soft: '6px', round: '18px', large: '20px' };

export const themeStyle = (theme) => ({
  '--s-accent': theme.accent,
  '--s-on-accent': readableOn(theme.accent),
  '--s-background': theme.background,
  '--s-panel': theme.panel,
  '--s-ink': theme.ink,
  '--s-radius': RADIUS[theme.corners],
  '--s-on-head': readableOn(theme.colors?.head ?? theme.ink),
  // The other colors follow from these in the style sheet unless a design names them.
  ...Object.fromEntries(Object.entries(theme.colors ?? {}).map(([name, color]) => [`--s-${name}`, color])),
});

function MenuLinks({ links, base, path, words, small }) {
  const here = encodePath(path);
  const current = (href) =>
    href === here ? 'page' : href && href !== '/' && here.startsWith(`${href}/`) ? 'true' : undefined;
  return links.map((link, i) => {
    const anchor = link.href ? (
      <a
        href={siteHref(base, link.href)}
        aria-current={current(link.href)}
        data-strong={link.strong || undefined}
        {...outside(link.href)}
      >
        {link.label}
      </a>
    ) : null;
    if (!link.items?.length) return anchor && <li key={i}>{anchor}</li>;
    const inside = link.items.some((item) => current(item.href));
    const list = <MenuLinks links={link.items} base={base} path={path} words={words} small={small} />;
    if (!small) {
      return (
        <MenuGroup
          key={i}
          label={link.label}
          href={link.href ? siteHref(base, link.href) : null}
          current={inside || !!current(link.href)}
          more={words.more}
        >
          {list}
        </MenuGroup>
      );
    }
    return (
      <li key={i}>
        <details open={inside || undefined}>
          <summary>
            {link.label}
            <span aria-hidden> ▾</span>
          </summary>
          <ul>
            {anchor && <li>{anchor}</li>}
            {list}
          </ul>
        </details>
      </li>
    );
  });
}

/**
 * Header, footer and design of the website around one page. `role` is who is signed in: families,
 * teachers and the office get the way back to their own pages. It is not part of the design, so nobody
 * can take it away by mistake.
 */
export function SiteShell({ site, base, path, language, role = null, quiet, children }) {
  const words = stringsFor(site.language);
  const { theme, announcement } = site;
  return (
    <div
      className="s-site"
      style={themeStyle(theme)}
      data-font={theme.font}
      data-headings={theme.headings}
      data-corners={theme.corners}
      data-header={theme.header}
      data-width={theme.width}
      data-spacing={theme.spacing}
      data-titles={theme.titles}
      data-footer={theme.footer}
      data-backdrop={theme.colors?.middle || theme.colors?.end ? '' : undefined}
      data-fade={theme.colors?.fade ? '' : undefined}
    >
      <a className="s-skip" href="#main">
        {words.skip}
      </a>
      <header className="s-header">
        <a className="s-brand" href={siteHref(base, '/')}>
          {site.logo ? (
            <>
              <Picture image={{ ...site.images[site.logo], alt: site.name }} sizes="200px" eager />
              <span className="s-brand-name">{site.name}</span>
            </>
          ) : (
            site.name
          )}
        </a>
        {site.menu.length > 0 && (
          <nav className="s-menu" aria-label={words.menu}>
            <ul>
              <MenuLinks links={site.menu} base={base} path={path} words={words} />
            </ul>
          </nav>
        )}
        <ul className="s-account">
          <AccountLinks role={role} words={words} />
        </ul>
        {site.menu.length > 0 && (
          <details className="s-menu-small">
            <summary aria-label={words.menu}>
              <span aria-hidden />
            </summary>
            <nav aria-label={words.menu}>
              <ul>
                <MenuLinks links={site.menu} base={base} path={path} words={words} small />
                <AccountLinks role={role} words={words} />
              </ul>
            </nav>
          </details>
        )}
      </header>
      <main id="main" lang={language && language !== site.language ? language : undefined}>
        {children}
      </main>
      <footer className="s-footer">
        <div>
          <p className="s-footer-name">{site.name}</p>
          <RichText source={site.footer.text} base={base} />
        </div>
        {site.footer.links.length > 0 && (
          <ul>
            <MenuLinks links={site.footer.links} base={base} path={path} words={words} small />
          </ul>
        )}
      </footer>
      {announcement && !quiet && (announcement.on === 'every page' || path === '/') && (
        <Announce
          id={announcement.key}
          title={announcement.title}
          button={announcement.button}
          close={words.close}
          until={announcement.until}
        >
          <RichText source={announcement.text} base={base} />
        </Announce>
      )}
    </div>
  );
}
