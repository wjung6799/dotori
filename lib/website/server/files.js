// Photos and documents of the website. Visitors load them straight from Vercel Blob, or from
// public/assets for those that came with the website.
//
// A photo is turned upright and written again in a few widths. That makes pages quick on a phone, and
// drops the place and camera a phone hides in a photo.
import { del, put } from '@vercel/blob';
import sharp from 'sharp';
import dbConnect from '@/lib/db';
import NoteFile from '@/lib/models/NoteFile';
import WebsiteFile from '@/lib/models/WebsiteFile';
import { invalid, notFound, WorkspaceError } from '@/lib/workspace/errors';
import { MAX_FILE_BYTES } from '@/lib/workspace/files';
import builtIn from './builtIn.json';

const WIDTHS = [480, 960, 1600];
const PDF = 'application/pdf';
const isStored = (id) => /^[a-f\d]{24}$/.test(id);

const infoOf = (file) => ({
  id: String(file._id),
  name: file.name,
  mime: file.mime,
  width: file.width,
  height: file.height,
  url: file.url,
  sizes: (file.sizes ?? []).map(({ w, url }) => ({ w, url })),
});

/** What ./compile.js needs to know about these files, by id. Ids that lead nowhere are left out. */
export async function filesById(ids) {
  const wanted = [...new Set(ids)];
  const out = new Map(wanted.filter((id) => builtIn[id]).map((id) => [id, { id, ...builtIn[id] }]));
  const stored = wanted.filter(isStored);
  if (stored.length) {
    await dbConnect();
    for (const file of await WebsiteFile.find({ _id: { $in: stored } }).lean())
      out.set(String(file._id), infoOf(file));
  }
  return out;
}

/** Everything there is to choose from, newest first. */
export async function listFiles() {
  await dbConnect();
  const stored = await WebsiteFile.find().sort({ createdAt: -1 }).limit(500).lean();
  return [
    ...stored.map((f) => ({ ...infoOf(f), by: f.by, at: f.createdAt })),
    ...Object.entries(builtIn).map(([id, file]) => ({ id, ...file, by: '', at: null })),
  ];
}

async function store({ bytes, name, isPdf, by, noteFileId = null }) {
  const base = `website/${
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9-]+/g, '-')
      .slice(0, 60) || 'file'
  }`;
  const upload = (path, data, contentType) =>
    put(path, data, {
      access: 'public',
      addRandomSuffix: true,
      contentType,
      cacheControlMaxAge: 31_536_000,
    });
  const common = { name, by, noteFileId };
  if (isPdf) {
    // The type was named by whoever uploaded it. Only a real PDF goes out as one.
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw invalid(`"${name}" is not a PDF.`);
    const { url } = await upload(`${base}.pdf`, bytes, PDF);
    return infoOf((await WebsiteFile.create({ ...common, mime: PDF, size: bytes.length, url })).toObject());
  }
  const made = [];
  try {
    const { autoOrient, format } = await sharp(bytes, { limitInputPixels: 80_000_000 }).metadata();
    if (format === 'svg') throw new Error('A drawing that can hold scripts is not taken as a picture.');
    const full = Math.min(autoOrient.width, WIDTHS.at(-1));
    for (const w of [...WIDTHS.filter((each) => each < full), full]) {
      const { data, info } = await sharp(bytes, { limitInputPixels: 80_000_000 })
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        .webp({ quality: w > 960 ? 80 : 76 })
        .toBuffer({ resolveWithObject: true });
      made.push({ data, w, height: info.height });
    }
  } catch {
    throw invalid(`"${name}" could not be read as a picture. Save it as a JPG or PNG and try again.`);
  }
  const sizes = [];
  for (const { data, w } of made)
    sizes.push({ w, url: (await upload(`${base}-${w}.webp`, data, 'image/webp')).url });
  const largest = made.at(-1);
  const saved = await WebsiteFile.create({
    ...common,
    mime: 'image/webp',
    size: largest.data.length,
    width: largest.w,
    height: largest.height,
    url: sizes.at(-1).url,
    sizes,
  });
  return infoOf(saved.toObject());
}

const cleanName = (name) =>
  String(name || 'file')
    .normalize('NFC')
    .replace(/[\r\n\t/\\]+/g, ' ')
    .slice(0, 150);

export async function uploadFile(actor, file) {
  if (!file || typeof file === 'string') throw invalid('Choose a file first.');
  if (file.size > MAX_FILE_BYTES)
    throw new WorkspaceError(
      'too_large',
      'Files for the website can be up to 4 MB. Make this one smaller first.',
    );
  const isPdf = file.type === PDF;
  if (!isPdf && !/^image\/(?!svg)/.test(file.type))
    throw invalid('The website takes photos and PDF documents.');
  await dbConnect();
  return store({
    bytes: Buffer.from(await file.arrayBuffer()),
    name: cleanName(file.name),
    isPdf,
    by: actor.name,
  });
}

/** The website's own copy of a photo or PDF from a note. The one in the note stays private. */
async function copyFromNote(actor, id) {
  const already = await WebsiteFile.findOne({ noteFileId: id }).lean();
  if (already) return infoOf(already);
  const source = await NoteFile.findById(id).lean();
  if (!source) return null;
  const isPdf = source.mime === PDF;
  if (!isPdf && !source.mime.startsWith('image/')) throw invalid(`"${source.name}" is not a photo or a PDF.`);
  const response = await fetch(source.url);
  if (!response.ok) throw new Error(`Stored note file ${id} answered ${response.status}`);
  return store({
    bytes: Buffer.from(await response.arrayBuffer()),
    name: source.name,
    isPdf,
    by: actor.name,
    noteFileId: source._id,
  });
}

/**
 * Makes sure every file a change brings in is one of the website. Pictures of notes may be named by
 * the id they have there: they are copied, and the answer says under which id: { old: new }.
 */
export async function adoptFiles(actor, ids) {
  const known = await filesById(ids);
  const renamed = {};
  for (const id of ids) {
    if (known.has(id)) continue;
    const copy = isStored(id) ? await copyFromNote(actor, id) : null;
    if (!copy)
      throw invalid(
        `There is no photo or document "${id}". Upload it in Dotori under Website first, or put it in a note.`,
      );
    renamed[id] = copy.id;
  }
  return renamed;
}

/** `used` says where a file is still needed. The caller knows; this only removes. */
export async function removeFile(id) {
  await dbConnect();
  const file = isStored(id) ? await WebsiteFile.findById(id).lean() : null;
  if (!file) throw notFound('file');
  await WebsiteFile.deleteOne({ _id: file._id });
  try {
    await del([...new Set([file.url, ...file.sizes.map((s) => s.url)])]);
  } catch (error) {
    // A leftover file is harmless, a failed delete must not fail the page.
    console.error('Could not remove a stored website file:', error?.message || error);
  }
  return { id };
}
