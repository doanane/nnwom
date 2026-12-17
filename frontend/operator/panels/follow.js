// Automatic slides, like synced lyrics. A clock follows the song and the slide
// that belongs to the clock is shown. The aim is that every line is sung before
// its slide is left, so when in doubt the slide stays a little longer:
//  - times come from the recording's synced lyrics when they are found (free,
//    online), from the operator's own "Teach it" run, or else from the words;
//  - the operator can set a delay (and a time for each line) for the song;
//  - with the microphone, a slide is not left until its last words were heard
//    (unless it is well overdue);
//  - the screen is only ever moved forward, and jumps to catch up;
//  - a slide changed by hand tells the clock where the song is.

import { $, api, attempt, live, shared, toast } from "../core/common.js";
import { openSyncSong } from "../dialogs/syncsong.js";
import { listen } from "../library/listen.js";
import {
  buildStarts,
  heardEnding,
  learnRate,
  progress,
  shouldAdvance,
  slideSeconds,
  targetSlide,
  wordsOf,
} from "./followmatch.js";

const TICK = 250; // how often the clock is looked at, in milliseconds
const LEAD = 0; // slides never appear before the clock says
const DURATION = 10 * 60_000; // a microphone session; a new one starts after it
const SPACING = 1200; // least time between two moves heard, in milliseconds
const NO_WORDS_AFTER = 8000; // silence this long deserves an explanation
const MIC_ALIVE = 10_000; // words heard this recently mean the microphone works
const GRACE = 5; // seconds a slide may be overdue while its end is awaited
const SHOWN_WORDS = 5; // heard words shown on screen
const WAIT_FOR_MOVE = 2000; // how long our own move may take to show
const NUDGE = 5; // seconds the -5s and +5s buttons move the song by
const STEP = 0.5; // seconds a Timing button changes a value by

let stop = null; // stops the microphone while following
let following = false;
let mode = "time"; // time, words or both
let usualPerLine = 0; // seconds a line from Settings, or 0 to work it out
let engines = null;
let words = []; // everything heard in this listening session
let consumed = 0; // heard words already used up by earlier slides
let seen = null; // where the screen was when we last looked
let movedAt = 0;
let warned = false;
let startedAt = 0;
let lastWordAt = 0;
let ticker = null;
let lastTick = 0;
let saveTimer = null;

// The clock: `position` is seconds from the start of the song.
let song = null; // what is known about the song on screen (see setSong)
let loading = null; // the song id being loaded
let anchorPos = 0;
let anchorAt = 0;
let paused = false; // the operator paused it
let frozen = false; // the screen is not showing words, so time stands still
let expect = null; // a move we asked for: { id, index, until }
let truth = null; // the last moment the operator showed to be right

// Teaching a song its timing: the operator presses Next as each slide starts.
let teaching = false;
let taps = []; // { index, time, text }
let activeMs = 0; // time that counts towards the taught times

export const isFollowing = () => following;

/** The timing of a song was saved elsewhere; the song on Auto takes it up. */
export function timingChanged(id, timing) {
  if (following && song?.id === id) {
    setSong(id, timing);
    showStatus();
  }
}

// What the laptop tells the phones about the automatic slides.
let sentAt = 0;
let sentStatus = "";

function publishStatus(text, force = false) {
  const body = { on: following, paused, text };
  const key = JSON.stringify(body);
  if (key === sentStatus || (!force && Date.now() - sentAt < 1000)) return;
  sentStatus = key;
  sentAt = Date.now();
  api("PUT", "/follow", body).catch(() => {});
}

const byTime = () => mode !== "words";
const byWords = () => mode !== "time";
const placeOf = (state) => (state ? `${state.song_id}|${state.slide_index}` : null);

/** Is the screen showing a song's words that this may move on? */
function movable(state) {
  return Boolean(
    state &&
      state.current &&
      state.next &&
      !state.media &&
      state.mode !== "live_type" &&
      !state.black &&
      !state.logo &&
      !state.clear &&
      !state.countdown_end,
  );
}

function position(now = Date.now()) {
  if (paused || frozen || !song) return anchorPos;
  return anchorPos + ((now - anchorAt) / 1000) * song.rate;
}

function setClock(pos, learn = false) {
  const now = Date.now();
  anchorPos = pos;
  anchorAt = now;
  truth = learn && !paused && !frozen ? { at: now, pos } : null;
}

