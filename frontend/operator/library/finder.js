// "Online & Listen" tab: search by typing or by listening, check the words,
// then show the song on screen and, if wanted, save it.

import { icon, relabel } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, emptyState, shared, toast } from "../core/common.js";
import { draggable } from "../core/drag.js";
import { refreshResults } from "./library.js";
import { listen, microphones } from "./listen.js";
import { showSong } from "../panels/preview.js";
import { showTab } from "../core/tabs.js";

const HEARD_EVERY = 2500; // at most one search this often while listening
const HEARD_WORDS = 60; // search with the newest words only
const ENGINES = {
  whisper: "Whisper · offline",
  browser: "Edge speech + offline",
};
const NO_INTERNET = "Could not reach the internet";
const CONFIDENCE = {
  recording: "Recording",
  strong: "Strong",
  possible: "Possible",
  weak: "Check",
};

let results = [];
let chosen = null; // the result whose words are shown
let pickedByHand = false;
let searchNumber = 0;
let searchedText = null;
let stopListening = null;
shared.stopListening = () => stopListening?.();
let starting = false;
let finishing = false; // the microphone is closed, words are still being heard
let heard = "";
let heardSearched = "";
let heardAt = 0;
let heardTimer = null;
let problems = new Set();
// AudD charges for each request, so it is asked only with its button.
let auddReady = false; // a token is saved
let clip = null; // the sound just heard, kept in case AudD is asked

export function openFinder(text = "") {
  showTab("online");
  const input = $("finder-input");
  if (text) input.value = text;
  input.focus();
  input.select();
  if (text) searchTyped();
}

function closeFinder() {
  stopListening?.();
  $("finder-input").blur();
  showTab("songs");
}

function status(message = "") {
  $("finder-status").textContent = [message, ...problems].filter(Boolean).join(" ");
}

const keyOf = (result) =>
  `${result?.song_id ?? ""}|${result?.title}|${result?.artist}`.toLowerCase();

/** Add results, keeping one of each song, best first. */
function merge(found) {
  const byKey = new Map(results.map((r) => [keyOf(r), r]));
  for (const result of found) {
    const old = byKey.get(keyOf(result));
    if (!old || result.score >= old.score) byKey.set(keyOf(result), result);
  }
  // The church's own songs come before look-alikes found online.
  const rank = (r) =>
    r.score +
    (r.confidence === "recording" ? 200 : 0) +
    (r.source === "Your songs" ? 40 : 0);
  results = [...byKey.values()].sort((a, b) => rank(b) - rank(a)).slice(0, 15);
  // Open the best match's words only when it is a sure match, so a doubtful
  // guess is never presented as the answer.
  const kept = results.find((r) => keyOf(r) === keyOf(chosen));
  const best = results[0];
  if (pickedByHand && kept) chosen = kept;
  else {
    chosen = best && ["strong", "recording"].includes(best.confidence) ? best : null;
    pickedByHand = false;
  }
  render();
}

function reset() {
  results = [];
  chosen = null;
  pickedByHand = false;
  problems = new Set();
  clip = null;
  $("finder-audd").hidden = true;
  $("finder-other").hidden = true;
  render();
}

function offerAudd() {
  const something = clip || searchedText;
  $("finder-audd").hidden = !(auddReady && something);
  $("finder-audd").disabled = false;
}

/** Search saved songs or online, and add what is found. */
async function search(body, number) {
  try {
    const answer = await api("POST", "/online/search", body);
    if (number !== searchNumber) return;
    for (const problem of answer.problems) problems.add(problem);
    auddReady = answer.audd;
    merge(answer.results);
  } catch (error) {
    if (number === searchNumber) problems.add(error.message);
  }
}

/** What to say when a search has finished. */
function summary(nothing) {
  if (results.length) {
    const sure = results.some((r) => ["strong", "recording"].includes(r.confidence));
    return sure ? "" : "Not sure yet. Check the words before showing.";
  }
  const offline = [...problems].some((p) => p.startsWith(NO_INTERNET));
  return offline ? "Not in your saved songs. Other songs need the internet." : nothing;
}

