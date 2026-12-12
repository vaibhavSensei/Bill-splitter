// Talks to the Node server. In development, Vite sends /api to :4000
// (see vite.config.js).

async function call(method, url, body, { adminToken } = {}) {
  const headers = {};
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (adminToken) headers['X-Admin-Token'] = adminToken;

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the server. Is it running? (cd server && npm start)');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `Server error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---- split on one phone ----
export const requestSplit = (bill, options) => call('POST', '/api/split', { bill, options });

// ---- receipt scanning (OCR) ----
export function scanReceipt(file) {
  const form = new FormData();
  form.append('receipt', file);
  return call('POST', '/api/receipts/scan', form);
}

// ---- group mode ----
const base = (shareId) => `/api/bills/${encodeURIComponent(shareId)}`;

export const createSharedBill = (bill) => call('POST', '/api/bills', { bill });
export const getSharedBill = (shareId) => call('GET', base(shareId));
export const getSharedSplit = (shareId) => call('GET', `${base(shareId)}/split`);
export const joinBill = (shareId, name) => call('POST', `${base(shareId)}/people`, { name });
export const setClaim = (shareId, itemId, personId, claimed) =>
  call('POST', `${base(shareId)}/claims`, { itemId, personId, claimed });
export const setPaid = (shareId, personId, paid) =>
  call('POST', `${base(shareId)}/paid`, { personId, paid });

// admin only (the creator's browser has the token)
export const updateBill = (shareId, patch, adminToken) =>
  call('PATCH', base(shareId), patch, { adminToken });
export const removePerson = (shareId, personId, adminToken) =>
  call('DELETE', `${base(shareId)}/people/${encodeURIComponent(personId)}`, undefined, { adminToken });
