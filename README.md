# 🧾 Bill Splitter: snap the receipt, tap what you had, pay by UPI

Splitting a restaurant bill usually means one person typing every item into an app. Here, you **take a photo of the receipt**, the app **reads the items**, everyone **taps what they had on their own phone**, and each person gets a **UPI link and QR code** for exactly their share, with tax, service charge and tip split fairly, down to the paisa.

> **Demo:** _add a screen recording here (`docs/demo.gif`)_

## Features

- **📸 Receipt scanning.** OCR (Tesseract.js) plus a custom parser for messy Indian receipts: CGST/SGST, service charge, discounts, round-off, decimal commas, `O`↔`0` misreads, and names and prices split across lines.
- **🧮 Fair split in exact paise.** Shared items are split equally among the people who had them. Tax, service charge and discounts are split **in proportion** to what each person ordered. Rounding uses the largest-remainder method, so the shares always add up to the bill to the paisa.
- **✅ Self-checking.** Items + charges are compared with the printed total. A misread number shows up as a warning instead of quietly overcharging someone.
- **👥 Group mode.** Share a link (or a QR code at the table). Friends pick their name and tick their own items, and **everyone sees the changes live** (Socket.io).
- **💸 UPI payments.** Each person gets a `upi://pay` deep link (opens GPay, PhonePe, Paytm…) plus a QR code for laptops, and a WhatsApp message.
- **🔁 Paid tracking that survives changes.** The app records *how much* each person paid. If their share changes later, it shows **"pay ₹20 more"** (with a link for just the difference) or **"gets ₹59 back"**.
- **💬 "Type what you had".** Typing "panner, 2 naans and a coke" matches items by fuzzy word matching (typos, plurals, Hinglish filler words).

## How it works

```mermaid
flowchart LR
    A[📷 Photo] -->|upload| B[sharp: upright, grayscale,<br/>resize, remove shadows]
    B --> C[Tesseract OCR]
    C --> D[Parser: label lines,<br/>items, taxes, total]
    D -->|check maths| E[Bill]
    E --> F[People tick items<br/>live via Socket.io]
    F --> G[splitBill: paise,<br/>proportional tax,<br/>largest remainder]
    G --> H[UPI link + QR<br/>per person]
```

### 1. Splitting fairly ([`server/src/split/`](server/src/split/))

All money is stored as **whole paise** (₹245.50 → `24550`). Floating-point rupees go wrong: `0.1 + 0.2 = 0.30000000000000004`.

| What | How it's split |
|---|---|
| Item | Equally among the people who claimed it |
| Tax, service charge, discount | In proportion to each person's item subtotal (someone who had nothing pays no tax) |
| Tip | In proportion by default, or equally (a setting) |
| Unclaimed item | Among everyone, with a warning |

**Rounding.** ₹100 among 3 people is 3333.33… paise each. Ordinary rounding loses a paisa (3 × 3333 = 9999). The **largest-remainder method** gives everyone the rounded-down share, then hands the leftover paise to the biggest fractions: `3334 / 3333 / 3333`. The remainders are compared as exact integers. When there's a tie, the extra paisa goes to a different person each time, so it isn't always the same person paying it.

The tests include **500 random bills** that check every person, every item and every charge adds up exactly.

### 2. Reading receipts ([`server/src/receipt/`](server/src/receipt/))

**Image cleanup (sharp).** The photo is turned upright using its EXIF tag, converted to grayscale, and resized so letters are about 30 px tall. Then comes **shadow removal**: the image is divided by a heavily blurred copy of itself, which takes out uneven lighting, and finally contrast stretching and sharpening.

`npm run ocr:compare` (generated receipts, raw OCR vs. after preprocessing):

| Variant | Raw OCR | After preprocessing |
|---|---|---|
| shadow + faded + blurred | 0/5 items ✗ | 5/5 items, total ✓ |
| tiny (low resolution) | 2/5 items ✗ | 5/5 items, total ✓ |
| shadow | 4/5 items ✗ | 5/5 items, total ✓ |
| 10 other variants | mostly ✓ | ✓ (1 item name misread, maths still ✓) |

**Parser.** Each line is cleaned (`l8O.OO` → `180.00`, `120:00` → `120.00`) and labelled as ITEM, TAX, SERVICE, DISCOUNT, ROUND_OFF, SUBTOTAL, TOTAL or IGNORE (GSTIN, phone, address, payment lines). Then it:
- joins item names and prices that OCR split onto two lines
- works out qty/rate/amount from different column layouts (`2 x 60.00`, `4 50.00 200.00`, serial numbers)
- treats a plain "Total" that is followed by taxes as a subtotal
- ignores the GST summary table printed under the total, so taxes aren't counted twice
- adds a round-off line when the POS rounded silently

