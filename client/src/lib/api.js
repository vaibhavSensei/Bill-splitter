// Talks to the Node server. In development, Vite sends /api to :4000
// (see vite.config.js).

export async function requestSplit(bill, options) {
  let res;
  try {
    res = await fetch('/api/split', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bill, options }),
    });
  } catch {
    throw new Error('Could not reach the server. Is it running? (cd server && npm start)');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? `Server error (${res.status})`);
  }
  return data;
}