/** The song's clock is at the start of slide `index` (or of the music, for slide 1). */
function anchorTo(index, { learn = false, begin = false } = {}) {
  const start = song?.starts[index];
  if (!Number.isFinite(start)) return;
  if (learn && truth && start > truth.pos) {
    const was = song.rate;
    song.rate = learnRate(was, start - truth.pos, (Date.now() - truth.at) / 1000);
    if (song.rate !== was) saveAdjust();
  }
  // Slide 1 starts when the music does, ahead of its first line.
  setClock(begin && index === 0 ? 0 : start, true);
}

/** Keep what was set for this song (tempo, delay, time for each line). */
function saveAdjust() {
  clearTimeout(saveTimer);
  const { id, rate, delay, perLine } = song;
  saveTimer = setTimeout(
    () =>
      attempt(() =>
        api("PATCH", `/songs/${id}/timing`, { tempo: rate, delay, per_line: perLine }),
      ),
    800,
  );
}

// ---- loading a song's timing

function rebuild() {
  song.starts = buildStarts(
    song.slides,
    song.synced,
    song.perLine || usualPerLine,
    song.delay,
  );
}

function setSong(id, timing) {
  song = {
    id,
    slides: timing.slides,
    synced: timing.starts,
    source: timing.source,
    rate: timing.tempo || 1,
    delay: Number(timing.delay) || 0,
    perLine: Number(timing.per_line) || 0,
    starts: [],
  };
  rebuild();
}

async function loadSong(state) {
  const id = state.song_id;
  loading = id;
  const timing = await attempt(() => api("GET", `/songs/${id}/timing`));
  if (!following || loading !== id || !timing) return;
  setSong(id, timing);
  const now = shared.live;
  anchorTo(now?.song_id === id ? now.slide_index : 0, { begin: true });
  showStatus();
  if (!timing.starts && navigator.onLine) fetchTiming(id);
}

/** Ask for the song's real timing online, once, while the song is playing. */
async function fetchTiming(id) {
  loading = `fetch:${id}`;
  showStatus();
  const timing = await attempt(() => api("POST", `/songs/${id}/timing/fetch`));
  loading = null;
  if (!following || !timing || song?.id !== id || !timing.starts) return showStatus();
  const index = shared.live?.song_id === id ? shared.live.slide_index : 0;
  const was = position();
  setSong(id, timing);
  // Still in the opening slide: the time since the start is still right.
  if (index === 0) setClock(was);
  else anchorTo(index);
  toast("Timing found for this song.");
  showStatus();
}

// ---- the clock moves the slides

/** May the screen leave the current slide for `target`? Only after its end was sung. */
function endSung(state, due) {
  const hearing = lastWordAt && Date.now() - lastWordAt < MIC_ALIVE;
  if (!byWords() || !hearing) return true; // nothing is heard: the clock decides
  if (heardEnding(state, words, consumed)) return true;
  return position() - due > GRACE * song.rate; // far overdue: do not wait forever
}

// ---- the word being sung

let marked = ""; // the word last sent to the screens
let markedAt = 0;
const PAUSE_WORD = /[,.;:!?)]$/; // a pause after the word

/**
 * Which word of the slide is being sung: the slide's time is shared among its
 * words by their length, with a little extra after a comma or full stop.
 * Only when the setting is on; the screens colour the word.
 */
function sendHighlight(state) {
  if (!shared.settings?.highlight_words) return;
  const lines = state.current?.lines ?? [];
  const start = song.starts[state.slide_index];
  if (!lines.length || !Number.isFinite(start)) return;
  let end = song.starts[state.slide_index + 1];
  if (!Number.isFinite(end) || end <= start) end = start + lines.length * estimatedPerLine();
  const progress = (position() - start) / (end - start);
  let line = 0;
  let word = -1;
  if (progress >= 0) {
    const parts = lines.flatMap((text, number) =>
      text
        .split(/\s+/)
        .filter(Boolean)
        .map((w, index) => ({ line: number, word: index, weight: w.length + (PAUSE_WORD.test(w) ? 3 : 1) })),
    );
    const total = parts.reduce((sum, part) => sum + part.weight, 0);
    let reached = Math.min(progress, 0.999) * total;
    const chosen = parts.find((part) => (reached -= part.weight) < 0) ?? parts.at(-1);
    if (chosen) ({ line, word } = chosen);
  }
  const key = `${state.song_id}|${state.slide_index}|${line}|${word}`;
  if (key === marked && Date.now() - markedAt < 700) return; // says it again, for a screen that was redrawn
  marked = key;
  markedAt = Date.now();
  api("POST", "/live/highlight", {
    song_id: state.song_id,
    slide_index: state.slide_index,
    line,
    word,
  }).catch(() => {});
}

