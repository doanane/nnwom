/** Asks the Bible tab to open at a place: a whole chapter with one verse chosen, ready to project. */
export type BibleGo = { book: string; chapter: number; first: number; last: number };

let wanted: BibleGo | null = null;

export function goToBible(place: BibleGo) {
  wanted = place;
  window.dispatchEvent(new Event("nnwom-bible-go"));
}

/** The place asked for, once. */
export function takeBibleGo(): BibleGo | null {
  const place = wanted;
  wanted = null;
  return place;
}
