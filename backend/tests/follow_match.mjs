import { shouldAdvance, wordsOf } from "../../frontend/operator/panels/followmatch.js";
const slide = (lines) => ({ lines });
const state = (cur, next) => ({ current: slide(cur), next: next && slide(next) });
const A = ["I have escaped from the patterns of my father's house", "I have escaped from the rubbish in my lineage", "I have escaped from the patterns of my father's house", "I have escaped from the rubbish in my lineage"];
const B = ["Have you escaped?", "I have escaped from the patterns of my father's house", "I have escaped from the rubbish in my lineage", "Have you escaped?"];
const cases = [
  ["whole slide sung exactly -> advance", state(A, B), A.join(" "), true],
  ["slide sung with 2 misheard words -> advance", state(A, B), A.join(" ").replace("patterns", "pattern").replace("rubbish", "rubbing"), true],
  ["only the first half sung (repeated lines) -> stay", state(A, B), A.slice(0, 2).join(" "), false],
  ["nothing heard -> stay", state(A, B), "", false],
  ["unrelated words -> stay", state(A, B), "baby you are the shape of my heart in love with the shape of you", false],
  ["last slide -> stay", state(A, null), A.join(" "), false],
  ["next slide started (distinct opening) -> advance", state(["Amazing grace how sweet the sound", "That saved a wretch like me"], ["I once was lost but now am found", "Was blind but now I see"]), "grace how sweet i once was lost but now am found", true],
  ["a few words of the slide only -> stay", state(["Amazing grace how sweet the sound", "That saved a wretch like me"], ["I once was lost but now am found"]), "amazing grace how", false],
];
let bad = 0;
for (const [name, st, heard, want] of cases) {
  const got = shouldAdvance(st, wordsOf(heard), 0);
  console.log(got === want ? "ok  " : "FAIL", name, "->", got);
  if (got !== want) bad++;
}

if (bad) process.exitCode = 1;

// ---- how long a slide takes

import { slideSeconds } from "../../frontend/operator/panels/followmatch.js";
const six = "Amazing grace, how sweet the sound";
const timing = [
  ["two 6-word lines take 8 to 13 s", () => { const s = slideSeconds([six, six]); return s >= 8 && s <= 13; }],
  ["five lines take longer than two", () => slideSeconds(Array(5).fill(six)) > slideSeconds([six, six]) * 2],
  ["longer lines take longer", () => slideSeconds(["a b c d e f g h i j"]) > slideSeconds(["a b c"])],
  ["a one-word line is held at least 4 s", () => slideSeconds(["Hallelujah"]) >= 4],
  ["a verse end adds a pause", () => slideSeconds([six], { endsSection: true }) > slideSeconds([six])],
  ["seconds per line replaces the estimate", () => slideSeconds([six, six, six], { perLine: 4 }) === 12],
  ["empty lines count for nothing", () => slideSeconds([six, "", "  "]) === slideSeconds([six])],
];
for (const [name, test] of timing) {
  const ok = test();
  console.log(ok ? "ok  " : "FAIL", name);
  if (!ok) process.exitCode = 1;
}

// ---- the timeline

import { buildStarts, learnRate, targetSlide } from "../../frontend/operator/panels/followmatch.js";
const verse = (label, n) => ({ section_index: label, in_order: true, lines: Array(n).fill(six) });
const slides = [verse(0, 2), verse(0, 2), verse(1, 2), { ...verse(2, 2), in_order: false }];
const est = buildStarts(slides, null);
const syn = buildStarts(slides, [12.5, 22.25, null, null]);
const clock = [
  ["estimated times start at 0 and rise", () => est[0] === 0 && est[1] > est[0] && est[2] > est[1]],
  ["a slide the order leaves out is never reached", () => est[3] === Infinity],
  ["synced times are used as given", () => syn[0] === 12.5 && syn[1] === 22.25],
  ["unknown ones follow on from the last known", () => syn[2] > 22.25 && syn[2] < 40],
  ["times always rise", () => buildStarts(slides, [30, 10, 20, null]).every((v, i, a) => i === 0 || v > a[i - 1])],
  ["before the next slide: stay", () => targetSlide([0, 10, 20], 0, 5) === 0],
  ["when it is due: next slide", () => targetSlide([0, 10, 20], 0, 9.8) === 1],
  ["behind by two slides: catch up", () => targetSlide([0, 10, 20, 30], 0, 21) === 2],
  ["never goes back", () => targetSlide([0, 10, 20], 2, 1) === 2],
  ["never into a slide left out", () => targetSlide([0, 10, Infinity], 0, 999) === 1],
  ["a slower singer slows the tempo", () => { const r = learnRate(1, 10, 12.5); return r < 1 && r > 0.8; }],
  ["a faster singer speeds it up", () => learnRate(1, 10, 8) > 1],
  ["a press too soon teaches nothing", () => learnRate(1, 10, 1) === 1],
  ["the tempo stays within limits", () => learnRate(1.25, 10, 8) <= 1.25 && learnRate(0.8, 10, 12.5) >= 0.8],
  ["a press far off the pace is ignored", () => learnRate(1, 10, 3.5) === 1 && learnRate(1, 10, 25) === 1],
];
for (const [name, test] of clock) {
  const ok = test();
  console.log(ok ? "ok  " : "FAIL", name);
  if (!ok) process.exitCode = 1;
}

// ---- delay, and leaving a slide only after its end was heard

import { heardEnding } from "../../frontend/operator/panels/followmatch.js";
const later = buildStarts(slides, [10, 20, 30, null], 0, 2);
const more = [
  ["the delay shifts every slide but the first", () => later[0] === 10 && later[1] === 22 && later[2] === 32],
  ["a negative delay makes them earlier", () => buildStarts(slides, [10, 20, 30, null], 0, -3)[1] === 17],
  ["the delay never makes times fall", () => buildStarts(slides, [10, 11, 12, null], 0, -9).every((v, i, a) => i === 0 || v > a[i - 1])],
  ["last words heard: the slide may be left", () => heardEnding(state(A, B), wordsOf(A.join(" ")), 0)],
  ["only the first half heard: wait", () => !heardEnding(state(A, B), wordsOf("I have escaped from the patterns of my father's house"), 0)],
  ["nothing heard: wait", () => !heardEnding(state(A, B), [], 0)],
];
for (const [name, test] of more) {
  const ok = test();
  console.log(ok ? "ok  " : "FAIL", name);
  if (!ok) process.exitCode = 1;
}
