import { useEffect, useRef, useState } from 'react';
import { scanReceipt } from '../lib/api.js';
import { shrinkPhoto } from '../lib/image.js';
import { formatRupees } from '../lib/money.js';

const LABEL_CLASS = {
  ITEM: 'ocr-line--item',
  SUBTOTAL: 'ocr-line--total',
  TOTAL: 'ocr-line--total',
  TAX: 'ocr-line--charge',
  SERVICE: 'ocr-line--charge',
  TIP: 'ocr-line--charge',
  DISCOUNT: 'ocr-line--charge',
  ROUND_OFF: 'ocr-line--charge',
  MERCHANT: 'ocr-line--merchant',
};

/**
 * Phase 4/5 in the UI: photo -> server OCR + parser -> fills the bill.
 * Everything it fills in can be checked and corrected below it.
 */
export function ScanCard({ hasItems, onImport }) {
  const [state, setState] = useState({ status: 'idle' });
  const [preview, setPreview] = useState('');
  const cameraInput = useRef(null);
  const fileInput = useRef(null);

  // free the preview image's memory when it changes or we leave
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  async function handle(file) {
    if (!file) return;
    if (hasItems && !window.confirm('Replace the items you already have with the ones on this receipt?')) return;

    setPreview(URL.createObjectURL(file));
    setState({ status: 'scanning' });
    try {
      const { receipt, ocr } = await scanReceipt(await shrinkPhoto(file));
      onImport(receipt);
      setState({ status: 'done', receipt, ocr });
    } catch (e) {
      setState({ status: 'error', message: e.message });
    }
  }

  const { receipt, ocr } = state;

  return (
    <section className="card card--accent">
      <h2>📸 Scan the receipt</h2>
      <p className="hint">Lay the receipt flat, in good light, and fill the frame. You can fix anything below.</p>

      <div className="scan__buttons">
        <button type="button" className="btn" disabled={state.status === 'scanning'} onClick={() => cameraInput.current.click()}>
          Take photo
        </button>
        <button type="button" className="btn btn--ghost" disabled={state.status === 'scanning'} onClick={() => fileInput.current.click()}>
          Choose photo
        </button>
      </div>
      {/* capture="environment" opens the back camera on phones */}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden
        onChange={(e) => { handle(e.target.files[0]); e.target.value = ''; }} />
      <input ref={fileInput} type="file" accept="image/*" hidden
        onChange={(e) => { handle(e.target.files[0]); e.target.value = ''; }} />

      {state.status !== 'idle' && preview && (
        <div className="scan__result">
          <img src={preview} alt="Your receipt" className="scan__preview" />
          <div className="scan__summary">
            {state.status === 'scanning' && (
              <p className="muted" role="status">
                <span className="spinner" aria-hidden="true" /> Reading the receipt… (the first scan can take ~10 s)
              </p>
            )}
            {state.status === 'error' && <p className="error" role="alert">{state.message}</p>}
            {state.status === 'done' && (
              <>
                <p className={receipt.warnings.length ? '' : 'ok'}>
                  Found <b>{receipt.items.length}</b> item{receipt.items.length === 1 ? '' : 's'}
                  {receipt.charges.length > 0 && <>, <b>{receipt.charges.length}</b> tax/charge line{receipt.charges.length === 1 ? '' : 's'}</>}
                  {receipt.totalPaise !== null && <>, total <b>{formatRupees(receipt.totalPaise)}</b></>}
                  {receipt.warnings.length === 0 && ' ✓ and it all adds up.'}
                </p>
                <p className="hint">Read in {(ocr.ms / 1000).toFixed(1)} s · OCR confidence {ocr.confidence}%</p>
              </>
            )}
          </div>
        </div>
      )}

      {state.status === 'done' && receipt.warnings.length > 0 && (
        <ul className="warn-list">
          {receipt.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      {state.status === 'done' && (
        <details className="ocr">
          <summary>What the app read (for checking)</summary>
          <ol className="ocr-lines">
            {receipt.lines.map((l, i) => (
              <li key={i} className={LABEL_CLASS[l.label] ?? 'ocr-line--ignored'}>
                <span className="ocr-line__label">{l.label.toLowerCase().replace('_', ' ')}</span>
                <span className="ocr-line__text">{l.text}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
