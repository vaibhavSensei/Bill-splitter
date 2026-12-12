// A ready-made bill for trying the app quickly ("Load sample" button).
// Same numbers as server/data/sample-bill.json.
export const sampleBill = {
  merchant: 'Spice Garden Restaurant',
  people: [
    { id: 'p1', name: 'Rahul' },
    { id: 'p2', name: 'Priya' },
    { id: 'p3', name: 'Amit' },
  ],
  items: [
    { id: 'i1', name: 'Paneer Butter Masala', qty: 1, pricePaise: 28000, claimedBy: ['p1', 'p2'] },
    { id: 'i2', name: 'Butter Naan', qty: 4, pricePaise: 20000, claimedBy: ['p1', 'p2', 'p3'] },
    { id: 'i3', name: 'Veg Biryani', qty: 1, pricePaise: 24000, claimedBy: ['p3'] },
    { id: 'i4', name: 'Coke', qty: 2, pricePaise: 12000, claimedBy: ['p1', 'p3'] },
    { id: 'i5', name: 'Gulab Jamun', qty: 1, pricePaise: 12000, claimedBy: ['p2'] },
  ],
  charges: [
    { id: 'c1', type: 'service', label: 'Service Charge @5%', amountPaise: 4800 },
    { id: 'c2', type: 'tax', label: 'CGST @2.5%', amountPaise: 2400 },
    { id: 'c3', type: 'tax', label: 'SGST @2.5%', amountPaise: 2400 },
  ],
  totalPaise: 105600,
  payee: { upiId: '', personId: 'p1', name: '' },
};
