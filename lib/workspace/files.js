// Pictures and documents in notes. The bytes go to Vercel Blob, like report PDFs;
// what a note stores is only our own file id.
import { del, put } from '@vercel/blob';
import sharp from 'sharp';
import dbConnect from '@/lib/db';
import NoteFile from '@/lib/models/NoteFile';
import { invalid, notFound, WorkspaceError } from './errors.js';

// Vercel refuses request bodies over 4.5 MB, so the browser shrinks photos first
// (app/(portal)/admin/notes/upload.js) and larger documents are turned away here.
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;
const INLINE = new Set(['image/webp', 'image/gif', 'application/pdf']);

/**
 * Pictures are turned upright, shrunk and written again as WebP. That also drops
 * everything a phone hides in a photo, such as where it was taken.
 */
async function readImage(bytes) {
  const image = sharp(bytes, { limitInputPixels: 80_000_000 });
  const { format, width, height } = await image.metadata();
  if (format === 'gif') return { bytes, mime: 'image/gif', width, height };
  if (format === 'svg') throw new Error('A drawing that can hold scripts is not shown as a picture.');
  const { data, info } = await image
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { bytes: data, mime: 'image/webp', width: info.width, height: info.height };
}

export async function saveFile(actor, file) {
  if (!file || typeof file === 'string') throw invalid('Choose a file first.');
  if (file.size > MAX_FILE_BYTES) {
    throw new WorkspaceError(
      'too_large',
      'Files can be up to 4 MB. Put larger ones in Google Drive and paste the link.',
    );
  }
  const name = String(file.name || 'file')
    .normalize('NFC')
    .replace(/[\r\n\t/\\]+/g, ' ')
    .slice(0, 150);
  let stored = {
    bytes: Buffer.from(await file.arrayBuffer()),
    mime: 'application/octet-stream',
    width: null,
    height: null,
  };
  if (/^image\/(?!svg)/.test(file.type)) {
    try {
      stored = await readImage(stored.bytes);
    } catch {
      throw invalid('This picture could not be read. Save it as a JPG or PNG and try again.');
    }
  } else if (file.type === 'application/pdf' && stored.bytes.subarray(0, 5).toString() === '%PDF-') {
    stored.mime = 'application/pdf';
  }
  const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
  const blob = await put(`notes/${safe}`, stored.bytes, {
    access: 'public',
    addRandomSuffix: true,
    contentType: stored.mime,
  });
  await dbConnect();
  const saved = await NoteFile.create({
    name,
    mime: stored.mime,
    size: stored.bytes.length,
    width: stored.width,
    height: stored.height,
    url: blob.url,
    uploadedBy: actor.userId,
  });
  return {
    id: String(saved._id),
    name,
    mime: stored.mime,
    size: saved.size,
    image: stored.mime.startsWith('image/'),
  };
}

/** The file itself, for an office account that is signed in. */
export async function readFile(id) {
  await dbConnect();
  const file = /^[a-f\d]{24}$/i.test(id) ? await NoteFile.findById(id).lean() : null;
  if (!file) throw notFound('file');
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`Stored file ${id} answered ${response.status}`);
  const inline = INLINE.has(file.mime);
  return new Response(response.body, {
    headers: {
      'Content-Type': file.mime,
      'Content-Length': String(file.size),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      // A file never changes once stored, and only this browser may keep it.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Best effort: a leftover blob is harmless, a failed delete must not fail the page. */
export async function removeFiles(ids) {
  if (!ids.length) return;
  const files = await NoteFile.find({ _id: { $in: ids } })
    .select('url')
    .lean();
  await NoteFile.deleteMany({ _id: { $in: ids } });
  try {
    if (files.length) await del(files.map((f) => f.url));
  } catch (error) {
    console.error('Could not remove stored note files:', error?.message || error);
  }
}
