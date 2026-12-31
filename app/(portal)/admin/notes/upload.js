import { ApiError, api } from '@/components/workspace/api';
import { MAX_BYTES, shrink } from '@/components/workspace/shrink';
import { fileIdFromUrl, fileUrl } from '@/lib/workspace/blocks';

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
