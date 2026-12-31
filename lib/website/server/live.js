// What visitors and previews get to see. Read on every page view, so it reads as little as it can.
import dbConnect from '@/lib/db';
import Website from '@/lib/models/Website';
import WebsiteRelease from '@/lib/models/WebsiteRelease';
import { notFound } from '@/lib/workspace/errors';
import { compileDraft, earlierDraft, liveRelease, loadWebsite } from './website.js';

// A release never changes, so an instance only has to load each once.
let kept = { id: null, content: null, forms: null };

/** The live website, or null while visitors get the pages built into the app: { content, forms }. */
export async function liveSite() {
  await dbConnect();
  const site = await Website.findById('website').select('liveId on').lean();
  if (!site?.on || !site.liveId) return null;
  const id = String(site.liveId);
  if (kept.id !== id) {
    const release = await WebsiteRelease.findById(id).select('content draft.forms').lean();
    if (!release) return null;
    kept = { id, content: release.content, forms: release.draft.forms };
  }
  return kept;
}

/** 'draft', 'v12' for an earlier version of the draft, 'live', or the id of a release. For the office only. */
export async function previewSite(view) {
  const site = await loadWebsite();
  if (view === 'draft') return (await compileDraft(site.draft, await liveRelease(site))).content;
  if (/^v\d{1,9}$/.test(view))
    return (
      await compileDraft(await earlierDraft({ version: Number(view.slice(1)) }), await liveRelease(site))
    ).content;
  const id = view === 'live' ? String(site.liveId) : view;
  const release = /^[a-f\d]{24}$/.test(id)
    ? await WebsiteRelease.findById(id).select('content').lean()
    : null;
  if (!release) throw notFound('release');
  return release.content;
}
