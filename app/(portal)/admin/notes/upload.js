import { ApiError, api } from '@/components/workspace/api';
import { fileIdFromUrl, fileUrl } from '@/lib/workspace/blocks';

// Photos from a phone are 3 to 10 MB, more than the server accepts in one request. They are shrunk
// here first; the server then rewrites them without their hidden data.
const MAX_SIDE = 2000;
const MAX_BYTES = 4 * 1024 * 1024;

async function shrink(file) {
  if (!/^image\/(?!gif|svg)/.test(file.type) || (file.size < 1_500_000 && !/hei[cf]/.test(file.type)))
    return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file; // This browser cannot read it. The server says what is wrong.
  }
}

/** Stores a file and returns the address a note keeps for it. */
export async function uploadNoteFile(file) {
  const small = await shrink(file);
  if (small.size > MAX_BYTES) {
    throw new ApiError(
      'too_large',
      'Files can be up to 4 MB. Put larger ones in Google Drive and paste the link.',
    );
  }
  const form = new FormData();
  form.set('file', small);
  const saved = await api('notes/files', { method: 'POST', form });
  return { ...saved, url: fileUrl(saved.id) };
}

/** Where the browser loads a stored file from. */
export const fileSrc = (url) => {
  const id = fileIdFromUrl(url);
  return id ? `/api/admin/notes/files/${id}` : url;
};