> ⚠️ The parser is tested on **hand-written receipt texts and generated images**, not yet on a large set of real photos. Real-world accuracy will vary, so every scanned item can be edited before splitting, and a "what the app read" view shows how each line was understood.

### 3. Group mode ([`server/src/routes/bills.routes.js`](server/src/routes/bills.routes.js))

- **No accounts.** The link has a random 11-character ID that can't be guessed. The creator's browser keeps an **admin token** (the server stores only its SHA-256 hash and checks it in constant time) for locking the bill, setting the payer and removing people.
- **Two people tapping at once.** Claims use MongoDB's atomic `$addToSet` / `$pull` on that one item, never "read the bill, change it, save it all". A test has three people claiming the same item at the same moment, and all three claims are kept.
- **Live updates.** One Socket.io room per bill. Every change is still saved through the normal HTTP API, and the socket only announces it, so a dropped connection loses nothing: the page loads the bill again when it reconnects.
- Shared bills are **deleted automatically** after 30 days (MongoDB TTL index).

## Tech stack

**Frontend:** React 19, Vite, plain CSS (mobile-first), Socket.io client · **Backend:** Node.js, Express, MongoDB + Mongoose, Socket.io · **OCR:** Tesseract.js, sharp · **Security:** helmet (CSP), express-rate-limit · **Tests:** Mocha + Supertest (server), Vitest (client)

## Run it locally

Needs **Node 20.19+** and **MongoDB** (local, or a free [Atlas](https://www.mongodb.com/atlas) cluster).

```bash
npm run install:all
cp server/.env.example server/.env      # set MONGODB_URI if not local

# two terminals:
npm run dev:server                      # API on http://localhost:4000
npm run dev:client                      # app on http://localhost:5173
```

- Click **Load sample** for a ready-made bill, or **Choose photo** and pick an image from [`samples/synthetic/`](samples/synthetic/).
- To try it on phones on the same Wi-Fi, run `npm run dev:lan --prefix client` and open the "Network" address.

**Production mode** (one server for everything): `npm run build && npm start`, then open http://localhost:4000

## Tests

```bash
npm test            # server 109 + client 45 tests (server tests need MongoDB; they use a separate test database)
npm run test:ocr    # slow: real OCR on generated receipt images (downloads the 5 MB English model once)
npm run ocr:compare --prefix server   # raw vs preprocessed OCR table (also checks your photos in samples/)
```

## Deploy

[`render.yaml`](render.yaml) deploys everything as **one web service** on Render: on render.com choose **New → Blueprint**, pick this repo, and paste your Atlas `MONGODB_URI`. The free plan has 512 MB of RAM, which is enough for Tesseract; it sleeps when idle, so the first request takes ~30 s.

## API

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/receipts/scan` | Photo (multipart `receipt`) → parsed bill + OCR text |
| `POST` | `/api/split` | Bill → each person's share, UPI link, QR (nothing saved) |
| `POST` | `/api/bills` | Create a shared bill → `{ shareId, adminToken }` |
| `GET` | `/api/bills/:shareId` · `/split` | The bill · who owes what |
| `POST` | `/api/bills/:shareId/people` · `/claims` · `/paid` | Join · tick an item · mark paid |
| `PATCH` | `/api/bills/:shareId` | 🔒 admin: lock, payer, UPI ID |
| `DELETE` | `/api/bills/:shareId/people/:id` | 🔒 admin: remove a person |

## Known limitations

- The parser needs more **real receipt photos** to tune against. HEIC photos (iPhone) aren't supported, so they have to be shared as JPG.
- Anyone with a group link can tick items for anyone. That's fine for friends ("anyone with the link", like Google Docs), but it isn't designed for strangers.
- Some UPI apps (notably GPay) sometimes block payment links to personal UPI IDs as a security measure. Scanning the QR code usually works.
- Refunds are tracked but not paid by the app: the payer sends them back manually.

## Project structure

```
client/src/
  components/   Bill → People → Claim → Pay screens, ScanCard, PersonCard
  shared/       group-mode page (/b/:shareId): items, admin panel, status
  lib/          money (paise), bill reducer + draft saving, API, live updates, fuzzy matching
server/src/
  split/        splitBill (fair split), allocate (largest remainder), payment links
  receipt/      preprocess (sharp), ocr (Tesseract), parseReceipt
  routes/       /api/split, /api/bills, /api/receipts
  upi/          UPI deep link + QR
```