/** One AudD request: name the recording just heard, or search the typed words. */
async function askAudd() {
  const number = searchNumber;
  const button = $("finder-audd");
  button.disabled = true;
  button.blur();
  status("Asking AudD…");
  if (clip) {
    try {
      const answer = await api("POST", "/listen/recognize", clip);
      if (number !== searchNumber) return;
      for (const problem of answer.problems) problems.add(problem);
      merge(answer.results);
    } catch (error) {
      if (number === searchNumber) problems.add(error.message);
    }
  } else {
    await search({ text: searchedText, source: "online", paid: true }, number);
  }
  if (number !== searchNumber) return;
  button.hidden = true; // asked once; search or listen again to ask again
  status(stopListening ? "Listening…" : "");
}

async function searchTyped() {
  const text = $("finder-input").value.trim();
  if (!text) return;
  stopListening?.();
  reset();
  $("finder-mic").hidden = true;
  $("finder-heard").textContent = "";
  searchedText = text;
  const number = ++searchNumber;
  status("Searching…");
  // Saved songs come first: they are there with or without internet.
  await search({ text, source: "saved" }, number);
  if (number !== searchNumber) return;
  status("Searching online…");
  await search({ text, source: "online" }, number);
  if (number !== searchNumber) return;
  status(summary("No gospel song found. Try a line from the song, or the title. Lyrics from a website can be brought in with Import (a .lrc or .txt file)."));
  offerAudd();
  $("finder-other").hidden = false;
  $("finder-other").disabled = false;
}

/** Search again without the gospel limit, for a song that is not on the list. */
async function searchOthers() {
  const number = searchNumber;
  $("finder-other").disabled = true;
  $("finder-other").blur();
  status("Searching all kinds of songs…");
  await search({ text: searchedText, source: "online", everything: true }, number);
  if (number !== searchNumber) return;
  $("finder-other").hidden = true;
  status(summary("No other songs found."));
}

// ---- listening

function finalStatus() {
  status(summary("No match yet. Listen again, or type a few words."));
}

async function searchHeard(number) {
  clearTimeout(heardTimer);
  heardTimer = null;
  if (heard === heardSearched || number !== searchNumber) return;
  heardSearched = heard;
  heardAt = Date.now();
  const text = heard.split(/\s+/).slice(-HEARD_WORDS).join(" ").slice(-900);
  await Promise.all([
    search({ text, heard: true, source: "saved" }, number),
    search({ text, heard: true, source: "online" }, number),
  ]);
  if (number !== searchNumber) return;
  if (stopListening) status("Listening…");
  else finalStatus();
}

function onWords(text, final, number) {
  if (number !== searchNumber) return; // from an earlier listen
  heard = text;
  $("finder-heard").textContent = text ? `Heard: “${text.slice(-200)}”` : "";
  if (text.split(/\s+/).length < 3) return;
  const wait = heardAt + HEARD_EVERY - Date.now();
  if (final && wait <= 0) searchHeard(number);
  else heardTimer ??= setTimeout(() => searchHeard(number), Math.max(wait, 1500));
}

/** Fill the microphone chooser. `using` names the one now open. */
async function showMicrophones(using, wanted) {
  const found = await microphones();
  const chosen = using === wanted && found.some((d) => d.label === wanted);
  $("finder-device").replaceChildren(
    h("option", { value: "" }, chosen ? "Windows default" : using),
    ...found.map((d) => h("option", { value: d.label }, d.label)),
  );
  $("finder-device").value = chosen ? wanted : "";
  if (wanted && !chosen) {
    problems.add(`“${wanted}” is not connected, so another microphone is used.`);
    status("Listening…");
  }
}

/** Remember the microphone and listen again with it. */
async function changeMicrophone() {
  const select = $("finder-device");
  const changes = { listen_mic: select.value };
  select.blur(); // the slide keys work again
  if (!(await attempt(() => api("PATCH", "/settings", changes)))) return;
  stopListening?.();
  stopListening = null; // so that this starts a new one
  await toggleListening();
}

function listeningButton(on) {
  relabel($("finder-listen"), on ? "stop" : "mic", on ? "Stop" : "Listen");
  $("finder-listen").classList.toggle("on", on);
  $("open-listen").classList.toggle("on", on);
}

