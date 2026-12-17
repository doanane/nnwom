// The song editor: the words as plain text, a live picture of the slide, a
// toolbar for how the words look, and an Inspector (like EasyWorship's).

import { SlideView } from "/static/shared/slideview.js";
import { h } from "/static/shared/ui.js";
import { $, api, shared, toast } from "../core/common.js";
import { loadSetlists } from "../panels/setlist.js";
import { addLetterButtons } from "../core/letters.js";
import { refreshResults } from "../library/library.js";
import { showSong } from "../panels/preview.js";

const NEW_SONG = "Title: \nArtist: \nLanguage: twi\n\n[Verse 1]\n";
const FONTS = [
  "Noto Sans", "Arial", "Calibri", "Georgia", "Times New Roman",
  "Trebuchet MS", "Verdana", "Impact", "Tahoma",
];
const SECTION = /^\s*\[[^\]]*\]\s*$/;
const HEADER = /^\s*(title|artist|language|credit|order)\s*:/i;

let songId = null;
let original = "";
let saving = false;
let view = null;
let look = {}; // this song's own choices, over its theme
let themeId = null;
let lines = null; // lines on each slide; null is the usual number
let size = null; // text size for this song; null is the theme's
let originalStyle = "";
let slideAt = 0;

const styleNow = () => JSON.stringify({ look, themeId, lines, size });

function baseTheme() {
  const themes = shared.themes ?? [];
  return themes.find((t) => t.id === themeId) ?? themes.find((t) => t.is_default) ?? {};
}

const effective = () => ({ ...baseTheme(), ...look });

// ---- the slides, worked out from the words as they are typed

function slidesOf(text) {
  const per = lines ?? shared.settings?.lines_per_slide ?? 2;
  const sections = [];
  let current = null;
  let started = false;
  for (const raw of text.split(/\r?\n/)) {
    if (SECTION.test(raw)) {
      current = [];
      sections.push(current);
      started = true;
    } else if (!started && (HEADER.test(raw) || !raw.trim())) {
      continue; // the title block at the top
    } else if (raw.trim()) {
      if (!current) {
        current = [];
        sections.push(current);
      }
      started = true;
      current.push(raw.trim());
    }
  }
  const slides = [];
  for (const section of sections) {
    for (let i = 0; i < section.length; i += per) slides.push(section.slice(i, i + per));
  }
  return slides;
}

function paint() {
  const slides = slidesOf($("editor-text").value);
  slideAt = Math.max(0, Math.min(slideAt, slides.length - 1));
  view.show({
    theme: { ...effective(), transition: "none" },
    lines: slides[slideAt] ?? ["Type the words on the left"],
    textSize: size ?? undefined,
    settings: shared.settings ?? {},
  });
  placeBox();
  return slides;
}

// ---- the box round the words: drag it to move the words, drag a handle to resize

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const MIN_PERCENT = 8;
let box = null;

const boxNow = () => ({ x: 5, y: 6, w: 90, h: 88, ...(effective().text_box ?? {}) });

function placeBox() {
  const b = boxNow();
  Object.assign(box.style, {
    left: `${b.x}%`,
    top: `${b.y}%`,
    width: `${b.w}%`,
    height: `${b.h}%`,
  });
}

function drag(event, mode) {
  event.preventDefault();
  event.stopPropagation();
  box.setPointerCapture(event.pointerId);
  const area = $("ed-canvas").getBoundingClientRect();
  const start = boxNow();
  const [from, to] = [event.clientX, event.clientY];
  const move = (e) => {
    const dx = ((e.clientX - from) / area.width) * 100;
    const dy = ((e.clientY - to) / area.height) * 100;
    let { x, y, w, h } = start;
    if (mode === "move") {
      x += dx;
      y += dy;
    } else {
      if (mode.includes("e")) w += dx;
      if (mode.includes("s")) h += dy;
      if (mode.includes("w")) {
        x += dx;
        w -= dx;
      }
      if (mode.includes("n")) {
        y += dy;
        h -= dy;
      }
      if (w < MIN_PERCENT) {
        if (mode.includes("w")) x -= MIN_PERCENT - w;
        w = MIN_PERCENT;
      }
      if (h < MIN_PERCENT) {
        if (mode.includes("n")) y -= MIN_PERCENT - h;
        h = MIN_PERCENT;
      }
    }
    const round = (n) => Math.round(n * 10) / 10;
    look = { ...look, text_box: { x: round(x), y: round(y), w: round(w), h: round(h) } };
    paint(); // the box element stays where it is, so the drag carries on
  };
  const stop = () => {
    box.removeEventListener("pointermove", move);
    box.removeEventListener("pointerup", stop);
    box.removeEventListener("pointercancel", stop);
    syncTools();
  };
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", stop);
  box.addEventListener("pointercancel", stop);
}

