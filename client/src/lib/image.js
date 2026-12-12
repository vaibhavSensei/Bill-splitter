// Shrinks a phone photo before uploading it. A 12 MP photo is often 4-8 MB;
// the server only needs about 2000 px wide (that's what OCR uses), so this
// makes the upload several times faster on mobile data.
//
// createImageBitmap(..., { imageOrientation: 'from-image' }) applies the
// camera's rotation, so the result is upright. If anything goes wrong (an
// old browser, or a HEIC photo the browser can't decode), we just send the
// original file and let the server deal with it.

const MAX_SIDE = 2000;

export async function shrinkPhoto(file) {
  try {
    if (!file.type.startsWith('image/') || file.size < 1_000_000) return file;
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 3_000_000) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    return blob && blob.size < file.size ? new File([blob], 'receipt.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
