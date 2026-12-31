// Photos from a phone are 3 to 10 MB, more than the server accepts in one request. They are shrunk
// here first; the server then rewrites them without their hidden data.
const MAX_SIDE = 2000;
export const MAX_BYTES = 4 * 1024 * 1024;

export async function shrink(file) {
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
