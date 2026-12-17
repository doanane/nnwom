// Time a song against a recording, as the lyrics of Spotify are timed: play the
// recording and press Space at the moment each slide's first words are sung.
// The times are kept as the song's own ("taught") timing, so Auto follows them.

import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, toast } from "../core/common.js";
import { toWav } from "../library/listen.js";
import { timingChanged } from "../panels/follow.js";

const SKIP = 3; // seconds the arrow keys move the recording by

let songId = null;
let rows = []; // { index, text, time }
let at = 0; // the row the next press of Space marks
let url = null;
let recording = null; // the file chosen

const clock = (time) =>
  time == null
    ? "–"
    : `${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, "0")}`;

export async function openSyncSong(id) {
  const [timing, known] = await Promise.all([
    attempt(() => api("GET", `/songs/${id}/timing`)),
    attempt(() => api("GET", `/songs/${id}/recording`)),
  ]);
  if (!timing) return;
  $("sync-learn").checked = true;
  $("sync-known").textContent = known?.indexed
    ? "Listen already knows this song's recording. Choosing a recording again replaces it."
    : "";
  songId = id;
  rows = timing.slides
    .map((slide, index) => ({
      index,
      text: slide.lines[0] ?? "",
      time: timing.starts?.[index] ?? null,
      sung: slide.in_order,
    }))
    .filter((row) => row.sung && row.text);
  if (rows.length < 2) return toast("This song needs at least two slides.", true);
  at = Math.max(0, rows.findIndex((row) => row.time == null));
  if (rows.every((row) => row.time != null)) at = 0;
  $("sync-audio").removeAttribute("src");
  $("sync-pick-name").textContent = "No recording chosen";
  draw();
  $("sync-song").showModal();
}

function draw() {
  fill(
    $("sync-rows"),
    ...rows.map((row, number) =>
      h(
        "li",
        {
          class: number === at ? "chosen" : "",
          onclick: () => {
            at = number;
            if (row.time != null) $("sync-audio").currentTime = Math.max(0, row.time - 1);
            draw();
          },
        },
        h("span", { class: "number" }, String(number + 1)),
        h("span", { class: "words" }, row.text),
        h("span", { class: "time" }, clock(row.time)),
      ),
    ),
  );
  $("sync-rows").children[at]?.scrollIntoView({ block: "nearest" });
  const marked = rows.filter((row) => row.time != null).length;
  $("sync-count").textContent = `${marked} of ${rows.length} slides timed`;
  $("sync-save").disabled = marked < 2;
}

function mark() {
  const audio = $("sync-audio");
  if (!audio.src) return toast("Choose the recording first.", true);
  const row = rows[at];
  if (!row) return;
  row.time = Math.round(audio.currentTime * 10) / 10;
  at = Math.min(at + 1, rows.length - 1);
  draw();
}

function undo() {
  const audio = $("sync-audio");
  const last = rows.findLastIndex((row) => row.time != null);
  if (last < 0) return;
  rows[last].time = null;
  at = last;
  if (audio.src && last > 0) audio.currentTime = Math.max(0, (rows[last - 1].time ?? 0) - 1);
  draw();
}

async function save() {
  const taps = rows
    .filter((row) => row.time != null)
    .sort((a, b) => a.time - b.time)
    .map((row) => ({ time: row.time, text: row.text }));
  const timing = await attempt(() =>
    api("POST", `/songs/${songId}/timing/taught`, { taps }),
  );
  if (!timing) return;
  $("sync-song").close();
  timingChanged(songId, timing);
  toast("Saved. Auto will now move this song at these times.");
  if (recording && $("sync-learn").checked) await learnRecording(songId, recording);
}

/** Give Listen this song's recording, so a few seconds of it name the song. */
export async function learnRecording(id, file) {
  toast("Learning the recording…");
  try {
    const wav = await toWav(file, 11_025);
    await api("POST", `/songs/${id}/recording`, wav);
    toast("Done. Listen will now name this song from its recording.");
  } catch (error) {
    toast(error.message || "The recording could not be learned.", true);
  }
}

/** Choose a recording and give it to Listen, with no timing. */
export function addRecording(id) {
  const input = h("input", { type: "file", accept: "audio/*,video/mp4" });
  input.addEventListener("change", () => input.files[0] && learnRecording(id, input.files[0]));
  input.click();
}

function pick(file) {
  if (!file) return;
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  $("sync-audio").src = url;
  recording = file;
  $("sync-pick-name").textContent = file.name;
  $("sync-audio").blur();
}

export function setUpSyncSong() {
  $("sync-pick").addEventListener("click", () => $("sync-file").click());
  $("sync-file").addEventListener("change", (e) => pick(e.target.files[0]));
  $("sync-mark").addEventListener("click", mark);
  $("sync-undo").addEventListener("click", undo);
  $("sync-save").addEventListener("click", save);
  $("sync-song").addEventListener("close", () => {
    $("sync-audio").pause();
    if (url) URL.revokeObjectURL(url);
    url = null;
    $("sync-audio").removeAttribute("src");
  });
  $("sync-song").addEventListener("keydown", (event) => {
    if (event.target.closest("button, input")) return;
    const audio = $("sync-audio");
    if (event.key === " ") {
      event.preventDefault();
      mark();
    } else if (event.key === "Backspace") {
      event.preventDefault();
      undo();
    } else if (event.key === "ArrowLeft") {
      audio.currentTime = Math.max(0, audio.currentTime - SKIP);
    } else if (event.key === "ArrowRight") {
      audio.currentTime += SKIP;
    }
  });
  // Space marks a slide; the recording is started with its own button.
  $("sync-audio").addEventListener("click", () => $("sync-audio").blur());
  $("sync-audio").addEventListener("focus", () => $("sync-audio").blur());
}
