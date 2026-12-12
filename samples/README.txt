SAMPLE RECEIPTS FOR OCR TESTING
================================

synthetic/   Generated test receipts (clean, blurred, faded, tilted, shadow...).
             Try them in the app: Bill step -> "Choose photo".
             Made by: npm run ocr:compare --prefix server -- --save

Your own photos: drop real receipt photos (.jpg / .png) straight into this
folder. They are NOT committed to git (see .gitignore), because receipts can
show names, phone numbers and card digits.

Then run:  npm run ocr:compare --prefix server
It shows, for each photo, what OCR + the parser found, with and without the
image clean-up step.

Try to cover a mix:
  [ ] Restaurant bill with CGST + SGST
  [ ] Bill with a service charge
  [ ] Cafe / small bill (few items)
  [ ] Long bill (10+ items)
  [ ] Crumpled or folded receipt
  [ ] Low light / blurry photo
  [ ] Photo taken at an angle
  [ ] Bill with a discount line

When a photo is read wrongly: save its OCR text (shown under "What the app
read") as a new case in server/test/fixtures/receipts.js with the right
answer, then improve the parser until that test passes.
