// The Songs tab: search as you type, or browse the whole library.

import { icon } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, live, shared, toast } from "../core/common.js";
import { draggable, dropZone } from "../core/drag.js";
import { openFinder } from "./finder.js";
import { addFiles, chooseFiles } from "./importing.js";
import { addRecording, openSyncSong } from "../dialogs/syncsong.js";
import { shareSongs } from "./songpack.js";
import { openMenu, openMenuAt } from "../core/menu.js";
import { preview, previewed, showSong } from "../panels/preview.js";
import { showTab } from "../core/tabs.js";

const DEBOUNCE_MS = 80;
const BROWSE_LIMIT = 400;
const FIELDS = [
  ["any", "Any field"],
  ["title", "Title"],
  ["author", "Author"],
  ["copyright", "Copyright"],
  ["words", "Words"],
];

let rows = [];
let selected = 0;
let chosen = new Set(); // ids picked with Ctrl or Shift, to share together
let draftsOnly = false;
let shownQuery = null; // the query `rows` answers
let request = 0;
let timer;
let field = "any"; // where the typed words are looked for
let since = ""; // only songs added after this time ("" shows them all)

/** The moment the "Added" filter starts from, as the database writes times. */
function sinceTime() {
  const choice = $("added-filter").value;
  let start;
  if (choice === "today") {
    start = new Date();
    start.setHours(0, 0, 0, 0);
  } else if (choice === "date") {
    const day = $("added-date").value; // yyyy-mm-dd, the laptop's own day
    start = day ? new Date(`${day}T00:00:00`) : null;
  } else if (choice) {
    start = new Date(Date.now() - Number(choice) * 86_400_000);
  }
  return start ? start.toISOString() : "";
}

const query = () => $("search").value.trim();

export async function refreshResults({ keepSelection = false } = {}) {
  clearTimeout(timer);
  const asked = query();
  const number = ++request;
  since = sinceTime();
  const recent = since ? `since=${encodeURIComponent(since)}` : "";
  const browse = [draftsOnly && "status=draft", recent].filter(Boolean).join("&");
  const found = await attempt(async () => {
    if (!asked) return api("GET", `/songs${browse ? `?${browse}` : ""}`);
    const hits = await api(
      "GET",
      `/search?q=${encodeURIComponent(asked)}&field=${field}&limit=${BROWSE_LIMIT}`,
    );
    if (!since) return hits;
    const added = new Set((await api("GET", `/songs?${recent}`)).map((song) => song.id));
    return hits.filter((hit) => added.has(hit.song_id ?? hit.id));
  });
  if (!found || number !== request) return; // a newer search is on its way
  const previousId = rows[selected]?.id;
  rows = found.map((row) => ({ ...row, id: row.song_id ?? row.id }));
  if (asked && draftsOnly) rows = rows.filter((row) => row.status === "draft");
  shownQuery = asked;
  const kept = keepSelection ? rows.findIndex((row) => row.id === previousId) : -1;
  selected = Math.max(kept, 0);
  chosen = new Set([...chosen].filter((id) => rows.some((row) => row.id === id)));
  render(asked);
}