export async function toggleListening() {
  shared.stopFollowing?.(); // one microphone: following lets go
  showTab("online");
  $("finder-input").blur();
  if (stopListening && !finishing) {
    stopListening();
    return;
  }
  if (starting) return;
  starting = true;
  const engines = await attempt(() => api("GET", "/listen/engines"));
  starting = false;
  if (!engines) return;
  reset();
  finishing = false;
  heard = heardSearched = "";
  auddReady = engines.audd;
  heardAt = 0;
  searchedText = null;
  const number = ++searchNumber;
  let microphone = "the microphone";
  $("finder-heard").textContent = "";
  const speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const online = engines.browser_ok && navigator.onLine && Boolean(speech);
  const engine = online || !engines.whisper_installed ? "browser" : "whisper";
  $("finder-engine").textContent = ENGINES[engine];
  $("finder-device").replaceChildren(h("option", {}, "Opening the microphone…"));
  $("finder-level").value = 0;
  $("finder-mic").hidden = false;
  listeningButton(true);
  status("Listening…");
  let ended = false;
  const stop = listen({
    engine,
    fallback: engines.whisper_installed,
    onEngine: (name) => {
      $("finder-engine").textContent = ENGINES[name];
      problems.add("Speech service not reachable, so offline listening is used.");
    },
    clip: engines.audd,
    // Songs whose recording was given are named from their sound, in seconds.
    onPrint: engines.recordings
      ? async (wav) => {
          const answer = await api("POST", "/listen/fingerprint", wav).catch(() => null);
          if (number !== searchNumber || !answer?.results.length) return false;
          merge(answer.results);
          status("Heard the recording of this song.");
          stopListening?.();
          return true;
        }
      : null,
    transcribe: async (wav) => (await api("POST", "/listen/transcribe", wav)).text,
    onWords: (text, final) => onWords(text, final, number),
    onClip: (wav) => {
      if (number !== searchNumber) return;
      clip = wav;
      offerAudd();
    },
    onUnclear: (faint) => {
      if (number !== searchNumber) return;
      status(
        faint
          ? "Very quiet. Move closer to the microphone, or raise its volume in Windows."
          : "Listening… sound is arriving, but no clear words yet.",
      );
    },
    mic: engines.mic,
    onMic: (name) => {
      microphone = `“${name}”`;
      attempt(() => showMicrophones(name, engines.mic));
    },
    onQuiet: (silent) => {
      if (number !== searchNumber) return;
      status(
        silent
          ? `No sound from ${microphone}. Choose another microphone above.`
          : "Listening…",
      );
    },
    onLevel: (level) => {
      $("finder-level").value = level;
    },
    onProblem: (message) => {
      problems.add(message);
      status();
    },
    onStopping: (working) => {
      if (number !== searchNumber) return;
      finishing = true;
      listeningButton(false);
      $("finder-level").value = 0;
      if (working) status("Finishing…");
    },
    onStop: ({ sound }) => {
      ended = true;
      if (number !== searchNumber) return;
      stopListening = null;
      listeningButton(false);
      if (heard && heard !== heardSearched) searchHeard(number);
      else if (results.length || heard) finalStatus();
      else if (sound === null) status(); // stopped before the microphone opened
      else if (sound === false) {
        status(
          `No sound reached ${microphone}. Choose another microphone above.`,
        );
      } else {
        status(
          `Sound reached ${microphone}, but no words were clear. Say a line, or type it.`,
        );
      }
    },
  });
  if (!ended) stopListening = stop;
}

// ---- showing results

/** A result being dragged is named by its key. Returns the song, if it worked. */
export function useResult(key, options) {
  const result = results.find((r) => keyOf(r) === key);
  return result && use(result, options);
}

async function use(result, { show = false, save = false } = {}) {
  return attempt(async () => {
    let song;
    if (result.song_id) {
      if (show) {
        await api("POST", "/live", {
          action: "goto",
          song_id: result.song_id,
          slide_index: 0,
        });
      }
      song = await api("GET", `/songs/${result.song_id}`);
    } else {
      const { title, artist, lyrics, source } = result;
      song = await api("POST", "/online/use", {
        title,
        artist,
        lyrics,
        source,
        show,
        save,
      });
    }
    showSong(song, show ? 0 : null);
    if (save) {
      result.song_id = song.id;
      refreshResults({ keepSelection: true });
      toast(`Saved “${song.title}”.`);
      render();
    }
    if (show) {
      stopListening?.();
      $("finder-input").blur(); // the slide keys work straight away
    }
    return song;
  });
}

