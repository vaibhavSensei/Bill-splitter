import sharp from 'sharp';

/**
 * Draws a fake receipt as an image, for testing OCR without real photos.
 * Options make it harder, like a real phone photo: blur, low contrast
 * (a faded thermal print), a slight tilt, and noise.
 */
export async function makeReceiptImage(
  lines,
  { blur = 0, faded = false, veryFaded = false, tilt = 0, noise = false, scale = 1, shadow = false } = {}
) {
  const lineHeight = 46 * scale;
  const width = Math.round(820 * scale);
  const height = Math.round(80 * scale + lines.length * lineHeight);
  const ink = veryFaded ? '#bdb6a6' : faded ? '#9a9a9a' : '#111111';
  const paper = veryFaded ? '#e6dcc4' : faded ? '#efe8d8' : '#ffffff';
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const text = lines
    .map(
      (l, i) =>
        `<text x="${30 * scale}" y="${(60 + i * 46) * scale}" font-family="Courier New, Consolas, monospace" ` +
        `font-size="${28 * scale}" fill="${ink}" xml:space="preserve">${esc(l)}</text>`
    )
    .join('');
  // shadow: a dark gradient over the bottom-right, like a phone held over the receipt
  const shade = shadow
    ? `<defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0.35" stop-color="#000" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#s)"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<rect width="100%" height="100%" fill="${paper}"/>${text}${shade}</svg>`;

  let img = sharp(Buffer.from(svg)).flatten({ background: paper });
  if (tilt) img = sharp(await img.png().toBuffer()).rotate(tilt, { background: paper });
  if (blur) img = img.blur(blur);
  let png = await img.jpeg({ quality: 80 }).toBuffer();

  if (noise) {
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    let seed = 7;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = Math.max(0, Math.min(255, data[i] + ((seed % 41) - 20)));
    }
    png = await sharp(data, { raw: info }).jpeg({ quality: 80 }).toBuffer();
  }
  return png;
}

export const SAMPLE_RECEIPT_LINES = [
  'SPICE GARDEN RESTAURANT',
  'GSTIN: 27ABCDE1234F1Z5',
  'Date: 11/12/2026   Table: 7',
  'Item                  Qty   Amount',
  'Paneer Butter Masala   1    280.00',
  'Butter Naan            4    200.00',
  'Veg Biryani            1    240.00',
  'Coke                   2    120.00',
  'Gulab Jamun            1    120.00',
  'Sub Total                   960.00',
  'Service Charge @5%           48.00',
  'CGST @2.5%                   24.00',
  'SGST @2.5%                   24.00',
  'Grand Total                1056.00',
  'Thank you! Visit again',
];
