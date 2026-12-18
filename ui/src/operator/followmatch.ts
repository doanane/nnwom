// Deciding, from the words heard, whether a slide has been sung. No screen
// or microphone here, so it can be tested on its own.

export type ShownState = { current?: { lines: string[] } | null; next?: { lines: string[] } | null };
export type TimedSlide = { lines: string[]; in_order: boolean; section_index: number };

const MOST_SUNG = 0.6; // share of a slide's words heard before "done" counts
const MATCH = 0.75; // share of the ending (or beginning) words that must be heard
const ENDING_HEARD = 0.6; // share of the ending that must be heard to leave a slide
const WINDOW_EXTRA = 4; // heard words looked at beyond the length of what is sought

/** Lowercase words with accents and Ghanaian letters flattened. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ɛ/g, "e")
    .replace(/ɔ/g, "o")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** The same word, allowing one wrong, missing or extra letter in a long word. */
function same(a: string, b: string) {
  if (a === b) return true;
  const gap = a.length - b.length;
  if (a.length < 5 || b.length < 5 || Math.abs(gap) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (gap === 0) return a.slice(i + 1) === b.slice(i + 1);
  return gap > 0 ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

/** What share of the `target` words appear among the `heard` words. */
export function coverage(heard: string[], target: string[]) {
  if (!target.length) return 0;
  const pool = [...heard];
  let found = 0;
  for (const word of target) {
    const at = pool.findIndex((candidate) => same(candidate, word));
    if (at >= 0) {
      found += 1;
      pool.splice(at, 1);
    }
  }
  return found / target.length;
}

/** The words at one end of a slide: enough lines to make about four words. */
export function edge(lines: string[], fromEnd: boolean) {
  const taken: string[] = [];
  for (const line of fromEnd ? [...lines].reverse() : lines) {
    const found = wordsOf(line);
    if (fromEnd) taken.unshift(...found);
    else taken.push(...found);
    if (taken.length >= 4) break;
  }
  return taken;
}

/** Have the last words of the current slide been heard (so it can be left)? */
export function heardEnding(state: ShownState, heard: string[], used: number) {
  const ending = edge(state.current?.lines ?? [], true);
  const tail = heard.slice(used);
  const all = (state.current?.lines ?? []).flatMap(wordsOf);
  if (!ending.length || !tail.length || tail.length < MOST_SUNG * all.length) return false;
  return coverage(tail.slice(-(ending.length + WINDOW_EXTRA)), ending) >= ENDING_HEARD;
}

/** 0 to 1: how much of the current slide's words have been heard. */
export function progress(state: ShownState, heard: string[], used: number) {
  const all = (state.current?.lines ?? []).flatMap(wordsOf);
  return all.length ? Math.min(1, coverage(heard.slice(used), all)) : 0;
}

/**
 * Should the screen move on? `heard` is everything heard in this session and
 * `used` how much of it belongs to earlier slides. Returns true or false.
 */
export function shouldAdvance(state: ShownState, heard: string[], used: number) {
  const current = state.current?.lines ?? [];
  const next = state.next?.lines ?? [];
  if (!next.length || !current.length) return false;
  const tail = heard.slice(used);
  const all = current.flatMap(wordsOf);
  const ending = edge(current, true);
  const beginning = edge(next, false);
  if (!tail.length || !ending.length) return false;

  const done =
    tail.length >= MOST_SUNG * all.length &&
    coverage(tail.slice(-(ending.length + WINDOW_EXTRA)), ending) >= MATCH;
  // The next slide has begun, unless it opens with words this slide also has.
  const begun =
    beginning.length >= 3 &&
    coverage(tail.slice(-(beginning.length + WINDOW_EXTRA)), beginning) >= MATCH &&
    coverage(all, beginning) < MATCH;
  return done || begun;
}

// ---- how long a slide takes to sing

const SECONDS_BASE = 1.2; // taking a breath and starting a line
const SECONDS_PER_WORD = 0.6; // a little under two words a second, as in worship
const SECONDS_MIN_LINE = 3; // even "Hallelujah" is held a while
const SECONDS_COMMA = 0.3; // a small pause after a comma
const SECONDS_STOP = 0.6; // a longer one after a full stop, ? or !
const SECONDS_VERSE_END = 1.5; // the pause between a verse and the next part
const SECONDS_MIN_SLIDE = 4;

/**
 * About how many seconds a slide stays on screen while sung. A line takes longer
 * the more words it has; a verse end adds a pause. `perLine` (seconds) replaces
 * the estimate when the operator knows better.
 */
export function slideSeconds(lines: string[], { perLine = 0, endsSection = false } = {}) {
  let total = 0;
  for (const line of lines) {
    const count = wordsOf(line).length;
    if (!count) continue;
    if (perLine) {
      total += perLine;
      continue;
    }
    total += Math.max(SECONDS_MIN_LINE, SECONDS_BASE + SECONDS_PER_WORD * count);
    if (/[,;:]["')\]]*\s*$/.test(line)) total += SECONDS_COMMA;
    else if (/[.?!]["')\]]*\s*$/.test(line)) total += SECONDS_STOP;
  }
  if (endsSection) total += SECONDS_VERSE_END;
  return Math.max(SECONDS_MIN_SLIDE, total);
}

// ---- the timeline: when each slide starts

/**
 * Seconds from the start of the song to the start of each slide. `synced` holds
 * the times known from a recording (null where not known); the rest are worked
 * out from the words. Slides the song's order leaves out are never reached.
 */
export function buildStarts(slides: TimedSlide[], synced: (number | null)[] | null | undefined, perLine = 0, delay = 0): number[] {
  const starts: number[] = new Array(slides.length).fill(Infinity);
  const played = slides.map((_, i) => i).filter((i) => slides[i].in_order);
  let clock = 0;
  let before: number | null = null;
  played.forEach((i, n) => {
    const following = slides[played[n + 1]];
    const duration = slideSeconds(slides[i].lines, {
      perLine,
      endsSection: following ? following.section_index !== slides[i].section_index : false,
    });
    let start = typeof synced?.[i] === "number" ? synced[i] : clock;
    // `delay` makes every slide after the first appear that many seconds later
    // (or earlier, if negative): a recording is rarely sung exactly as made.
    if (before !== null) start += delay;
    if (before !== null && start < starts[before] + 1) start = starts[before] + 1;
    starts[i] = start;
    clock = start + duration;
    before = i;
  });
  return starts;
}

/** The slide that should be showing at `position` seconds, never one before `current`. */
export function targetSlide(starts: number[], current: number, position: number, lead = 0.3) {
  let target = current;
  for (let i = current + 1; i < starts.length; i++) {
    if (starts[i] - lead > position) break;
    target = i;
  }
  return target;
}

/**
 * A new tempo (1 is the speed of the recording) from one point the operator
 * showed to be exactly right: `songSeconds` of the song took `wallSeconds`.
 * It moves half way there, so one late press does not upset it.
 */
export function learnRate(rate: number, songSeconds: number, wallSeconds: number) {
  if (wallSeconds < 3 || songSeconds <= 0) return rate;
  const ideal = songSeconds / wallSeconds;
  if (ideal < 0.7 || ideal > 1.4) return rate; // a slip or a skipped slide
  return Math.max(0.8, Math.min(1.25, 0.5 * rate + 0.5 * ideal));
}
