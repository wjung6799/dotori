import { notFound, redirect } from 'next/navigation';
import { Blocks } from '@/components/website/Blocks';
import { SiteShell } from '@/components/website/SiteShell';
import { findView } from '@/lib/website/compile';
import { encodePath } from '@/lib/website/model';
import { liveSite } from '@/lib/website/server/live';
import { currentRole, liveParts, toPath } from '@/lib/website/server/scene';

// Visitors never see /website in the address: middleware.js rewrites /about to /website/about.
const SITE_URL = (process.env.SITE_URL || 'https://www.dotorischool.org').replace(/\/$/, '');
const absolute = (href) => (/^https?:/.test(href) ? href : `${SITE_URL}${href}`);

async function currentView(params) {
  const live = await liveSite();
  const path = toPath((await params).path);
  // Switched off since middleware.js last asked. It asks again and shows the page built into the app.
  if (!live) redirect(`${encodePath(path)}?website=off`);
  const view = findView(live.content, path);
  // Moved since: its old address leads to the new one.
  if (!view && Object.hasOwn(live.content.redirects, path))
    redirect(encodePath(live.content.redirects[path]));
  return view ? { site: live.content, view, path } : null;
}

export async function generateMetadata({ params }) {
  const found = await currentView(params);
  if (!found) return { robots: { index: false } };
  const { site, view } = found;
  // A title that already names the school is left as it was written.
  const title = view.seo.title.includes(site.name) ? view.seo.title : `${view.seo.title} | ${site.name}`;
  const url = absolute(encodePath(view.path));
  const picture = view.seo.image && site.images[view.seo.image];
  const image = picture && {
    url: absolute(picture.sizes.at(-1).url),
    width: picture.width,
    height: picture.height,
    alt: picture.alt,
  };
  return {
    title,
    description: view.seo.description || undefined,
    // The same page in its other language, for search engines.
    alternates: {
      canonical: url,
      languages:
        view.versions && Object.fromEntries(view.versions.map((v) => [v.language, absolute(v.href)])),
    },
    robots: view.seo.noindex ? { index: false } : undefined,
    openGraph: {
      title,
      description: view.seo.description || undefined,
      url,
      siteName: site.name,
      locale: view.language === 'ko' ? 'ko_KR' : 'en_US',
      type: 'website',
      images: image ? [image] : undefined,
    },
    twitter: { card: image ? 'summary_large_image' : 'summary' },
    icons: site.icon ? { icon: site.images[site.icon].sizes[0].url } : undefined,
  };
}

/** Who runs the website, in the words search engines and maps read. Nothing here is hidden from visitors. */
function organizationData({ organization, name, description, logo, images }) {
  const { kind, email, phone, street, city, region, postcode, country } = organization;
  const place = {
    streetAddress: street,
    addressLocality: city,
    addressRegion: region,
    postalCode: postcode,
    addressCountry: country,
  };
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': kind,
    name,
    description: description || undefined,
    url: `${SITE_URL}/`,
    logo: logo ? absolute(images[logo].sizes.at(-1).url) : undefined,
    email,
    telephone: phone,
    address: Object.values(place).some(Boolean) ? { '@type': 'PostalAddress', ...place } : undefined,
    // Nothing in it may end the script it stands in.
  }).replaceAll('<', '\\u003c');
}

export default async function WebPage({ params }) {
  const found = await currentView(params);
  if (!found) notFound();
  const { site, view, path } = found;
  const [live, role] = await Promise.all([liveParts(view.blocks), currentRole()]);
  return (
    <SiteShell site={site} base="" path={path} language={view.language} role={role}>
      {path === '/' && site.organization && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: organizationData(site) }} />
      )}
      <Blocks scene={{ site, view, base: '', live, sends: true }} />
    </SiteShell>
  );
}
