// "Type what you had, like you'd text it": matches a message such as
//   "I had the panner, 2 naans and a coke"
// to the receipt's items, so people don't have to hunt through a long list.
//
// No AI needed for this: it compares words, allowing
//   - plurals ("naans" = "naan")
//   - small typos ("panner" = "paneer", one letter different)
//   - short forms ("choc" = "chocolate", 4+ letters at the start)
// A word that appears in only ONE item ("paneer") is a strong signal; a word
// shared by several items ("butter" in Butter Naan and Paneer Butter Masala)
// is weak, so on its own it only suggests those items, it doesn't tick them.

const STOP_WORDS = new Set(
  ('i me my we you he she they it a an the and or of with had have ate got took ordered order some ' +
    'also plus one two three four five six seven eight nine ten half full plate plates piece pieces pcs ' +
    'glass cup mine just only too both each extra please aur bhi ek do teen maine liya khaya tha thi hai ka ki ke')
    .split(' ')
);

export function words(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^\d+$/.test(w) && !STOP_WORDS.has(w))
    .map(singular);
}

function singular(w) {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(ch|sh|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** At most one letter different (insert, delete or change)? */
function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function wordsMatch(said, itemWord) {
  if (said === itemWord) return true;
  if (said.length >= 4 && itemWord.startsWith(said)) return true; // "choc" -> "chocolate"
  if (itemWord.length >= 4 && said.startsWith(itemWord)) return true; // "paneers" handled, "cokes"...
  if (said.length >= 5 && itemWord.length >= 5 && oneEditApart(said, itemWord)) return true; // typos
  return false;
}

/**
 * @returns {Array<{ itemId: string, strong: boolean }>} best matches first.
 *   strong = confident enough to tick automatically; weak = just a suggestion.
 */
export function matchItems(text, items) {
  const said = words(text);
  if (said.length === 0) return [];

  const itemWords = items.map((it) => [...new Set(words(it.name))]);
  // how many items each word appears in (1 = distinctive)
  const usage = new Map();
  for (const ws of itemWords) for (const w of ws) usage.set(w, (usage.get(w) ?? 0) + 1);

  const results = [];
  items.forEach((item, k) => {
    const ws = itemWords[k];
    if (ws.length === 0) return;
    const hits = ws.filter((w) => said.some((s) => wordsMatch(s, w)));
    if (hits.length === 0) return;

    const distinctiveHit = hits.some((w) => usage.get(w) === 1 && w.length >= 3);
    const allHit = hits.length === ws.length;
    results.push({ itemId: item.id, strong: distinctiveHit || allHit, score: hits.length / ws.length });
  });

  return results
    .sort((a, b) => Number(b.strong) - Number(a.strong) || b.score - a.score)
    .map(({ itemId, strong }) => ({ itemId, strong }));
}
