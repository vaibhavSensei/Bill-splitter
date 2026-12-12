import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker, PSM } from 'tesseract.js';

/**
 * OCR with Tesseract.js (runs on our own server, free, no API key).
 *
 * Starting a Tesseract worker takes a few seconds (it loads a ~5 MB English
 * model), so we start ONE worker the first time it's needed and reuse it.
 * A worker reads one image at a time, so scans are queued one after another.
 *
 * The language file is downloaded once and kept in server/.cache/tesseract.
 */

const CACHE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.cache', 'tesseract');

let workerPromise = null;
let queue = Promise.resolve();

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      // Tesseract doesn't create the folder itself (it would silently re-download every time)
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      const worker = await createWorker('eng', 1, { cachePath: CACHE_DIR });
      await worker.setParameters({
        // receipts are one column of lines with varying sizes
        tessedit_pageseg_mode: PSM.SINGLE_COLUMN,
        // keep the gaps between columns (name ... qty ... price)
        preserve_interword_spaces: '1',
        // phone photos have no DPI info; telling Tesseract stops it guessing (and logging)
        user_defined_dpi: '300',
      });
      return worker;
    })().catch((err) => {
      workerPromise = null; // allow a retry next time (e.g. the download failed)
      throw err;
    });
  }
  return workerPromise;
}

/**
 * @param {Buffer} image  a cleaned-up PNG (see preprocess.js)
 * @returns {Promise<{ text: string, confidence: number }>}  confidence 0-100
 */
export function recognize(image) {
  const job = queue.then(async () => {
    const worker = await getWorker();
    const { data } = await worker.recognize(image);
    return { text: data.text, confidence: Math.round(data.confidence) };
  });
  queue = job.catch(() => {}); // one failure must not block later scans
  return job;
}

/** Warm up in the background at server start, so the first scan isn't slow. */
export function warmUpOcr() {
  getWorker().catch((err) => console.warn('OCR warm-up failed (will retry on first scan):', err.message));
}

export async function stopOcr() {
  if (workerPromise) {
    const w = await workerPromise.catch(() => null);
    workerPromise = null;
    await w?.terminate();
  }
}
