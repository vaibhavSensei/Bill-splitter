import { describe, it, expect } from 'vitest';
import { matchItems, words, wordsMatch } from './matchItems.js';

const items = [
  { id: 'i1', name: 'Paneer Butter Masala' },
  { id: 'i2', name: 'Butter Naan' },
  { id: 'i3', name: 'Veg Biryani' },
  { id: 'i4', name: 'Coke' },
  { id: 'i5', name: 'Gulab Jamun' },
  { id: 'i6', name: 'Garlic Naan' },
];
const strongIds = (text) => matchItems(text, items).filter((m) => m.strong).map((m) => m.itemId).sort();
const allIds = (text) => matchItems(text, items).map((m) => m.itemId).sort();

describe('matchItems', () => {
  it('matches a casual message to items', () => {
    expect(strongIds('I had the paneer, biryani and a coke')).toEqual(['i1', 'i3', 'i4']);
  });

  it('handles plurals, typos and Hinglish filler words', () => {
    expect(strongIds('maine panner aur 2 cokes liya')).toEqual(['i1', 'i4']);
    expect(strongIds('gulab jamuns')).toEqual(['i5']);
    expect(strongIds('biriyani')).toEqual(['i3']); // one letter extra
  });

  it('a word shared by several items is only a suggestion', () => {
    // "naan" is in Butter Naan AND Garlic Naan: suggest both, tick neither
    expect(strongIds('naan')).toEqual([]);
    expect(allIds('naan')).toEqual(['i2', 'i6']);
    // naming the whole item makes it strong
    expect(strongIds('butter naan')).toContain('i2');
    expect(strongIds('garlic naan')).toEqual(['i6']);
  });

  it('returns nothing for unrelated or empty text', () => {
    expect(matchItems('', items)).toEqual([]);
    expect(matchItems('just water for me', items)).toEqual([]);
    expect(matchItems('2 3 4', items)).toEqual([]);
  });

  it('helpers: words() drops filler and plurals; wordsMatch() allows short forms', () => {
    expect(words('I had 2 Naans & the Cokes!')).toEqual(['naan', 'coke']);
    expect(wordsMatch('choc', 'chocolate')).toBe(true);
    expect(wordsMatch('cola', 'coke')).toBe(false);
    expect(wordsMatch('tea', 'teak')).toBe(false); // too short to guess
  });
});
