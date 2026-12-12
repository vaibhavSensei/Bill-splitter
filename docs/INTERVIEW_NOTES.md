# Interview notes: Bill Splitter

Short answers to the questions this project usually gets.

## "Walk me through it" (30 seconds)
Photo → sharp cleans it up (upright, grayscale, resize, shadow removal) → Tesseract OCR → my parser turns
messy text into items, taxes and a total, and **checks the maths against the printed total** → people tick
their items (live, from their own phones, Socket.io) → a pure `splitBill` function works out each share in
paise → a UPI deep link + QR per person → "I've paid" records the amount, so later changes become
"pay ₹X more" or "get ₹X back".

## Money
- **Why paise as integers?** Floats can't represent 0.1 exactly: `0.1 + 0.2 ≠ 0.3`. Money must add up
  exactly, so everything is whole paise and only formatted as rupees for display or the UPI link.
- **Rounding?** Largest remainder (Hamilton). Give everyone floor(share), then hand the leftover paise
  (always fewer than the number of people) to the largest fractional parts. Remainders are compared as
  exact integers (`total * weight % sum`), so there's no float error. Ties rotate with an `offset` so the
  same person isn't always the one paying the extra paisa.
- **Why proportional tax?** GST is charged on what you ordered. Splitting it equally makes the person who
  had a ₹100 dish subsidise the one who had ₹1000. Someone who had nothing pays nothing.
- **How do you know it's right?** Unit tests plus property-style tests: 500 random bills, checking that
  every item, every charge and the people's totals add up to the paisa. That test found a real `-0` bug.

## Receipt parsing
- **Hardest parts:** every POS prints differently; OCR mixes up O/0, l/1, `.`/`:`; names and prices land on
  separate lines; "Total" sometimes means subtotal; the GST summary table repeats the taxes.
- **Approach:** clean each line → find amounts (Indian grouping, decimal commas, %, negatives) → label it
  with ordered rules (subtotal before total, taxable before tax) → stitch split lines → work out
  qty/rate/amount → **validate against the printed subtotal and total**.
- **Why not just trust OCR?** It's wrong sometimes. The totals check turns a silent wrong amount into a
  visible warning, and every field stays editable.
- **Preprocessing evidence:** `npm run ocr:compare` shows raw vs cleaned: shadow+faded+blur went 0/5 → 5/5.
  A bug I found this way: sharp's blur returned 3 channels from a 1-channel image, which misaligned the
  shadow-removal division and caused stripes. I found it by looking at the output image.
- **Why Tesseract and not Google Vision?** Free, runs on our own server, no API key, and receipts don't leave
  the server. Cloud OCR would be more accurate; that's the upgrade path.

## Group mode / backend
- **Concurrent taps:** atomic `$addToSet`/`$pull` with `arrayFilters` on one item, never
  read-modify-write of the whole bill. Tested with 3 simultaneous claims.
- **Realtime design:** writes go through the REST API (validated, saved); Socket.io only broadcasts the new
  state to a per-bill room. A reconnecting client reloads, so nothing is lost if a socket drops.
- **Auth without accounts:** unguessable share id (64 random bits); creator gets an admin token; the DB
  stores only its SHA-256 hash, compared with `timingSafeEqual`. Trade-off: anyone with the link can tick
  for anyone (fine for friends).
- **Paid amounts, not booleans:** "I've paid" stores the server-computed share. If the share changes,
  due = share − paid gives top-up / refund. The client never sends an amount.
- **Security basics:** helmet CSP (allows data: QR images, ws: for sockets), rate limits (stricter for
  OCR and bill creation), upload size/type checks, photos kept in memory only, TTL auto-delete after 30 days.

## UPI
- Format: `upi://pay?pa=<vpa>&pn=<name>&am=<amount>&cu=INR&tn=<note>`.
- `pa` is **not** URL-encoded (`@` → `%40` breaks some apps); it's validated to safe characters instead. Name
  and note are encoded with `%20` (not `+`), the note is capped at 50 chars, and the amount always has 2 decimals.
- `upi://` links do nothing on a laptop, so a QR code of the same link is shown for scanning.

## What I'd do next
Real-photo test set and parser tuning; per-person UPI IDs so refunds can be paid in the app; accounts for
repeat groups; cloud OCR fallback when confidence is low.