function draw() {
  const slides = paint();
  const strip = $("ed-slides");
  strip.replaceChildren(
    ...slides.map((_, i) =>
      h(
        "button",
        {
          type: "button",
          class: i === slideAt ? "chosen" : "",
          onclick: () => {
            slideAt = i;
            draw();
          },
        },
        String(i + 1),
      ),
    ),
  );
  syncTools();
}

function syncTools() {
  const now = effective();
  const on = (id, value) => $(id).classList.toggle("chosen", Boolean(value));
  on("ed-bold", now.bold);
  on("ed-italic", now.italic);
  on("ed-caps", now.uppercase);
  on("ed-shadow", now.shadow !== false);
  $("ed-align").querySelectorAll("button").forEach((b) =>
    b.classList.toggle("chosen", b.dataset.align === (now.align ?? "center")),
  );
  $("ed-position").querySelectorAll("button").forEach((b) =>
    b.classList.toggle("chosen", b.dataset.position === (now.position ?? "middle")),
  );
  if (now.font) $("ed-font").value = now.font;
  $("ed-color").value = now.text_color ?? "#ffffff";
  $("ed-outline").value = now.outline ?? 0;
  $("ed-size").value = size ?? now.text_size ?? 100;
  $("ed-theme").value = themeId ?? "";
  $("ed-lines").value = lines ? String(lines) : "";
}

function change(changes) {
  look = { ...look, ...changes };
  draw();
}

// ---- the Info boxes edit the title lines at the top of the words

function header(key) {
  const found = $("editor-text").value.match(new RegExp(`^${key}:[ \\t]*(.*)$`, "im"));
  return found ? found[1].trim() : "";
}

function setHeader(key, value) {
  const area = $("editor-text");
  const line = new RegExp(`^${key}:.*(\\r?\\n)?`, "im");
  let text = area.value;
  if (line.test(text)) text = text.replace(line, value ? `${key}: ${value}\n` : "");
  else if (value) {
    // Under the title if there is one, otherwise at the very top.
    const title = text.match(/^Title:.*(\r?\n|$)/im);
    const at = title ? title.index + title[0].length : 0;
    const gap = title && !title[1] ? "\n" : "";
    text = `${text.slice(0, at)}${gap}${key}: ${value}\n${text.slice(at)}`;
  }
  area.value = text;
}

function fillInfo() {
  for (const box of document.querySelectorAll("#ed-inspector [data-key]")) {
    if (document.activeElement !== box) box.value = header(box.dataset.key);
  }
}

// ---- opening, closing, saving

export function openEditor(song = null) {
  songId = song?.id ?? null;
  original = song?.text ?? NEW_SONG;
  look = { ...(song?.look ?? {}) };
  themeId = song?.theme_id ?? null;
  lines = song?.lines_per_slide ?? null;
  size = song?.text_size ?? null;
  originalStyle = styleNow();
  slideAt = 0;
  $("editor-heading").textContent = song ? "Edit song" : "New song";
  $("editor-text").value = original;
  // Opening a draft usually means finishing it, but approving stays a choice.
  $("editor-status").value = song?.status ?? "approved";
  $("editor-error").textContent = "";
  $("ed-theme").replaceChildren(
    h("option", { value: "" }, "Default"),
    ...(shared.themes ?? []).map((t) => h("option", { value: t.id }, t.name)),
  );
  $("editor").showModal();
  fillInfo();
  draw();
  $("editor-text").focus();
  const cursor = song ? 0 : "Title: ".length;
  $("editor-text").setSelectionRange(cursor, cursor);
  $("editor-text").scrollTop = 0;
}

function close() {
  const changed = $("editor-text").value !== original || styleNow() !== originalStyle;
  if (!changed || confirm("Throw away your changes to this song?")) $("editor").close();
}