function tick() {
  const now = Date.now();
  const gap = lastTick ? now - lastTick : 0;
  lastTick = now;
  if (!following || !byTime() || !song) return;
  if (!paused) activeMs += gap;
  if (teaching) return; // the operator moves the slides, and they are timed
  const state = shared.live;
  if (!state || state.song_id !== song.id) return;
  const showing = movable(state);
  if (!showing && !frozen && !paused) {
    anchorPos = position(); // black screen, logo, countdown...: time stands still
    frozen = true;
  } else if (showing && frozen) {
    frozen = false;
    anchorAt = Date.now();
    truth = null;
  }
  if (showing && !paused && !frozen) sendHighlight(state);
  if (!showing || paused || (expect && now < expect.until)) return;
  const target = targetSlide(song.starts, state.slide_index, position(), LEAD);
  if (target <= state.slide_index) return;
  if (!endSung(state, song.starts[state.slide_index + 1])) return;
  expect = { id: state.song_id, index: target, until: now + WAIT_FOR_MOVE };
  live("goto", { song_id: state.song_id, slide_index: target });
}

/** Called whenever the live screen changes, by us or by the operator. */
export function noteState(state) {
  if (!following) return;
  const place = placeOf(state);
  if (place === seen) return showStatus();
  seen = place;
  consumed = words.length; // words heard so far belong to earlier slides
  if (byTime()) {
    const ours =
      expect && expect.id === state.song_id && expect.index === state.slide_index;
    expect = null;
    if (!song || song.id !== state.song_id) {
      if (teaching) finishTeaching();
      song = null;
      if (state.song_id && loading !== state.song_id) loadSong(state);
    } else if (teaching) {
      tap(state.slide_index);
    } else if (!ours && state.current) {
      anchorTo(state.slide_index, { learn: true }); // the operator knows best
    }
  }
  showStatus();
}

// ---- teaching a song its timing

function tap(index) {
  const last = taps.at(-1)?.index ?? 0;
  if (index <= last || !song.slides[index]) return;
  taps.push({ index, time: activeMs / 1000, text: song.slides[index].lines[0] });
}

async function finishTeaching() {
  const id = song?.id;
  const got = taps;
  teaching = false;
  taps = [];
  if (!id) return;
  if (got.length < 2) {
    toast("Not saved: press Next as each new slide starts.", true);
    return showStatus();
  }
  const body = { taps: got.map(({ time, text }) => ({ time, text })) };
  const timing = await attempt(() => api("POST", `/songs/${id}/timing/taught`, body));
  if (timing && song?.id === id) {
    setSong(id, timing);
    toast("Saved. Auto will now move this song at your times.");
  }
  showStatus();
}

function toggleTeaching() {
  if (!song) return toast("Put the song on screen and start Auto first.", true);
  if (teaching) return finishTeaching();
  if (shared.live?.slide_index !== 0) {
    return toast("Go to the first slide, then press Teach it as the music starts.", true);
  }
  teaching = true;
  taps = [];
  activeMs = 0;
  paused = false;
  toast("Sing the song and press Next as each new slide starts. Press Save it at the end.");
  showStatus();
}

// ---- what the screen shows while following

function showStatus() {
  $("follow-status").hidden = !following;
  $("follow-controls").hidden = !following;
  if (!following) return;
  const state = shared.live;
  const waited = Date.now() - Math.max(lastWordAt, startedAt);
  const parts = [];
  if (!state?.current) parts.push("Put a song on screen to follow it.");
  else if (!state.next && !teaching) parts.push("Last slide.");
  else if (!movable(state) && !teaching) {
    parts.push("Paused: the screen is not showing the words.");
  } else {
    if (byTime()) {
      if (teaching) parts.push(`Teaching: press Next as each slide starts (${taps.length} so far)`);
      else if (paused) parts.push("Paused");
      else if (!song) parts.push("Getting the timing…");
      else {
        const left = (song.starts[state.slide_index + 1] - LEAD - position()) / song.rate;
        const late = left < 0 && byWords() && words.length;
        if (late) parts.push("waiting for the line to be sung");
        else if (Number.isFinite(left)) parts.push(`Next in ${Math.max(0, Math.ceil(left))}s`);
        parts.push(
          { LRCLIB: "synced timing", taught: "your timing" }[song.source] ??
            "estimated timing",
        );
      }
    }
    if (byWords()) {
      if (words.length) {
        const sung = Math.round(100 * progress(state, words, consumed));
        parts.push(`heard “${words.slice(-SHOWN_WORDS).join(" ")}” · ${sung}%`);
      } else if (waited > NO_WORDS_AFTER) parts.push("no words heard (earphones hide the song)");
      else parts.push("listening…");
    }
  }
  $("follow-text").textContent = parts.join(" · ");
  $("follow-text").title = parts.join(" · ");
  publishStatus(parts.join(" · "));
  $("follow-level").hidden = !byWords();
  $("follow-pause").textContent = paused ? "Resume" : "Pause";
  $("follow-pause").classList.toggle("on", paused);
  $("follow-timing").classList.toggle("on", !$("timing-pop").hidden);
  const label = teaching ? "Teaching" : byTime() ? "Auto slides" : "Following the singing";
  if (shared.live?.mode !== "live_type") $("live-mode").textContent = label;
  if (!$("timing-pop").hidden) showTiming();
}

