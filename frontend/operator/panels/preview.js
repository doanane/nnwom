// The Preview panel: what is being prepared (a song, a picture or a video).
// Nothing here is on the projector until it is sent to Live.

import { icon } from "/static/shared/icons.js";
import { SlideView } from "/static/shared/slideview.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, emptyState, live, shared, toast } from "../core/common.js";
import { openMenuAt } from "../core/menu.js";
import { mediaMenu } from "../library/media.js";
import { markScheduleItems, redrawSchedule, schedule } from "./setlist.js";
import { slideRows } from "./slides.js";

let song = null;
let media = null; // set instead of `song` when a picture or video is chosen
let lastSong = null; // the song most recently here, for "this song" actions
let selected = 0;
let wanted = null; // the newest song asked for, in case replies arrive late
let view;
let toolsFor = null; // what the buttons under the small screen were made for

export const previewed = () => song;
export const previewedMedia = () => media;
export const lastSongId = () => lastSong;

export async function preview(songId, slideIndex = null) {
  wanted = songId;
  const loaded = await attempt(() => api("GET", `/songs/${songId}`));
  if (loaded && wanted === songId) showSong(loaded, slideIndex);
}

/** Show a song (as sent by the server) in the Preview panel. */
export function showSong(next, slideIndex = null) {
  const changed = song?.id !== next?.id || media !== null;
  const line = song?.slides[selected]?.lines[0];
  song = next;
  media = null;
  lastSong = next?.id ?? null;
  wanted = next?.id ?? null;
  if (slideIndex != null) selected = slideIndex;
  else if (changed) {
    selected = shared.live?.song_id === next?.id ? shared.live.slide_index : 0;
  } else {
    // Stay on the same words when the slides are divided differently.
    const same = next?.slides.findIndex((s) => s.lines.includes(line)) ?? -1;
    if (same >= 0) selected = same;
  }
  selected = Math.max(0, Math.min(selected, (next?.slides.length ?? 1) - 1));
  render();
  if (changed) $("preview").scrollTop = 0;
  markScheduleItems();
}

export function previewMedia(item) {
  song = null;
  media = item;
  wanted = null;
  render();
  markScheduleItems();
}

/** Reload after the library, a theme or the settings changed. */
export async function reloadPreview() {
  if (!song) return;
  const id = song.id;
  try {
    const loaded = await api("GET", `/songs/${id}`);
    if (song?.id === id) showSong(loaded);
  } catch (error) {
    if (error.status === 404 && song?.id === id) showSong(null);
  }
}

export function goLive(index = selected) {
  if (media) live("media", { media_id: media.id });
  else if (song?.slides.length) {
    live("goto", { song_id: song.id, slide_index: index });
  }
}

export async function saveSong(songId) {
  await attempt(async () => {
    const saved = await api("POST", `/songs/${songId}/save`);
    if (song?.id === songId) showSong(saved);
    toast(`Saved “${saved.title}”.`);
  });
}

function select(index) {
  selected = index;
  for (const row of $("preview").querySelectorAll(".slide-row")) {
    row.classList.toggle("selected", Number(row.dataset.index) === index);
  }
  draw();
}

function draw() {
  const settings = shared.settings ?? {};
  if (media) {
    const still = { ...media, paused: true, muted: true, loop: false, at: 0 };
    view.show({ theme: shared.live?.theme, lines: [], media: still, settings });
    return;
  }
  const slide = song?.slides[selected];
  const footer =
    slide && selected === 0 && song.theme.show_footer
      ? [song.title, song.artist, song.credit].filter(Boolean).join(" · ")
      : "";
  view.show({
    theme: song?.theme ?? shared.live?.theme,
    lines: slide?.lines ?? [],
    decor: slide?.decor,
    footer,
    textSize: song?.text_size,
    settings,
  });
}

