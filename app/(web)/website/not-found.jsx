import { SiteShell } from '@/components/website/SiteShell';
import { liveSite } from '@/lib/website/server/live';
import { currentRole } from '@/lib/website/server/scene';
import { stringsFor } from '@/lib/website/strings';

/** The same words whether a page never existed, was taken down or is still a draft. */
export default async function WebNotFound() {
  const live = await liveSite();
  if (!live) return null;
  const words = stringsFor(live.content.language);
  return (
    <SiteShell site={live.content} base="" path="" role={await currentRole()} quiet>
      <div className="s-closed">
        <h1>{words.missing}</h1>
        <p>{words.missingText}</p>
        <a className="s-button" href="/">
          {words.home}
        </a>
      </div>
    </SiteShell>
  );
}