function show(on) {
  $("follow").classList.toggle("on", on);
  if (!on) publishStatus("", true);
  if (!on) {
    $("timing-pop").hidden = true;
    if (shared.live?.mode !== "live_type") $("live-mode").textContent = "";
  }
  showStatus();
}

// ---- the Timing panel: the operator sets the seconds

/** About how many seconds a line takes on the slide now showing. */
function estimatedPerLine() {
  const lines = (shared.live?.current?.lines ?? []).filter((l) => l.trim());
  return lines.length ? slideSeconds(lines) / lines.length : 4;
}

function showTiming() {
  const synced = Boolean(song?.source);
  const sign = song?.delay < 0 ? "−" : "+";
  $("delay-value").textContent = `${sign}${Math.abs(song?.delay ?? 0).toFixed(1)}s`;
  $("perline-value").textContent = song?.perLine
    ? `${song.perLine.toFixed(1)}s`
    : `auto (about ${estimatedPerLine().toFixed(1)}s)`;
  for (const id of ["perline-less", "perline-more", "perline-auto"]) $(id).disabled = synced;
  $("timing-note").textContent = {
    LRCLIB:
      "Timing from the recording. If slides come too early, press + to hold them back.",
    taught: "Your own timing, taught by you. + and − move every slide later or earlier.",
  }[song?.source] ?? "Estimated from the words. Set the time for each line, or press Teach it.";
  $("timing-teach").textContent = teaching ? "Save it" : "Teach it";
  $("timing-teach").classList.toggle("on", teaching);
}

function changeDelay(step) {
  if (!song) return;
  const was = position();
  song.delay = Math.max(-30, Math.min(30, Math.round((song.delay + step * STEP) * 10) / 10));
  rebuild();
  setClock(was);
  saveAdjust();
  showStatus();
}

function changePerLine(step) {
  if (!song) return;
  const was = position();
  const from = song.perLine || Math.round(estimatedPerLine() * 2) / 2;
  song.perLine = Math.max(1, Math.min(30, Math.round((from + step * STEP) * 10) / 10));
  rebuild();
  setClock(was);
  saveAdjust();
  showStatus();
}

function perLineAuto() {
  if (!song) return;
  const was = position();
  song.perLine = 0;
  rebuild();
  setClock(was);
  saveAdjust();
  showStatus();
}

async function resetTiming() {
  if (!song) return;
  const id = song.id;
  await attempt(() => api("DELETE", `/songs/${id}/timing`));
  toast("This song's timing was reset.");
  song = null;
  if (shared.live?.song_id === id) loadSong(shared.live);
}

function toggleTimingPanel() {
  const pop = $("timing-pop");
  pop.hidden = !pop.hidden;
  showStatus();
}

// ---- the buttons beside the countdown

/** Move the song `seconds` on (or back): "the slides are late" or "too early". */
function nudge(seconds) {
  if (!song) return;
  setClock(Math.max(0, position() + seconds)); // the clock now says the song is there
  showStatus();
}

function togglePause() {
  if (!song) return;
  if (paused) {
    paused = false;
    anchorAt = Date.now();
    truth = null;
  } else {
    anchorPos = position();
    paused = true;
  }
  showStatus();
}

/** "This slide's first line is being sung right now." */
function syncHere() {
  if (!song || !shared.live?.current) return;
  paused = false;
  anchorTo(shared.live.slide_index, { learn: true });
  showStatus();
}

// ---- the words

