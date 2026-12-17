// The Live panel: what the congregation sees now.

import { icon, relabel } from "/static/shared/icons.js";
import { liveContent, SlideView } from "/static/shared/slideview.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, emptyState, live, shared } from "../core/common.js";
import { isFollowing, noteState } from "./follow.js";
import { saveSong } from "./preview.js";
import { slideRows } from "./slides.js";

let view;
let song = null; // the song whose slides are listed
let listed = ""; // what the list shows now
let marked = "";

export function renderLive() {
  const state = shared.live;
  if (!state) return;
  noteState(state);
  const media = state.media;
  view.show(liveContent(state, shared.settings ?? {}));
  $("live-title").textContent = media?.name ?? state.title ?? "";
  $("live-flag").textContent = state.black
    ? "BLACK SCREEN"
    : state.logo
      ? "LOGO ON SCREEN"
      : state.countdown_end
        ? "COUNTDOWN ON SCREEN"
        : state.clear
          ? media
            ? "MEDIA HIDDEN"
            : "WORDS HIDDEN"
          : "";
  if (media) {
    $("live-info").textContent = media.kind === "video" ? "Video" : "Picture";
    $("next-label").textContent = "";
  } else {
    $("live-info").textContent = state.current
      ? `Slide ${state.slide_index + 1} of ${state.slide_count} · ${state.current.section_label}`
      : "Nothing live";
    $("next-label").textContent = state.next
      ? `Next: ${state.next.section_label} – ${state.next.lines[0]}`
      : state.current
        ? "End of song"
        : "";
  }
  $("prev").disabled = $("next").disabled = Boolean(media);
  $("live-mode").textContent =
    state.mode === "live_type" ? "Live typing" : isFollowing() ? "Following the singing" : "";
  $("live-save").hidden = !state.temporary || Boolean(media);
  for (const name of ["black", "clear", "logo"]) {
    $(name).classList.toggle("on", state[name]);
  }
  $("open-countdown").classList.toggle("on", Boolean(state.countdown_end));
  if (media) listMedia(media);
  else listSlides();
}

// ---- a picture or video

function control(id, action) {
  return h("button", { type: "button", id, onclick: () => live(action) });
}

function listMedia(media) {
  const key = `media|${media.id}`;
  if (listed !== key) {
    listed = key;
    song = null;
    const video = media.kind === "video";
    const off = control("media-off", "media_off");
    relabel(off, "close", "Take off screen");
    fill(
      $("live-slides"),
      h(
        "div",
        { class: "transport" },
        h("div", { class: "transport-name" }, icon(video ? "film" : "image"), media.name),
        video &&
          h(
            "div",
            { class: "progress" },
            h("progress", { id: "media-progress", max: "1", value: "0" }),
            h("span", { id: "media-time" }, "0:00"),
          ),
        video &&
          h(
            "div",
            { class: "bar" },
            control("media-play", "media_play"),
            control("media-restart", "media_restart"),
            control("media-mute", "media_mute"),
            control("media-loop", "media_loop"),
          ),
        h("div", { class: "bar" }, off),
      ),
    );
    if (video) relabel($("media-restart"), "restart", "Restart");
  }
  if (media.kind !== "video") return;
  relabel(
    $("media-play"),
    media.paused ? "play" : "pause",
    media.paused ? "Play" : "Pause",
  );
  relabel(
    $("media-mute"),
    media.muted ? "mute" : "volume",
    media.muted ? "Sound off" : "Sound on",
  );
  relabel($("media-loop"), "repeat", "Repeat");
  $("media-loop").classList.toggle("chosen", media.loop);
}

const clock = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** The small screen plays along, so its video says how far the real one is. */
function showProgress() {
  const bar = $("media-progress");
  const video = $("live-monitor").querySelector(".sv-media video");
  if (!bar || !video || !Number.isFinite(video.duration)) return;
  bar.value = video.currentTime / video.duration;
  $("media-time").textContent = `${clock(video.currentTime)} / ${clock(video.duration)}`;
}

// ---- a song

/** Load the live song's slides when the song or its words change. */
async function listSlides() {
  const state = shared.live;
  const key = state.song_id
    ? `${state.song_id}|${state.song_updated_at}|${state.slide_count}`
    : "none";
  if (key !== listed) {
    listed = key;
    if (!state.song_id) song = null;
    else {
      try {
        const loaded = await api("GET", `/songs/${state.song_id}`);
        if (listed !== key) return; // something newer is live
        song = loaded;
      } catch {
        listed = ""; // try again with the next change
        return;
      }
    }
    marked = "";
    fill(
      $("live-slides"),
      ...(song
        ? slideRows(song.slides, {
            title: "Show this slide",
            onclick: (index) =>
              live("goto", { song_id: song.id, slide_index: index }),
          })
        : [emptyState("monitor", "Nothing live")]),
    );
  }
  markSlide();
}

function markSlide() {
  const state = shared.live;
  if (!song || song.id !== state.song_id) return;
  let current = null;
  for (const row of $("live-slides").querySelectorAll(".slide-row")) {
    const on = Number(row.dataset.index) === state.slide_index;
    row.classList.toggle("live", on);
    if (on) current = row;
  }
  const mark = `${song.id}:${state.slide_index}`;
  if (current && mark !== marked) current.scrollIntoView({ block: "nearest" });
  marked = mark;
}

/** The word being sung, on the small copy of the projector screen. */
export function highlightLive(message) {
  const state = shared.live;
  if (state?.song_id === message.song_id && state.slide_index === message.slide_index) {
    view?.highlight(message.line, message.word);
  }
}

export function setUpLiveView() {
  // This small screen plays videos silently, to show what the projector does.
  view = new SlideView($("live-monitor"), { video: "still", playMedia: true });
  fill($("live-slides"), emptyState("monitor", "Nothing live"));
  $("live-save").addEventListener("click", () => saveSong(shared.live.song_id));
  for (const action of ["prev", "next", "black", "clear", "logo"]) {
    $(action).addEventListener("click", () => live(action));
  }
  setInterval(showProgress, 500);
}
