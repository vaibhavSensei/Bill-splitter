// Receipt texts the way OCR returns them, with the bill we expect to get.
// These are written by hand to look like typical Indian POS receipts (and
// typical Tesseract mistakes). Real photos in samples/ should be added as
// fixtures too, once we have them.

export const RECEIPTS = [
  {
    name: 'restaurant with CGST + SGST and a service charge (clean)',
    text: `
SPICE GARDEN RESTAURANT
12, MG Road, Pune 411001
Ph: 020-12345678
GSTIN: 27ABCDE1234F1Z5
TAX INVOICE
Bill No: 1042   Table: 7
Date: 11/12/2026  Time: 21:14
Item              Qty   Rate    Amount
Paneer Butter Masala  1  280.00  280.00
Butter Naan       4    50.00   200.00
Veg Biryani       1   240.00   240.00
Coke              2    60.00   120.00
Gulab Jamun       1   120.00   120.00
Sub Total                      960.00
Service Charge @5%              48.00
CGST @2.5%                      24.00
SGST @2.5%                      24.00
Grand Total                   1056.00
Cash                          1100.00
Change                          44.00
Thank you! Visit again
`,
    expect: {
      merchant: 'Spice Garden Restaurant',
      date: '2026-12-11',
      items: [
        ['Paneer Butter Masala', 1, 28000],
        ['Butter Naan', 4, 20000],
        ['Veg Biryani', 1, 24000],
        ['Coke', 2, 12000],
        ['Gulab Jamun', 1, 12000],
      ],
      charges: [
        ['service', 4800],
        ['tax', 2400],
        ['tax', 2400],
      ],
      totalPaise: 105600,
      subtotalPaise: 96000,
      warnings: 0,
    },
  },
  {
    name: 'cafe, no qty column, OCR letter mix-ups (O for 0, l for 1)',
    text: `
Blue Tokai Coffee
Order #A-221
Cappuccino            l8O.OO
Cold Brew             22O.OO
Almond Croissant      l95.00
Total                 595.0O
Paid by UPI
`,
    expect: {
      merchant: 'Blue Tokai Coffee',
      items: [
        ['Cappuccino', 1, 18000],
        ['Cold Brew', 1, 22000],
        ['Almond Croissant', 1, 19500],
      ],
      charges: [],
      totalPaise: 59500,
      warnings: 0,
    },
  },
  {
    name: 'item names and prices on separate lines, serial numbers, 2 x 60 style',
    text: `
HOTEL SAGAR
S.No Particulars Qty Amt
1. CHICKEN TIKKA MASALA
   1 320.00
2. TANDOORI ROTI 6 x 25.00 150.00
3. FRESH LIME SODA
   2 140.00
SUB TOTAL 610.00
CGST 2.5% 15.25
SGST 2.5% 15.25
Round Off -0.50
NET AMOUNT 640.00
`,
    expect: {
      merchant: 'Hotel Sagar',
      items: [
        ['Chicken Tikka Masala', 1, 32000],
        ['Tandoori Roti', 6, 15000],
        ['Fresh Lime Soda', 2, 14000],
      ],
      charges: [
        ['tax', 1525],
        ['tax', 1525],
        ['discount', 50], // negative round off
      ],
      totalPaise: 64000,
      subtotalPaise: 61000,
      warnings: 0,
    },
  },
  {
    name: 'discount, GST summary table under the total (must not be counted twice), decimal commas',
    text: `
The Bombay Canteen
Kejriwal Masala Pav 2 420,00
Bheja Fry 1 380,00
Total 800,00
Discount 10% 80,00
CGST @ 2.5 18,00
SGST @ 2.5 18,00
Grand Total 756,00
GST% Taxable CGST SGST
5.00 720.00 18.00 18.00
CGST 18.00
`,
    expect: {
      merchant: 'The Bombay Canteen',
      items: [
        ['Kejriwal Masala Pav', 2, 42000],
        ['Bheja Fry', 1, 38000],
      ],
      charges: [
        ['discount', 8000],
        ['tax', 1800],
        ['tax', 1800],
      ],
      totalPaise: 75600,
      subtotalPaise: 80000, // the plain "Total" before taxes is really a subtotal
      warnings: 0,
    },
  },
  {
    name: 'total that is off by a few paise with no round-off line (POS rounded silently)',
    text: `
Chai Point
Masala Chai 3 45.00 135.00
Samosa 2 30.00 60.00
GST 5% 9.75
Total 205.00
`,
    expect: {
      items: [
        ['Masala Chai', 3, 13500],
        ['Samosa', 2, 6000],
      ],
      charges: [
        ['tax', 975],
        ['service', 25], // the round off we added
      ],
      totalPaise: 20500,
      warnings: 1, // "Added a round off..."
    },
  },
  {
    name: 'a misread price: totals do not add up -> warning',
    text: `
Dosa Corner
Masala Dosa 1 120.00
Filter Coffee 2 80.00
Total 260.00
`,
    expect: {
      items: [
        ['Masala Dosa', 1, 12000],
        ['Filter Coffee', 2, 8000],
      ],
      charges: [],
      totalPaise: 26000,
      warnings: 1, // off by Rs 60
    },
  },
  // REAL photo (Blueleaf Bistro), exact Tesseract output. The receipt prints
  // "₹538.00", and OCR reads the ₹ as "3" (raw photo) or "7" (after
  // preprocessing), or as "%" on the total. Also: "2 x Name" qty first, and
  // "Paneer Butter Masala" wrapped onto two lines.
  ...[
    ['raw', '3538.00', '%4,303.46'],
    ['preprocessed', '7538.00', '4,303.46'],
  ].map(([kind, dosa, total]) => ({
    name: `real photo, ₹ read as a digit (${kind}): fixed using the totals`,
    text: `
Blueleaf Bistro
101 Riverfront Lane, Chennai,
Tamil Nadu 793531
CONTACT NO: 6442410514

Date:       Time: 15:46   Table: 13
21/12/2025

RECEIPT NO       INV-2026-6016
CUSTOMER -         Aarav Singh
PAYMENT                   cash
MODE -

2 x Masala Dosa        ${dosa}
3 x Veg Biryani        3747.00
1 x Paneer Butter      3295.00
Masala

2 x Veg Biryani        3790.00
2 x Hakka Noodles      3878.00
1 x Butter Naan        3399.00
SUBTOTAL:            33,647.00
CGST (9%):             3328.23
SGST (9%):             3328.23
TOTAL:               ${total}

THANK YOU. VISIT AGAIN.
THANK YOU
`,
    expect: {
      merchant: 'Blueleaf Bistro',
      date: '2025-12-21',
      items: [
        ['Masala Dosa', 2, 53800],
        ['Veg Biryani', 3, 74700],
        ['Paneer Butter Masala', 1, 29500],
        ['Veg Biryani', 2, 79000],
        ['Hakka Noodles', 2, 87800],
        ['Butter Naan', 1, 39900],
      ],
      charges: [
        ['tax', 32823],
        ['tax', 32823],
      ],
      totalPaise: 430346,
      warnings: 1, // "The ₹ sign was read as a digit on 9 amounts..."
    },
  })),
];
