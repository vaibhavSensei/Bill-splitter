import QRCode from 'qrcode';

/**
 * Turns a UPI link into a QR code image (a PNG data URL the frontend can use
 * directly: <img src={qr}>).
 *
 * WHY: upi:// links only work on a phone that has a UPI app. On a laptop
 * nothing happens when you click them. A QR code shown on the laptop
 * screen can be scanned with any UPI app.
 *
 * errorCorrectionLevel 'M' still scans if about 15% of the code is damaged
 * (glare, a crack in the screen), and keeps the code fairly simple, so it
 * scans quickly.
 *
 * @param {string} text  Usually a upi:// link
 * @returns {Promise<string>}  "data:image/png;base64,..."
 */
export function toQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 256,
  });
}
