// Step 4.3: does cleaning the image before OCR actually help?
//
// Runs OCR on each test image TWICE (raw, and after preprocess()) and
// scores how much of the bill came out right.
//   - Generated receipts (blurred, faded, tilted, noisy, small): we know the
//     right answer, so we score items found + whether the total matched.
//   - Your own photos in samples/ (jpg/png): no answer key, so it just
//     shows what was found, for you to eyeball.
//
// Run: npm run ocr:compare           (add --save to also write the
//      generated images to samples/synthetic/ so you can try them in the app)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeReceiptImage, SAMPLE_RECEIPT_LINES } from '../test/helpers/makeReceipt.js';
import { preprocess } from '../src/receipt/preprocess.js';
import { recognize, stopOcr } from '../src/receipt/ocr.js';
import { parseReceipt } from '../src/receipt/parseReceipt.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const samplesDir = path.join(root, 'samples');
const save = process.argv.includes('--save');

const EXPECTED_ITEMS = ['Paneer Butter Masala', 'Butter Naan', 'Veg Biryani', 'Coke', 'Gulab Jamun'];
const EXPECTED_TOTAL = 105600;

const variants = [
  ['clean', {}],
  ['blurred', { blur: 1.6 }],
  ['faded thermal print', { faded: true }],
  ['tilted 2°', { tilt: 2 }],
  ['noisy', { noise: true }],
  ['small (low resolution)', { scale: 0.55 }],
  ['faded + blurred + small', { faded: true, blur: 1, scale: 0.6 }],
  ['very faded', { veryFaded: true }],
  ['very faded + small', { veryFaded: true, scale: 0.6 }],
  ['heavy blur', { blur: 2.6 }],
  ['tiny', { scale: 0.4 }],
  ['shadow', { shadow: true }],
  ['shadow + faded + blur', { shadow: true, faded: true, blur: 1.2 }],
];

function score(parsed) {
  const names = parsed.items.map((i) => i.name.toLowerCase());
  const found = EXPECTED_ITEMS.filter((n) => names.some((x) => x.includes(n.toLowerCase()))).length;
  return { found, totalOk: parsed.totalPaise === EXPECTED_TOTAL, matched: parsed.warnings.length === 0 };
}

const fmt = ({ found, totalOk, matched }) =>
  `${found}/${EXPECTED_ITEMS.length} items, total ${totalOk ? '✓' : '✗'}, maths ${matched ? '✓' : '✗'}  `;

async function run(image) {
  const raw = parseReceipt((await recognize(image)).text);
  const cleaned = parseReceipt((await recognize(await preprocess(image))).text);
  return { raw, cleaned };
}

if (save) fs.mkdirSync(path.join(samplesDir, 'synthetic'), { recursive: true });

console.log('\nGenerated receipts (answer known)\n' + '-'.repeat(78));
console.log('variant'.padEnd(26) + 'raw OCR'.padEnd(26) + 'after preprocess');
for (const [name, opts] of variants) {
  const img = await makeReceiptImage(SAMPLE_RECEIPT_LINES, opts);
  if (save) fs.writeFileSync(path.join(samplesDir, 'synthetic', `${name.replace(/\W+/g, '-')}.jpg`), img);
  const { raw, cleaned } = await run(img);
  console.log(name.padEnd(26) + fmt(score(raw)).padEnd(26) + fmt(score(cleaned)));
}

const photos = fs.existsSync(samplesDir)
  ? fs.readdirSync(samplesDir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
  : [];
console.log(`\nYour photos in samples/ (${photos.length})\n` + '-'.repeat(78));
if (!photos.length) console.log('(none yet: add some receipt photos to samples/)');
for (const f of photos) {
  const { raw, cleaned } = await run(fs.readFileSync(path.join(samplesDir, f)));
  const show = (p) => `${p.items.length} items, total ${p.totalPaise === null ? '?' : (p.totalPaise / 100).toFixed(2)}, ${p.warnings.length} warnings`;
  console.log(f);
  console.log(`   raw:        ${show(raw)}`);
  console.log(`   preprocess: ${show(cleaned)}`);
}

await stopOcr();