function mediaCard() {
  const shown =
    media.kind === "video"
      ? h("video", { src: media.url, controls: true, preload: "metadata" })
      : h("img", { src: media.url, alt: "", draggable: "false" });
  shown.muted = true; // watching here must not be heard in the hall
  return h("div", { class: "media-card" }, shown);
}

function render() {
  $("preview-title").textContent = media?.name ?? song?.title ?? "";
  $("go-live").disabled = !media && !song?.slides.length;
  renderTools();
  const box = $("preview");
  if (media) {
    fill(box, mediaCard());
    draw();
    return;
  }
  if (!song) {
    fill(box, emptyState("music", "Choose or drag a song"));
    draw();
    return;
  }
  fill(
    box,
    song.temporary &&
      h(
        "div",
        { class: "bar unsaved" },
        "Not saved yet",
        h("span", { class: "spacer" }),
        h(
          "button",
          { type: "button", class: "primary", onclick: () => saveSong(song.id) },
          icon("save"),
          "Save",
        ),
      ),
    song.unknown_order.length > 0 &&
      h(
        "p",
        { class: "warning" },
        `Order has unknown codes: ${song.unknown_order.join(", ")}`,
      ),
    ...(song.slides.length
      ? slideRows(song.slides, {
          title: "Double-click to show",
          onclick: (index) => select(index),
          ondblclick: (index) => goLive(index),
        })
      : [emptyState("music", "This song has no lyrics")]),
  );
  select(selected);
}

// ---- lines per slide, text size and theme for this song

let styleQueue = Promise.resolve();
let stylesWaiting = 0;

function style(changes) {
  const id = song.id;
  // Show the new choice at once, so a second click counts from it.
  if (changes.text_size) {
    song.text_size = changes.text_size;
    renderTools();
    draw();
  }
  if ("look" in changes) {
    song.look = changes.look ?? {};
    song.theme = { ...song.theme, ...song.look };
    renderTools();
    draw();
  }
  stylesWaiting += 1;
  styleQueue = styleQueue.then(async () => {
    const updated = await attempt(() => api("PATCH", `/songs/${id}/style`, changes));
    stylesWaiting -= 1;
    if (updated && !stylesWaiting) {
      if (song?.id === id) showSong(updated);
      redrawSchedule();
    }
  });
}

function tool(iconName, title, onclick, label = "") {
  return h(
    "button",
    {
      type: "button",
      class: label ? "" : "compact",
      title,
      "aria-label": title,
      onclick,
    },
    icon(iconName),
    label && h("span", { class: "label" }, label),
  );
}

// The buttons are made once for each song and then only updated: replacing
// them while someone is pressing one would lose that press.
function renderTools() {
  const themes = shared.themes.map((t) => [t.id, t.name, t.is_default]);
  const wanted = media ? media.id : song && `${song.id}|${JSON.stringify(themes)}`;
  if (wanted !== toolsFor) {
    toolsFor = wanted;
    if (media) buildMediaTools(media);
    else if (song) buildSongTools();
    else fill($("preview-tools"));
  }
  if (song) updateSongTools();
}

function buildMediaTools(item) {
  const more = tool("more", "Background, logo and more", (event) =>
    openMenuAt(event.currentTarget, mediaMenu(item)),
  );
  more.dataset.menu = "";
  const add = () => schedule([{ media_id: item.id }]);
  fill(
    $("preview-tools"),
    h(
      "div",
      { class: "tool-line" },
      tool("queue", "Add to schedule", add, "Schedule"),
      more,
    ),
  );
}

const look = (changes) => style({ look: { ...(song.look ?? {}), ...changes } });

const textSize = () => song.text_size ?? song.theme.text_size;

function resize(step) {
  style({ text_size: Math.max(20, Math.min(300, textSize() + step)) });
}

