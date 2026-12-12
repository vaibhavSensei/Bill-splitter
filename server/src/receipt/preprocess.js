import sharp from 'sharp';

/**
 * Cleans up a receipt photo before OCR. This makes a big difference on
 * real phone photos:
 *
 *   rotate()      turn the photo upright using the camera's EXIF tag
 *                 (phone photos are often stored sideways)
 *   flatten       transparent PNG -> white background
 *   grayscale     colour only confuses OCR
 *   resize        Tesseract reads best when letters are about 20-40 pixels
 *                 tall: small images are enlarged, huge ones shrunk (also
 *                 faster)
 *   normalise     stretch the contrast, so a dim or yellowed receipt becomes
 *                 black text on white
 *   sharpen       crisp up slightly blurry text
 *
 * We do NOT threshold to pure black/white here: Tesseract does its own,
 * smarter thresholding, and a fixed threshold ruins photos with shadows.
 */

export const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'tiff']);
const TARGET_WIDTH = { min: 1200, max: 2000 };

export class ImageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImageError';
    this.status = 400;
  }
}

/** Throws a friendly 400 error if the bytes aren't an image we can read. */
export async function checkImage(buffer) {
  let meta;
  try {
    meta = await sharp(buffer).metadata();
  } catch {
    throw new ImageError("That file isn't an image we can read. Please upload a JPG or PNG photo.");
  }
  if (meta.format === 'heif') {
    throw new ImageError(
      'HEIC photos (iPhone) are not supported yet. Share the photo as JPG, or set Camera → Formats → Most Compatible.'
    );
  }
  if (!ALLOWED_FORMATS.has(meta.format)) {
    throw new ImageError(`Unsupported image type (${meta.format}). Please upload a JPG or PNG photo.`);
  }
  if (!meta.width || !meta.height || meta.width < 200 || meta.height < 200) {
    throw new ImageError('The image is too small to read. Please take a closer photo of the receipt.');
  }
  return meta;
}

export async function preprocess(buffer) {
  const meta = await checkImage(buffer);

  // EXIF orientations 5-8 swap width and height
  const upright = (meta.orientation ?? 1) >= 5 ? meta.height : meta.width;
  const width = Math.min(TARGET_WIDTH.max, Math.max(TARGET_WIDTH.min, upright));

  const gray = await sharp(buffer, { limitInputPixels: 50_000_000 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .grayscale()
    .resize({ width, withoutEnlargement: false, kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const raw = { width: gray.info.width, height: gray.info.height, channels: 1 };
  const flat = await removeShadows(gray.data, raw);

  return sharp(flat, { raw })
    .normalise()
    .sharpen({ sigma: 1 })
    .png()
    .toBuffer();
}

/**
 * SHADOW REMOVAL ("background division")
 * A shadow or uneven light makes part of the paper grey, and a global
 * contrast stretch can't fix that: the dark corner stays dark.
 * So: blur the image a lot (the text disappears, leaving only the lighting),
 * then divide each pixel by that local brightness. Paper becomes white
 * everywhere, and the text stays dark, even inside a shadow.
 */
async function removeShadows(pixels, info) {
  const sigma = Math.max(8, Math.round(info.width / 40));
  // extractChannel(0): sharp's blur returns 3 channels (RGB) even for a grey image;
  // we need exactly 1 value per pixel so it lines up with `pixels`
  const background = await sharp(pixels, { raw: info }).blur(sigma).extractChannel(0).raw().toBuffer();
  if (background.length !== pixels.length) throw new Error('preprocess: background size mismatch');
  const out = Buffer.alloc(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    out[i] = Math.min(255, Math.round((pixels[i] / Math.max(1, background[i])) * 255));
  }
  return out;
}
