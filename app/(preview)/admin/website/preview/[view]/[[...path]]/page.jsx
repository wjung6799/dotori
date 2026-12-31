import { Blocks } from '@/components/website/Blocks';
import { EditBridge } from '@/components/website/EditBridge';
import { SiteShell } from '@/components/website/SiteShell';
import { getAdminUser } from '@/lib/auth-helpers';
import { findView } from '@/lib/website/compile';
import { previewSite } from '@/lib/website/server/live';
import { liveParts, toPath } from '@/lib/website/server/scene';
import { stringsFor } from '@/lib/website/strings';

const Nothing = ({ title, text }) => (
  <div className="s-closed">
    <h1>{title}</h1>
    <p>{text}</p>
  </div>
);

/** `view` is what to show (see previewSite); with ?edit=1 it is the frame inside the editor. */
export default async function PreviewPage({ params, searchParams }) {
  const { view: which, path: parts } = await params;
  const site = (await getAdminUser()) && (await previewSite(which).catch(() => null));
  if (!site)
    return <Nothing title="Nothing to show" text="This preview does not exist, or you cannot open it." />;
  const path = toPath(parts);
  const base = `/admin/website/preview/${which}`;
  const view = findView(site, path);
  const editing = which === 'draft' && (await searchParams).edit === '1';
  const words = stringsFor(site.language);
  return (
    <>
      <SiteShell site={site} base={base} path={path} language={view?.language} quiet={editing}>
        {view ? (
          <Blocks scene={{ site, view, base, editing, live: await liveParts(view.blocks), sends: false }} />
        ) : (
          <Nothing title={words.missing} text={words.missingText} />
        )}
      </SiteShell>
      {editing && <EditBridge path={path} base={base} />}
    </>
  );
}