function buildSongTools() {
  const reset = (id, title, changes) => {
    const button = tool("undo", title, () => style(changes));
    button.id = id;
    return button;
  };
  fill(
    $("preview-tools"),
    h(
      "div",
      { class: "tool-line", id: "tool-lines" },
      h("span", {}, "Lines"),
      h(
        "div",
        { class: "segmented" },
        ...[1, 2, 3, 4, 5].map((n) =>
          h(
            "button",
            {
              type: "button",
              title: `${n} lines on each slide`,
              onclick: () => style({ lines_per_slide: n }),
            },
            String(n),
          ),
        ),
      ),
      reset("reset-lines", "Use the usual number of lines", { lines_per_slide: null }),
    ),
    h(
      "div",
      { class: "tool-line", id: "tool-size" },
      h("span", {}, "Size"),
      h(
        "div",
        { class: "segmented" },
        tool("minus", "Smaller text", () => resize(-10)),
        h("b", { id: "size-value" }),
        tool("plus", "Larger text", () => resize(10)),
      ),
      reset("reset-size", "Use the theme's size", { text_size: null }),
    ),
    h(
      "div",
      { class: "tool-line", id: "tool-look" },
      h("span", {}, "Text"),
      h(
        "label",
        { class: "swatch", title: "Text colour" },
        h("input", {
          id: "look-color",
          type: "color",
          "aria-label": "Text colour",
          oninput: (event) => look({ text_color: event.target.value }),
        }),
      ),
      h(
        "div",
        { class: "segmented" },
        h("button", { id: "look-bold", type: "button", title: "Bold", onclick: () => look({ bold: !song.theme.bold }) }, h("b", {}, "B")),
        h("button", { id: "look-italic", type: "button", title: "Italic", onclick: () => look({ italic: !song.theme.italic }) }, h("i", {}, "I")),
      ),
      h(
        "div",
        { class: "segmented", id: "look-align" },
        ...[["left", "Align left"], ["center", "Centre"], ["right", "Align right"]].map(
          ([value, title]) =>
            h("button", { type: "button", title, "data-align": value, onclick: () => look({ align: value }) }, "☰"),
        ),
      ),
      reset("reset-look", "Use the theme's look", { look: null }),
    ),
    h("div", { class: "tool-line" }, h("span", {}, "Theme"), themeSelect()),
    h(
      "div",
      { class: "tool-line" },
      tool("edit", "Edit the words", () => shared.openEditor(song), "Edit"),
      tool("queue", "Add to schedule", () => shared.addToSetlist(song.id), "Schedule"),
    ),
  );
}

function updateSongTools() {
  $("tool-lines")
    .querySelectorAll(".segmented button")
    .forEach((button, index) =>
      button.classList.toggle("chosen", index + 1 === song.lines_used),
    );
  $("reset-lines").hidden = !song.lines_per_slide;
  $("size-value").textContent = String(textSize());
  $("look-color").value = song.theme.text_color ?? "#ffffff";
  $("look-bold").classList.toggle("chosen", Boolean(song.theme.bold));
  $("look-italic").classList.toggle("chosen", Boolean(song.theme.italic));
  $("look-align")
    .querySelectorAll("button")
    .forEach((b) => b.classList.toggle("chosen", b.dataset.align === (song.theme.align ?? "center")));
  $("reset-look").hidden = !Object.keys(song.look ?? {}).length;
  $("reset-size").hidden = !song.text_size;
  $("tool-theme").value = song.theme_id ?? "";
}

function themeSelect() {
  const usual = shared.themes.find((t) => t.is_default);
  return h(
    "select",
    {
      id: "tool-theme",
      "aria-label": "Theme for this song",
      onchange: (event) => {
        event.target.blur();
        style({ theme_id: event.target.value || null });
      },
    },
    h("option", { value: "" }, `Default (${usual?.name ?? "…"})`),
    ...shared.themes.map((t) => h("option", { value: t.id }, t.name)),
  );
}

/** Redraw after the list of themes or the settings arrived. */
export function refreshPreviewTools() {
  renderTools();
  draw();
}

export function setUpPreview() {
  view = new SlideView($("preview-monitor"), { video: "still" });
  $("go-live").addEventListener("click", () => goLive());
  showSong(null);
}