function onWords(text) {
  words = wordsOf(text);
  if (words.length < consumed) consumed = 0;
  if (words.length) lastWordAt = Date.now();
  const state = shared.live;
  showStatus();
  if (teaching || !movable(state) || paused || Date.now() - movedAt < SPACING) return;
  if (!shouldAdvance(state, words, consumed)) return;
  movedAt = Date.now();
  consumed = words.length;
  if (byTime() && song) {
    // Heard sung: the next slide is starting, and the clock should say so.
    expect = {
      id: state.song_id,
      index: state.slide_index + 1,
      until: Date.now() + WAIT_FOR_MOVE,
    };
    anchorTo(state.slide_index + 1);
  }
  live("next");
}

function startMicrophone() {
  const speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const online = engines.browser_ok && navigator.onLine && Boolean(speech);
  const engine = online || !engines.whisper_installed ? "browser" : "whisper";
  stop = listen({
    engine,
    fallback: engines.whisper_installed,
    onEngine: () => {},
    clip: false,
    transcribe: async (wav) => (await api("POST", "/listen/transcribe", wav)).text,
    onWords: (text) => onWords(text),
    onClip: () => {},
    onUnclear: () => {},
    mic: engines.mic,
    onMic: () => {},
    onLevel: (value) => {
      $("follow-level").value = value;
    },
    onQuiet: (silent) => {
      if (silent && !warned) {
        warned = true;
        toast("No sound reaches the microphone. Choose it in Online > Listen.", true);
      }
    },
    onProblem: (message) => toast(message, true),
    onStopping: () => {},
    onStop: () => {
      stop = null;
      // A long service: the microphone session ends, so start another.
      if (following && byWords()) setTimeout(startMicrophoneSession, 300);
    },
    duration: DURATION,
  });
}

async function startMicrophoneSession() {
  engines ??= await attempt(() => api("GET", "/listen/engines"));
  if (following && byWords() && engines) startMicrophone();
}

// ---- starting and stopping

async function begin() {
  const settings = await attempt(() => api("GET", "/settings"));
  mode = settings?.follow_mode ?? "time";
  usualPerLine = Number(settings?.follow_seconds) || 0;
  if (!following) return;
  words = [];
  consumed = 0;
  startedAt = Date.now();
  seen = placeOf(shared.live);
  show(true);
  if (byTime() && shared.live?.song_id) loadSong(shared.live);
  if (byWords()) await startMicrophoneSession();
}

export function stopFollowing() {
  if (!following) return;
  if (teaching) finishTeaching();
  following = false;
  stop?.();
  stop = null;
  clearInterval(ticker);
  song = null;
  show(false);
}

export async function toggleFollowing() {
  if (following) {
    stopFollowing();
    toast("Automatic slides stopped.");
    return;
  }
  shared.stopListening?.(); // one microphone: the Online tab's Listen lets go
  following = true;
  warned = false;
  paused = frozen = teaching = false;
  expect = truth = song = loading = null;
  taps = [];
  activeMs = 0;
  lastWordAt = lastTick = 0;
  clearInterval(ticker);
  ticker = setInterval(() => {
    tick();
    showStatus();
  }, TICK);
  toast("Slides will move by themselves. Fix one by hand and it follows you.");
  await begin();
}

/** A button pressed on a phone. */
export function remoteAuto(action) {
  if (action === "auto") toggleFollowing();
  else if (!following) return;
  else if (action === "auto_pause") togglePause();
  else if (action === "auto_back") nudge(-NUDGE);
  else if (action === "auto_forward") nudge(NUDGE);
  else if (action === "auto_sync") syncHere();
}

export function setUpFollow() {
  shared.stopFollowing = stopFollowing;
  $("follow").addEventListener("click", toggleFollowing);
  $("follow-back").addEventListener("click", () => nudge(-NUDGE));
  $("follow-forward").addEventListener("click", () => nudge(NUDGE));
  $("follow-pause").addEventListener("click", togglePause);
  $("follow-sync").addEventListener("click", syncHere);
  $("follow-timing").addEventListener("click", toggleTimingPanel);
  $("delay-less").addEventListener("click", () => changeDelay(-1));
  $("delay-more").addEventListener("click", () => changeDelay(1));
  $("perline-less").addEventListener("click", () => changePerLine(-1));
  $("perline-more").addEventListener("click", () => changePerLine(1));
  $("perline-auto").addEventListener("click", perLineAuto);
  $("timing-teach").addEventListener("click", toggleTeaching);
  $("timing-recording").addEventListener("click", () => {
    if (song) openSyncSong(song.id);
  });
  $("timing-reset").addEventListener("click", resetTiming);
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#timing-pop, #follow-timing")) {
      $("timing-pop").hidden = true;
      $("follow-timing").classList.remove("on");
    }
  });
}
