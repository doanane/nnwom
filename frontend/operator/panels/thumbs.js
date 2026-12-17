// Small pictures of slides for the Schedule, drawn as the projector draws them.

import { SlideView, withDecor } from "/static/shared/slideview.js";
import { h } from "/static/shared/ui.js";
import { api, shared } from "../core/common.js";

const songs = new Map(); // id -> the song, once asked for
const frames = new Map(); // video address -> one picture taken from it

export function songDetails(id) {
  if (!songs.has(id)) {
    const asked = api("GET", `/songs/${id}`).catch(() => {
      songs.delete(id); // ask again next time
      return null;
    });
    songs.set(id, asked);
  }
  return songs.get(id);
}

/** Ask for the songs again: their words or looks may have changed. */
export const forgetSongs = () => songs.clear();

/** One frame of a video. Many small videos at once would slow the laptop. */
function frameOf(url) {
  if (!frames.has(url)) {
    frames.set(
      url,
      new Promise((resolve) => {
        const video = document.createElement("video");
        video.muted = true;
        video.preload = "auto";
        video.onloadeddata = () => {
          video.currentTime = Math.min(0.5, video.duration / 2 || 0);
        };
        video.onseeked = () => {
          const canvas = h("canvas", { width: "320", height: "180" });
          canvas.getContext("2d").drawImage(video, 0, 0, 320, 180);
          resolve(canvas.toDataURL("image/jpeg", 0.75));
          video.removeAttribute("src");
          video.load(); // let the file go
        };
        video.onerror = () => resolve(null);
        video.src = url;
      }),
    );
  }
  return frames.get(url);
}

async function draw(box, theme, lines, decor) {
  let look = { ...withDecor(theme, decor), transition: "none" };
  if (look.background_type === "video" && look.media?.url) {
    const url = await frameOf(look.media.url);
    look = url
      ? { ...look, background_type: "image", media: { ...look.media, url } }
      : { ...look, background_type: "color", media: null };
  }
  new SlideView(box, { video: "still" }).show({
    theme: look,
    lines,
    // The look is in `theme` already; boxes and shapes are drawn on top.
    decor: { shapes: decor?.shapes, texts: decor?.texts, text_box: decor?.text_box },
    settings: shared.settings ?? {},
  });
}

/** A box that shows these words on this theme. */
export function thumbnail(theme, lines = [], decor = undefined) {
  const box = h("div", { class: "thumb" });
  draw(box, theme, lines, decor);
  return box;
}
