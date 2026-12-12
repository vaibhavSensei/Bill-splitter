import assert from 'node:assert/strict';
import { buildUpiLink, UpiError } from '../src/upi/upiLink.js';
import { toQrDataUrl } from '../src/upi/qrCode.js';

const base = { upiId: 'rahul@okicici', name: 'Rahul', amountPaise: 29331 };

describe('buildUpiLink', () => {
  it('builds the standard upi://pay link', () => {
    assert.equal(
      buildUpiLink(base),
      'upi://pay?pa=rahul@okicici&pn=Rahul&am=293.31&cu=INR'
    );
  });

  it('always shows 2 decimals in the amount', () => {
    assert.match(buildUpiLink({ ...base, amountPaise: 29330 }), /am=293\.30&/);
    assert.match(buildUpiLink({ ...base, amountPaise: 50000 }), /am=500\.00&/);
    assert.match(buildUpiLink({ ...base, amountPaise: 1 }), /am=0\.01&/);
  });

  it('keeps "@" in the UPI ID as it is (no %40)', () => {
    const link = buildUpiLink({ ...base, upiId: 'rahul.sharma-1@ybl' });
    assert.match(link, /pa=rahul\.sharma-1@ybl&/);
  });

  it('encodes the name and note safely (spaces as %20, & and = escaped)', () => {
    const link = buildUpiLink({ ...base, name: 'Rahul S', note: 'Dinner & drinks = fun' });
    assert.match(link, /pn=Rahul%20S&/);
    assert.match(link, /tn=Dinner%20%26%20drinks%20%3D%20fun$/);
    // the note can't sneak in extra parameters
    assert.equal(new URL(link).searchParams.get('am'), '293.31');
  });

  it('leaves out an empty note and cuts long ones to 50 characters', () => {
    assert.doesNotMatch(buildUpiLink({ ...base, note: '   ' }), /tn=/);
    const tn = new URL(buildUpiLink({ ...base, note: 'x'.repeat(80) })).searchParams.get('tn');
    assert.equal(tn.length, 50);
  });

  it('trims spaces around the UPI ID', () => {
    assert.match(buildUpiLink({ ...base, upiId: '  rahul@okicici ' }), /pa=rahul@okicici&/);
  });

  describe('rejects bad input with UpiError', () => {
    const bad = {
      'missing UPI ID': { ...base, upiId: undefined },
      'UPI ID without @': { ...base, upiId: 'rahulokicici' },
      'UPI ID with a space': { ...base, upiId: 'rahul s@okicici' },
      'UPI ID with digits in the bank part': { ...base, upiId: 'rahul@ok1cici' },
      'UPI ID trying to add parameters': { ...base, upiId: 'a@b&am=1' },
      'empty name': { ...base, name: '  ' },
      'zero amount': { ...base, amountPaise: 0 },
      'negative amount': { ...base, amountPaise: -100 },
      'decimal paise': { ...base, amountPaise: 293.31 },
    };
    for (const [name, input] of Object.entries(bad)) {
      it(name, () => assert.throws(() => buildUpiLink(input), UpiError));
    }
  });
});

describe('toQrDataUrl', () => {
  it('returns a PNG data URL', async () => {
    const qr = await toQrDataUrl(buildUpiLink(base));
    assert.match(qr, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
  });
});
