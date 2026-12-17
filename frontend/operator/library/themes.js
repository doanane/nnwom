// The Themes tab and the theme editor.

import { icon } from "/static/shared/icons.js";
import { SlideView } from "/static/shared/slideview.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, shared, toast } from "../core/common.js";
import { draggable } from "../core/drag.js";
import { loadMedia, uploadMedia } from "./media.js";
import { openMenu, openMenuAt } from "../core/menu.js";
import { previewed, refreshPreviewTools, showSong } from "../panels/preview.js";
import { isTabOpen, onTab } from "../core/tabs.js";

const SAMPLE = ["Yɛda wo ase, Awurade", "Great is Your faithfulness"];
const NUMBERS = ["text_size", "outline", "dim"];
const TICKS = ["bold", "italic", "uppercase", "shadow", "show_footer"];
const CHOICES = [
  "font",
  "text_color",
  "align",
  "position",
  "background_type",
  "background_color",
  "background_color2",
  "transition",
];

let editing = null; // id of the theme in the editor, or null for a new one
let media = [];
let sample;
const tiles = [];

export async function loadThemes() {
  const loaded = await attempt(() => api("GET", "/themes"));
  if (!loaded) return;
  shared.themes = loaded;
  refreshPreviewTools();
  if (isTabOpen("themes")) render();
}

/** Used when a theme is dragged onto Preview. */
export function useTheme(themeId) {
  const theme = shared.themes.find((t) => t.id === themeId);
  if (theme) useForSong(theme);
}

function useForSong(theme) {
  const song = previewed();
  if (!song) {
    toast("Choose a song first.", true);
    return;
  }
  attempt(async () => {
    const theme_id = theme.is_default ? null : theme.id;
    showSong(await api("PATCH", `/songs/${song.id}/style`, { theme_id }));
    if (isTabOpen("themes")) render();
    toast(`“${theme.name}” applied.`);
  });
}

function themeMenu(theme) {
  return [
    { label: "Use for this song", icon: "check", action: () => useForSong(theme) },
    {
      label: "Make default",
      icon: "star",
      disabled: theme.is_default,
      action: () => attempt(() => api("POST", `/themes/${theme.id}/default`)),
    },
    { label: "Edit", icon: "edit", action: () => openThemeEditor(theme) },
    {
      label: "Delete",
      icon: "trash",
      disabled: theme.is_default,
      action: () => remove(theme),
    },
  ];
}

function render() {
  const song = previewed();
  tiles.length = 0;
  fill(
    $("theme-grid"),
    ...shared.themes.map((theme) => {
      const picture = h("button", {
        type: "button",
        class: "picture",
        title: "Use for this song",
        onclick: () => useForSong(theme),
      });
      tiles.push([picture, theme]);
      const box = h(
        "div",
        {
          class: song?.theme.id === theme.id ? "tile chosen" : "tile",
          oncontextmenu: (event) => {
            event.preventDefault();
            openMenu(event.clientX, event.clientY, themeMenu(theme));
          },
        },
        picture,
        h(
          "div",
          { class: "caption" },
          h("span", { class: "name" }, theme.name),
          theme.is_default && h("span", { class: "badge" }, "Default"),
          h(
            "button",
            {
              type: "button",
              class: "more",
              "data-menu": "",
              title: "Options",
              "aria-label": `Options for ${theme.name}`,
              onclick: (event) => openMenuAt(event.currentTarget, themeMenu(theme)),
            },
            icon("more"),
          ),
        ),
      );
      draggable(box, { theme: theme.id }, theme.name, "swatches");
      return box;
    }),
  );
  // Draw once the tiles have a size.
  for (const [picture, theme] of tiles) {
    new SlideView(picture, { video: "still" }).show({
      theme: { ...theme, transition: "none" },
      lines: SAMPLE,
      settings: shared.settings ?? {},
    });
  }
}

function remove(theme) {
  if (!confirm(`Delete the theme “${theme.name}”?`)) return;
  attempt(() => api("DELETE", `/themes/${theme.id}`));
}

// ---- editor

function readForm() {
  const form = $("theme-form").elements;
  const data = { media_id: form.media_id.value || null };
  for (const name of NUMBERS) data[name] = Number(form[name].value);
  for (const name of TICKS) data[name] = form[name].checked;
  for (const name of CHOICES) data[name] = form[name].value;
  return data;
}

function drawSample() {
  const data = readForm();
  const item = media.find((m) => m.id === data.media_id);
  const usable = item && item.kind === data.background_type;
  sample.show({
    theme: {
      ...data,
      transition: "none",
      text_size: Math.max(20, Math.min(data.text_size || 100, 300)),
      background_type: usable ? data.background_type : "color",
      media: usable ? item : null,
    },
    lines: SAMPLE,
    footer: data.show_footer ? "Song title · Author" : "",
    settings: shared.settings ?? {},
  });
}

function fillMediaChoices(chosen) {
  const select = $("theme-form").elements.media_id;
  select.replaceChildren(
    h("option", { value: "" }, "None"),
    ...media.map((m) =>
      h(
        "option",
        { value: m.id },
        `${m.kind === "video" ? "Video" : "Picture"}: ${m.name}`,
      ),
    ),
  );
  select.value = media.some((m) => m.id === chosen) ? chosen : "";
}

export async function openThemeEditor(theme = null) {
  media = await loadMedia();
  editing = theme?.id ?? null;
  const base = theme ?? shared.themes.find((t) => t.is_default);
  const form = $("theme-form").elements;
  $("theme-heading").textContent = theme ? "Edit theme" : "New theme";
  form.name.value = theme?.name ?? "";
  for (const name of [...NUMBERS, ...CHOICES]) form[name].value = base[name];
  for (const name of TICKS) form[name].checked = base[name];
  fillMediaChoices(base.media_id);
  $("theme-error").textContent = "";
  $("theme-editor").showModal();
  drawSample();
}

async function save(event) {
  event.preventDefault();
  const body = { name: $("theme-form").elements.name.value.trim(), data: readForm() };
  try {
    const { background_type: type, media_id: id } = body.data;
    if (type !== "color" && !media.some((m) => m.id === id && m.kind === type)) {
      throw new Error(`Choose a ${type === "image" ? "picture" : "video"} first.`);
    }
    if (editing) await api("PUT", `/themes/${editing}`, body);
    else await api("POST", "/themes", body);
    $("theme-editor").close();
    toast("Theme saved.");
  } catch (error) {
    $("theme-error").textContent = error.message;
  }
}

export function setUpThemes() {
  sample = new SlideView($("theme-sample"), { video: "play" });
  onTab("themes", render);
  $("theme-new").addEventListener("click", () => openThemeEditor());
  $("theme-form").addEventListener("input", (event) => {
    // Choosing a picture or video also switches the background to it.
    if (event.target.name === "media_id") {
      const item = media.find((m) => m.id === event.target.value);
      $("theme-form").elements.background_type.value = item?.kind ?? "color";
    }
    drawSample();
  });
  $("theme-form").addEventListener("submit", save);
  $("th-upload").addEventListener("click", () => {
    const picker = h("input", {
      type: "file",
      accept: "image/*,video/mp4,video/webm",
    });
    picker.addEventListener("change", async () => {
      const [item] = await uploadMedia([...picker.files]);
      if (!item) return;
      media = await loadMedia();
      fillMediaChoices(item.id);
      $("theme-form").elements.background_type.value = item.kind;
      drawSample();
    });
    picker.click();
  });
}