/** The text that matched, with the matching part highlighted. */
function highlighted(text, ranges) {
  const letters = Array.from(text); // the server counts characters this way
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

function render(asked) {
  const total = rows.length;
  const word = asked
    ? total === 1 ? "match" : "matches"
    : total === 1 ? "song" : "songs";
  $("results-count").textContent = `${total} ${word}`;
  const full = (text) => h("td", { class: "full", colspan: "3" }, text);
  const online = asked
    ? h(
        "tr",
        { class: "action", onclick: () => openFinder(asked) },
        full(`Search online for “${asked}”`),
      )
    : null;
  if (!total) {
    const message = asked
      ? "No match"
      : since
        ? "No songs added in that time"
        : draftsOnly
          ? "No drafts"
          : "No songs yet";
    fill($("results"), h("tr", {}, full(message)), online);
    return;
  }
  fill($("results"), ...rows.slice(0, BROWSE_LIMIT).map(renderRow), online);
  select(selected);
}

function renderRow(row, index) {
  const asked = shownQuery;
  const name = row.in_title ? highlighted(row.title, row.highlights) : [row.title];
  const match =
    asked && !row.in_title
      ? [`${row.section_label}: `, ...highlighted(row.line, row.highlights)]
      : null;
  const line = h(
    "tr",
    {
      class: "song",
      onclick: (event) => {
        if (event.ctrlKey || event.metaKey) {
          if (!chosen.size) chosen.add(rows[selected]?.id);
          chosen.has(row.id) ? chosen.delete(row.id) : chosen.add(row.id);
          select(index);
          return;
        }
        if (event.shiftKey) {
          const [from, to] = [Math.min(selected, index), Math.max(selected, index)];
          chosen = new Set(rows.slice(from, to + 1).map((r) => r.id));
          select(selected);
          return;
        }
        chosen.clear();
        select(index);
        preview(row.id);
      },
      // As in EasyWorship: a double-click puts the song in the schedule.
      ondblclick: () => {
        chosen.clear();
        preview(row.id);
        shared.addToSetlist(row.id);
      },
      oncontextmenu: (event) => {
        event.preventDefault();
        if (!chosen.has(row.id)) chosen.clear();
        select(index);
        openMenu(event.clientX, event.clientY, songMenu());
      },
    },
    h(
      "td",
      {},
      h(
        "div",
        { class: "name" },
        icon("music"),
        h("span", {}, ...name),
        row.status === "draft" && h("span", { class: "badge" }, "Draft"),
      ),
      match && h("div", { class: "match" }, ...match),
    ),
    h("td", {}, row.artist ?? ""),
    h("td", {}, row.credit ?? ""),
  );
  draggable(line, { song: row.id }, row.title, "music");
  return line;
}

function select(index) {
  const items = $("results").querySelectorAll("tr.song");
  if (!items.length) return;
  selected = Math.max(0, Math.min(index, items.length - 1));
  items.forEach((item, i) =>
    item.classList.toggle("selected", i === selected || chosen.has(rows[i]?.id)),
  );
  items[selected].scrollIntoView({ block: "nearest" });
}

async function choose(previewOnly) {
  // Never act on results for what was typed a moment ago.
  if (shownQuery !== query()) await refreshResults();
  const row = rows[selected];
  if (shownQuery !== query()) return;
  if (!row) {
    // Nothing saved matches, so Enter looks on the internet.
    if (query() && !previewOnly) openFinder(query());
    return;
  }
  preview(row.id, previewOnly ? null : 0);
  if (!previewOnly) {
    $("search").blur(); // the slide keys work straight away
    live("goto", { song_id: row.id, slide_index: 0 });
  }
}

export function focusSearch() {
  showTab("songs");
  $("search").focus();
  $("search").select();
}

// ---- the add and options menus

const addMenu = () => [
  { label: "New song", icon: "plus", action: () => shared.openEditor() },
  { label: "Import files", icon: "import", action: chooseFiles },
  { label: "Search online", icon: "globe", action: () => openFinder(query()) },
];

function songMenu() {
  const row = rows[selected];
  const none = !row;
  const withSong = (action) => () =>
    attempt(async () => action(await api("GET", `/songs/${row.id}`)));
  return [
    { label: "Show on screen", icon: "send", action: () => choose(false) },
    {
      label: "Add to schedule",
      icon: "queue",
      action: () => shared.addToSetlist(row.id),
    },
    {
      label: "Edit",
      icon: "edit",
      action: withSong((song) => shared.openEditor(song)),
    },
    {
      label: "Sync with a recording…",
      icon: "music",
      action: () => openSyncSong(row.id),
    },
    {
      label: "Teach Listen this recording…",
      icon: "mic",
      action: () => addRecording(row.id),
    },
    { label: "Export as text file", icon: "upload", action: withSong(download) },
    { label: "Delete", icon: "trash", action: () => remove(row) },
  ]
    .map((item) => ({ ...item, disabled: none }))
    .concat([
      {
        label: chosen.size > 1 ? `Share ${chosen.size} songs as a file…` : "Share as a song file…",
        icon: "upload",
        disabled: none,
        action: () => shareSongs(chosen.size > 1 ? [...chosen] : [row.id]),
      },
      {
        label: "Select all songs",
        icon: "queue",
        disabled: !rows.length,
        action: () => {
          chosen = new Set(rows.map((r) => r.id));
          select(selected);
        },
      },
    ]);
}

function download(song) {
  const name = song.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "song";
  const link = h("a", {
    href: URL.createObjectURL(new Blob([song.text], { type: "text/plain" })),
    download: `${name}.txt`,
  });
  link.click();
  URL.revokeObjectURL(link.href);
}

async function remove(row) {
  if (!confirm(`Delete “${row.title}”? This cannot be undone.`)) return;
  await attempt(async () => {
    await api("DELETE", `/songs/${row.id}`);
    if (previewed()?.id === row.id) showSong(null);
    toast("Song deleted.");
    refreshResults();
  });
}

function showDrafts(drafts) {
  draftsOnly = drafts;
  $("show-all").classList.toggle("active", !drafts);
  $("show-drafts").classList.toggle("active", drafts);
  refreshResults();
}

/** The menu of places to search, with the chosen one ticked. */
function fieldMenu() {
  return FIELDS.map(([value, label]) => ({
    label,
    checked: value === field,
    action: () => {
      field = value;
      showField();
      $("search").focus();
      refreshResults();
    },
  }));
}

function showField() {
  const label = FIELDS.find(([value]) => value === field)[1];
  $("search").placeholder = field === "any" ? "Search any field" : `Search ${label.toLowerCase()}`;
  $("search-field").title = `Search in: ${label}`;
  $("search-field").classList.toggle("narrowed", field !== "any");
}

export function setUpLibrary() {
  const search = $("search");
  $("search-field").replaceChildren(icon("search"), icon("down"));
  $("search-field").addEventListener("click", (event) =>
    openMenuAt(event.currentTarget, fieldMenu()),
  );
  showField();
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(refreshResults, DEBOUNCE_MS);
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      select(selected + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      if (event.ctrlKey && query()) openFinder(query());
      else choose(event.shiftKey);
    } else if (event.key === "Escape") {
      event.preventDefault(); // keep the typed words
      search.blur();
    }
  });
  $("add-menu").addEventListener("click", (event) =>
    openMenuAt(event.currentTarget, addMenu()),
  );
  $("gear-menu").addEventListener("click", (event) =>
    openMenuAt(event.currentTarget, songMenu()),
  );
  $("added-filter").addEventListener("change", () => {
    $("added-date").hidden = $("added-filter").value !== "date";
    refreshResults();
  });
  $("added-date").addEventListener("change", () => refreshResults());
  $("select-all").addEventListener("click", () => {
    chosen = new Set(rows.slice(0, BROWSE_LIMIT).map((row) => row.id));
    select(selected);
    toast(`${chosen.size} ${chosen.size === 1 ? "song" : "songs"} chosen.`);
  });
  // Send what is chosen, or everything shown when nothing is chosen.
  $("send-songs").addEventListener("click", () => {
    const ids = chosen.size ? [...chosen] : rows.slice(0, BROWSE_LIMIT).map((row) => row.id);
    if (ids.length) shareSongs(ids);
    else toast("There are no songs to send.", true);
  });
  $("show-all").addEventListener("click", () => showDrafts(false));
  $("show-drafts").addEventListener("click", () => showDrafts(true));

  // Files can be dragged in from Windows.
  dropZone($("library"), {
    files: [
      "Import",
      async (files) => {
        const [first] = await addFiles(files);
        if (first?.song_id) preview(first.song_id);
      },
    ],
  });
  refreshResults();
}
