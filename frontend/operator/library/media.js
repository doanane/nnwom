// The Media tab: pictures and videos for the screen, backgrounds and the logo.

import { icon, kindIcon } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, emptyState, live, shared, toast } from "../core/common.js";
import { draggable, dropZone } from "../core/drag.js";
import { openMenu, openMenuAt } from "../core/menu.js";
import {
  lastSongId,
  preview,
  previewedMedia,
  previewMedia,
  showSong,
} from "../panels/preview.js";
import { schedule } from "../panels/setlist.js";
import { isTabOpen, onTab } from "../core/tabs.js";

let items = [];
let kind = ""; // "video", "image", or "" for both

export const findMedia = (id) => items.find((item) => item.id === id);

export async function loadMedia() {
  const loaded = await attempt(() => api("GET", "/media"));
  if (loaded) items = loaded;
  if (isTabOpen("media")) render();
  return items;
}

/** Upload files one by one; returns what was added. */
export async function uploadMedia(files) {
  const added = [];
  for (const file of files) {
    const message = `Adding ${file.name}…`;
    $("media-status").textContent = message;
    toast(message);
    await attempt(async () => {
      const item = await api("PUT", `/media?name=${encodeURIComponent(file.name)}`, file);
      added.push(item);
      toast(`Added ${item.name}.`);
    });
  }
  $("media-status").textContent = "";
  await loadMedia();
  return added;
}

/** A theme's settings without the extras the server adds. */
function themeData(theme) {
  const { id, name, media, is_default: _default, ...data } = theme;
  return data;
}

function withBackground(theme, item) {
  return { ...themeData(theme), background_type: item.kind, media_id: item.id };
}

function forAllSongs(item) {
  attempt(async () => {
    const usual = shared.themes.find((t) => t.is_default);
    await api("PUT", `/themes/${usual.id}`, {
      name: usual.name,
      data: withBackground(usual, item),
    });
    toast(`Background of the “${usual.name}” theme changed.`);
  });
}

/** Give one song this background. */
export function setBackground(item, songId = lastSongId()) {
  if (!songId) {
    toast("Choose a song first.", true);
    return;
  }
  return attempt(async () => {
    const song = await api("GET", `/songs/${songId}`);
    // A theme per background, made once and reused for other songs.
    const name = `Background: ${item.name}`.slice(0, 60);
    let theme = shared.themes.find((t) => t.name === name && t.media_id === item.id);
    theme ??= await api("POST", "/themes", {
      name,
      data: { ...withBackground(song.theme, item), dim: 25 },
    });
    await api("PATCH", `/songs/${songId}/style`, { theme_id: theme.id });
    await preview(songId);
    toast(`New background for “${song.title}”.`);
  });
}

function useAsLogo(item) {
  attempt(async () => {
    await api("PATCH", "/settings", { logo_media: item.id });
    toast("Logo set. Press G to show it.");
  });
}

function remove(item) {
  if (!confirm(`Delete “${item.name}”?`)) return;
  attempt(async () => {
    await api("DELETE", `/media/${item.id}`);
    if (previewedMedia()?.id === item.id) showSong(null);
    await loadMedia();
  });
}

function showNow(item) {
  previewMedia(item);
  live("media", { media_id: item.id });
}

export function mediaMenu(item) {
  return [
    { label: "Show on screen", icon: "send", action: () => showNow(item) },
    {
      label: "Add to schedule",
      icon: "queue",
      action: () => schedule([{ media_id: item.id }]),
    },
    {
      label: "Background for this song",
      icon: "music",
      disabled: !lastSongId(),
      action: () => setBackground(item),
    },
    {
      label: "Background for all songs",
      icon: "swatches",
      action: () => forAllSongs(item),
    },
    item.kind === "image" && {
      label: "Use as logo",
      icon: "star",
      action: () => useAsLogo(item),
    },
    { label: "Delete", icon: "trash", action: () => remove(item) },
  ].filter(Boolean);
}

function tile(item) {
  const picture =
    item.kind === "video"
      ? h("video", { src: `${item.url}#t=0.5`, preload: "metadata", muted: true })
      : h("img", { src: item.url, alt: "", draggable: "false" });
  const box = h(
    "div",
    {
      class: previewedMedia()?.id === item.id ? "tile media chosen" : "tile media",
      "data-id": item.id,
      title: item.name,
      onclick: () => {
        previewMedia(item);
        render();
      },
      ondblclick: () => showNow(item),
      oncontextmenu: (event) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY, mediaMenu(item));
      },
    },
    h("div", { class: "picture" }, picture),
    h(
      "div",
      { class: "caption" },
      icon(kindIcon(item.kind)),
      h("span", { class: "name" }, item.name),
      h(
        "button",
        {
          type: "button",
          class: "more",
          "data-menu": "",
          title: "Options",
          "aria-label": `Options for ${item.name}`,
          onclick: (event) => {
            event.stopPropagation();
            openMenuAt(event.currentTarget, mediaMenu(item));
          },
          ondblclick: (event) => event.stopPropagation(),
        },
        icon("more"),
      ),
    ),
  );
  draggable(box, { media: item.id }, item.name, kindIcon(item.kind));
  return box;
}

function render() {
  const grid = $("media-grid");
  const shown = items.filter((item) => !kind || item.kind === kind);
  if (!shown.length) {
    fill(grid, emptyState("image", "Drop pictures or videos here"));
    return;
  }
  fill(grid, ...shown.map(tile));
}

function showKind(button) {
  kind = button.dataset.kind;
  for (const other of $("media-kinds").querySelectorAll("button")) {
    other.classList.toggle("active", other === button);
  }
  render();
}

export function setUpMedia() {
  onTab("media", loadMedia);
  for (const button of $("media-kinds").querySelectorAll("button")) {
    button.addEventListener("click", () => showKind(button));
  }
  $("media-add").addEventListener("click", () => $("media-file").click());
  $("media-file").addEventListener("change", async (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    await uploadMedia(files);
  });
  dropZone($("media-grid"), { files: ["Add media", uploadMedia] });
  loadMedia(); // needed for dragging before the tab is opened
}