/** A double-click shows the song in Preview and adds it to the schedule. A song from
 * online is kept only when the setting says so; otherwise it waits for the Save button
 * (the schedule holds only saved songs, so it is not added until then). */
async function addToSchedule(result) {
  const keep = Boolean(shared.settings?.auto_save_online);
  if (!result.song_id && !keep) {
    const shown = await use(result, { save: false });
    if (shown) toast("Shown in Preview, not saved. Press Save to keep it.");
    return;
  }
  const song = await use(result, { save: !result.song_id });
  if (!song) return;
  await shared.addToSetlist(song.id);
  toast("Added to the schedule.");
}

function marked(text, ranges) {
  const letters = Array.from(text);
  const parts = [];
  let at = 0;
  for (const [start, end] of ranges) {
    parts.push(letters.slice(at, start).join(""));
    parts.push(h("mark", {}, letters.slice(start, end).join("")));
    at = end;
  }
  parts.push(letters.slice(at).join(""));
  return parts;
}

function render() {
  fill(
    $("finder-results"),
    ...results.map((result) => {
      const line = h(
        "li",
        {
          class: result === chosen ? "result selected" : "result",
          onclick: () => {
            chosen = result;
            pickedByHand = true;
            render();
          },
          ondblclick: () => addToSchedule(result),
        },
        h(
          "div",
          { class: "name" },
          result.title,
          h(
            "span",
            { class: `confidence ${result.confidence}` },
            CONFIDENCE[result.confidence],
          ),
        ),
        h(
          "div",
          { class: "match" },
          `${result.artist || "Unknown singer"} · ${result.source}`,
          result.line ? " · " : "",
          ...(result.line ? marked(result.line, result.highlights) : []),
        ),
      );
      const carried = result.song_id
        ? { song: result.song_id }
        : { online: keyOf(result) };
      draggable(line, carried, result.title, "music");
      return line;
    }),
  );
  $("finder-results").querySelector(".selected")?.scrollIntoView({ block: "nearest" });

  if (!chosen) {
    fill($("finder-chosen"), emptyState("search", "Lyrics appear here"));
    return;
  }
  const picked = chosen;
  const saved = Boolean(picked.song_id) && picked.source === "Your songs";
  fill(
    $("finder-chosen"),
    h(
      "div",
      { class: "bar" },
      h(
        "button",
        { type: "button", class: "primary", onclick: () => use(picked, { show: true }) },
        icon("send"),
        "Show",
      ),
      !picked.song_id &&
        h(
          "button",
          { type: "button", onclick: () => use(picked, { save: true }) },
          icon("save"),
          "Save",
        ),
      (saved || picked.song_id) && h("span", { class: "badge ok" }, "Saved"),
    ),
    h("h3", {}, picked.title),
    h("div", { class: "lyrics" }, picked.lyrics),
  );
}

function move(step) {
  if (!results.length) return;
  const at = Math.max(0, results.indexOf(chosen));
  chosen = results[Math.max(0, Math.min(at + step, results.length - 1))];
  pickedByHand = true;
  render();
}

export function setUpFinder() {
  render();
  $("open-finder").addEventListener("click", () => openFinder($("search").value.trim()));
  $("open-listen").addEventListener("click", toggleListening);
  $("finder-search").addEventListener("click", searchTyped);
  $("finder-listen").addEventListener("click", toggleListening);
  $("finder-device").addEventListener("change", changeMicrophone);
  $("finder-audd").addEventListener("click", askAudd);
  $("finder-other").addEventListener("click", searchOthers);
  $("finder-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      // Enter searches; Enter again on the same words shows the chosen song.
      const same = $("finder-input").value.trim() === searchedText;
      if (event.ctrlKey || (same && chosen)) {
        if (chosen) use(chosen, { show: true });
      } else searchTyped();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    }
  });
  $("tab-online").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeFinder();
    }
  });
}