async function save() {
  if (saving) return;
  saving = true;
  const body = { text: $("editor-text").value, status: $("editor-status").value };
  try {
    let song = songId
      ? await api("PUT", `/songs/${songId}`, body)
      : await api("POST", "/songs", body);
    if (styleNow() !== originalStyle) {
      song = await api("PATCH", `/songs/${song.id}/style`, {
        look,
        theme_id: themeId,
        lines_per_slide: lines,
        text_size: size,
      });
    }
    $("editor").close();
    showSong(song);
    refreshResults({ keepSelection: true });
    loadSetlists();
    toast("Song saved.");
  } catch (error) {
    $("editor-error").textContent = error.message;
  } finally {
    saving = false;
  }
}

export function setUpEditor() {
  view = new SlideView($("ed-slide"), { video: "still" });
  box = h(
    "div",
    { class: "ed-box", title: "Drag to move the words", onpointerdown: (e) => drag(e, "move") },
    ...HANDLES.map((name) =>
      h("span", {
        class: `ed-handle ${name}`,
        title: "Drag to resize",
        onpointerdown: (e) => drag(e, name),
      }),
    ),
  );
  $("ed-canvas").append(box);
  $("ed-font").replaceChildren(...FONTS.map((f) => h("option", {}, f)));
  addLetterButtons($("editor-letters"), $("editor-text"));
  $("new-song").addEventListener("click", () => openEditor());
  $("editor-save").addEventListener("click", save);
  $("editor-cancel").addEventListener("click", close);
  $("editor-text").addEventListener("input", () => {
    fillInfo();
    draw();
  });
  $("editor-text").addEventListener("keyup", () => {
    // Show the slide the cursor is on.
    const text = $("editor-text").value;
    const upTo = text.slice(0, $("editor-text").selectionStart);
    const before = slidesOf(upTo);
    const index = Math.max(0, before.length - 1);
    if (index !== slideAt && index < slidesOf(text).length) {
      slideAt = index;
      draw();
    }
  });
  const flip = (key) => change({ [key]: !effective()[key] });
  $("ed-bold").addEventListener("click", () => flip("bold"));
  $("ed-italic").addEventListener("click", () => flip("italic"));
  $("ed-caps").addEventListener("click", () => flip("uppercase"));
  $("ed-shadow").addEventListener("click", () =>
    change({ shadow: effective().shadow === false }),
  );
  $("ed-color").addEventListener("input", (e) => change({ text_color: e.target.value }));
  $("ed-font").addEventListener("change", (e) => change({ font: e.target.value }));
  $("ed-outline").addEventListener("input", (e) => change({ outline: Number(e.target.value) }));
  $("ed-align").addEventListener("click", (e) => {
    if (e.target.dataset.align) change({ align: e.target.dataset.align });
  });
  $("ed-position").addEventListener("click", (e) => {
    if (e.target.dataset.position) change({ position: e.target.dataset.position });
  });
  const bump = (step) => {
    size = Math.max(20, Math.min(300, (size ?? effective().text_size ?? 100) + step));
    draw();
  };
  $("ed-smaller").addEventListener("click", () => bump(-10));
  $("ed-larger").addEventListener("click", () => bump(10));
  $("ed-size").addEventListener("change", (e) => {
    size = Math.max(20, Math.min(300, Number(e.target.value) || 100));
    draw();
  });
  $("ed-theme").addEventListener("change", (e) => {
    themeId = e.target.value || null;
    draw();
  });
  $("ed-lines").addEventListener("change", (e) => {
    lines = e.target.value ? Number(e.target.value) : null;
    draw();
  });
  $("ed-reset").addEventListener("click", () => {
    look = {}; // also puts the words back in the usual place
    size = null;
    draw();
  });
  $("ed-inspector-toggle").addEventListener("click", () => {
    $("ed-inspector").hidden = !$("ed-inspector").hidden;
    $("ed-inspector-toggle").classList.toggle("chosen", !$("ed-inspector").hidden);
  });
  for (const box of document.querySelectorAll("#ed-inspector [data-key]")) {
    box.addEventListener("input", () => {
      setHeader(box.dataset.key, box.value.trim());
      draw();
    });
  }
  $("editor").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.ctrlKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
  });
}
