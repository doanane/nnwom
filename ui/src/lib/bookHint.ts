/** Book names for the type-ahead on the Bible boxes. */
const BOOKS = [
  "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth",
  "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther",
  "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah", "Lamentations", "Ezekiel",
  "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah", "Haggai",
  "Zechariah", "Malachi", "Matthew", "Mark", "Luke", "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians",
  "Galatians", "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy",
  "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John",
  "Jude", "Revelation",
];

// When a few letters fit several books, the one read most often comes first.
const FIRST = ["John", "Matthew", "Mark", "Luke", "Acts", "Romans", "Psalms", "Proverbs", "Isaiah", "Jeremiah", "Genesis", "Revelation", "Philippians", "Hebrews"];

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

function rank(name: string): number {
  const at = FIRST.indexOf(name.replace(/^\d\s/, ""));
  return at < 0 ? FIRST.length : at;
}

/** Books that begin with what has been typed, the likeliest first. */
export function booksFor(typed: string): string[] {
  const key = squash(typed.replace(/^(\d)(st|nd|rd)\b/i, "$1"));
  if (!key) return [];
  return BOOKS.map((name, order) => ({ name, order }))
    .filter(({ name }) => squash(name).startsWith(key))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.order - b.order)
    .map(({ name }) => name);
}

/** The words typed so far, when they are still only the start of a book name. */
export function bookPart(text: string): string {
  return /^\s*[1-3]?\s*[A-Za-z][A-Za-z. ]*$/.test(text) || /^\s*[1-3]\s*$/.test(text) ? text.replace(/^\s+/, "") : "";
}

/** The rest of the likeliest book, to show greyed after what has been typed. */
export function bookRest(text: string): string {
  const part = bookPart(text);
  if (!part || /\s$/.test(part)) return "";
  const best = booksFor(part)[0];
  if (!best) return "";
  const typed = squash(part);
  let used = 0;
  let at = 0;
  while (at < best.length && used < typed.length) {
    if (/[a-z0-9]/i.test(best[at])) used += 1;
    at += 1;
  }
  return best.slice(at);
}

/** Typing a space after part of a book name finishes the name: "phil " becomes "Philippians ". */
export function finishBook(next: string, before: string): string {
  if (!/\s$/.test(next) || next.length <= before.length) return next;
  const part = next.replace(/\s+$/, "");
  const books = booksFor(part);
  if (!books.length || !bookPart(part)) return next;
  // A lone "2" or "1" is the start of a numbered book, not a finished one.
  if (/^[1-3]$/.test(part.trim())) return next;
  return `${books[0]} `;
}
