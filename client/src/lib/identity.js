// What this browser remembers about each shared bill (localStorage):
//   - who "I" am on that bill (a person id), so you don't have to choose every time
//   - the admin token, if this browser created the bill
// There are no accounts: the browser remembers you, like a guest checkout.

const meKey = (shareId) => `billsplit:me:${shareId}`;
const adminKey = (shareId) => `billsplit:admin:${shareId}`;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode / storage blocked
  }
}
function write(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* ignore: the app still works, it just won't remember */
  }
}

export const getMe = (shareId) => read(meKey(shareId));
export const setMe = (shareId, personId) => write(meKey(shareId), personId);
export const getAdminToken = (shareId) => read(adminKey(shareId));
export const setAdminToken = (shareId, token) => write(adminKey(shareId), token);

/** The share link for a bill, e.g. http://192.168.1.5:5173/b/x7Kp2mQaB1c */
export const shareUrl = (shareId) => `${window.location.origin}/b/${shareId}`;

/** "/b/<shareId>" -> shareId, otherwise null */
export function shareIdFromPath(pathname) {
  const m = /^\/b\/([\w-]{6,32})\/?$/.exec(pathname);
  return m ? m[1] : null;
}
