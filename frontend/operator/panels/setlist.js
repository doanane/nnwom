// The Schedule: the songs, pictures and videos for one service, in order.

import { icon, kindIcon } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, emptyState, live, shared, toast } from "../core/common.js";
import { draggable, dropZone } from "../core/drag.js";
import { openMenu } from "../core/menu.js";
import { useResult } from "../library/finder.js";
import { findMedia, setBackground } from "../library/media.js";
import { addFiles } from "../library/importing.js";
import { preview, previewed, previewedMedia, previewMedia } from "./preview.js";
import { forgetSongs, songDetails, thumbnail } from "./thumbs.js";

let setlist = null;
let queue = Promise.resolve(); // additions happen one after another
let dirty = false; // changed since the schedule was saved or opened

/** Has the schedule got something in it that was not saved to a file? */
export const scheduleDirty = () => dirty && (setlist?.items.length ?? 0) > 0;
export const markSaved = () => {
  dirty = false;
};
export const currentSetlistId = () => setlist?.id ?? null;

/** Show the schedule with this id. */
export async function showSetlist(id) {
  setlist = { id };
  await loadSetlists();
}
const opened = new Set(); // songs whose slides are listed under them

/** Today's date on this laptop, as YYYY-MM-DD. */
export function today() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

/** Reload the list of schedules and the chosen one (today's by default). */
export async function loadSetlists() {
  forgetSongs();
  await attempt(async () => {
    const all = await api("GET", "/setlists");
    const chosen =
      all.find((s) => s.id === setlist?.id) ??
      all.find((s) => s.service_date === today());
    setlist = chosen ? await api("GET", `/setlists/${chosen.id}`) : null;
    $("setlist-select").replaceChildren(
      h("option", { value: "" }, chosen ? "None" : "Today"),
      ...all.map((s) =>
        h(
          "option",
          { value: s.id },
          `${s.service_date === today() ? "Today" : s.service_date} · ${s.name}`,
        ),
      ),
    );
    $("setlist-select").value = setlist?.id ?? "";
    render();
  });
}

async function create(name) {
  setlist = await api("POST", "/setlists", { name, service_date: today() });
  await loadSetlists();
}

/**
 * Add to the schedule, at `index` or at the end. Each item is
 * { song_id } or { media_id }.
 */
export function schedule(items, index = null) {
  queue = queue.then(() =>
    attempt(async () => {
      if (!items.length) return;
      if (!setlist) await create("Church service");
      let at = index;
      for (const item of items) {
        const body = at === null ? item : { ...item, index: at++ };
        setlist = await api("POST", `/setlists/${setlist.id}/items`, body);
      }
      dirty = true;
      render();
      toast(`Added to “${setlist.name}”.`);
    }),
  );
  return queue;
}

export const addToSetlist = (songId) => schedule([{ song_id: songId }]);

function change(method, path, body) {
  return attempt(async () => {
    setlist = await api(method, path, body);
    if (method !== "GET") dirty = true;
    render();
  });
}

const asMedia = (item) => ({
  id: item.media_id,
  kind: item.kind,
  name: item.title,
  url: item.url,
});

export const itemById = (id) => setlist?.items.find((item) => item.id === id);

/** Put a scheduled item in Preview. */
export function open(item) {
  if (!item) return;
  if (item.kind === "song") preview(item.song_id);
  else previewMedia(asMedia(item));
}

/** Put a scheduled item on the projector. */
export function show(item) {
  if (!item) return;
  if (item.kind === "song") {
    preview(item.song_id, 0);
    live("goto", { song_id: item.song_id, slide_index: 0 });
  } else {
    previewMedia(asMedia(item));
    live("media", { media_id: item.media_id });
  }
}

/** Draw the small pictures again after a song's look changed. */
export function redrawSchedule() {
  forgetSongs();
  render();
}

/** Mark what is live and what is in Preview. */
export function markScheduleItems() {
  const media = shared.live?.media;
  for (const row of $("setlist-items").querySelectorAll(".item")) {
    const { song, media: id } = row.dataset;
    const isLive = media ? id === media.id : song === shared.live?.song_id;
    const isShown = id ? id === previewedMedia()?.id : song === previewed()?.id;
    row.classList.toggle("live", Boolean(isLive && (song || id)));
    row.classList.toggle("shown", Boolean(isShown && (song || id)));
  }
  for (const row of $("setlist-items").querySelectorAll(".sub-slide")) {
    const on =
      !media &&
      row.dataset.of === shared.live?.song_id &&
      Number(row.dataset.index) === shared.live.slide_index;
    row.classList.toggle("live", on);
  }
}

function render() {
  $("setlist-delete").disabled = !setlist;
  const list = $("setlist-items");
  if (!setlist?.items.length) {
    fill(list, emptyState("queue", "Drag songs or media here", "li"));
    return;
  }
  fill(
    list,
    ...setlist.items.flatMap((item) => [
      renderItem(item),
      item.song_id && opened.has(item.id) && renderSlides(item),
    ]),
  );
  markScheduleItems();
}

const KINDS = { song: "Song", image: "Picture", video: "Video" };
const kindName = (item) =>
  item.status === "draft"
    ? "Draft song"
    : item.song_kind === "message"
      ? "Presentation"
      : KINDS[item.kind];

/** The small picture of a schedule row, with its kind in the corner. */
function shot(item) {
  const box = h("div", { class: "shot" });
  const kind = h("span", { class: "kind" }, icon(kindIcon(item.kind)));
  if (item.kind === "image") {
    box.append(h("img", { src: item.url, alt: "", draggable: "false" }));
  } else {
    const made = item.song_id
      ? songDetails(item.song_id).then(
          (song) => song && thumbnail(song.theme, [], song.slides?.[0]?.decor),
        )
      : Promise.resolve(
          thumbnail({ background_type: "video", media: { url: item.url } }),
        );
    made.then((found) => found && box.prepend(found));
  }
  box.append(kind);
  return box;
}

function twisty(item) {
  if (!item.song_id) return h("span", { class: "twisty" });
  const open = opened.has(item.id);
  const toggle = (event) => {
    event.stopPropagation();
    if (open) opened.delete(item.id);
    else opened.add(item.id);
    render();
  };
  const words = open ? "Hide the slides" : "Show the slides";
  return h(
    "button",
    {
      type: "button",
      class: "twisty",
      title: words,
      "aria-label": `${words} of ${item.title}`,
      "aria-expanded": String(open),
      onclick: toggle,
      ondblclick: (event) => event.stopPropagation(),
    },
    icon(open ? "down" : "next"),
  );
}

/** A song's slides under its row: click to prepare, double-click to show. */
function renderSlides(item) {
  const list = h("ol", {});
  songDetails(item.song_id).then((song) => {
    if (!song) return;
    list.append(
      ...song.slides.map((slide) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              type: "button",
              class: "sub-slide",
              "data-of": song.id,
              "data-index": slide.index,
              onclick: () => preview(song.id, slide.index),
              ondblclick: () => {
                preview(song.id, slide.index);
                live("goto", { song_id: song.id, slide_index: slide.index });
              },
            },
            h("div", { class: "shot" }, thumbnail(song.theme, slide.lines, slide.decor)),
            h("span", { class: "first" }, slide.lines[0] ?? ""),
          ),
        ),
      ),
    );
    markScheduleItems();
  });
  return h("li", { class: "sub-slides" }, list);
}

function renderItem(item) {
  const still = (event) => event.stopPropagation();
  const row = h(
    "li",
    {
      class: item.sung ? "item sung" : "item",
      "data-id": item.id,
      "data-song": item.song_id,
      "data-media": item.media_id,
      onclick: () => open(item),
      ondblclick: () => show(item),
      oncontextmenu: (event) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY, itemMenu(item));
      },
    },
    twisty(item),
    shot(item),
    h(
      "div",
      { class: "about" },
      h("span", { class: "name", title: item.title }, item.title),
      h(
        "span",
        { class: "note", title: item.note ?? "" },
        item.note ? `${kindName(item)} · ${item.note}` : kindName(item),
      ),
    ),
    h(
      "button",
      {
        type: "button",
        class: "remove",
        title: "Remove",
        "aria-label": `Remove ${item.title}`,
        onclick: (event) => {
          still(event);
          change("DELETE", `/setlist-items/${item.id}`);
        },
        ondblclick: still,
      },
      icon("close"),
    ),
    h("input", {
      type: "checkbox",
      title: "Done",
      checked: item.sung,
      onclick: still,
      ondblclick: still,
      onchange: (event) =>
        change("PATCH", `/setlist-items/${item.id}`, { sung: event.target.checked }),
    }),
  );
  const carried = item.song_id ? { song: item.song_id } : { media: item.media_id };
  draggable(row, { item: item.id, ...carried }, item.title, kindIcon(item.kind));
  return row;
}

// ---- the menu of a right-click, as in EasyWorship

/** Change the words shown for this place in the schedule. */
function rename(item, key, question, usual) {
  const answer = prompt(question, usual ?? "");
  if (answer === null) return;
  change("PATCH", `/setlist-items/${item.id}`, { [key]: answer });
}

function moveBy(item, step) {
  const ids = setlist.items.map((i) => i.id);
  const from = ids.indexOf(item.id);
  const to = from + step;
  if (to < 0 || to >= ids.length) return;
  ids.splice(from, 1);
  ids.splice(to, 0, item.id);
  change("PUT", `/setlists/${setlist.id}/order`, { item_ids: ids });
}

async function editItem(item) {
  if (item.song_kind === "message") return shared.openMessageEditor(item.song_id);
  if (!item.song_id) return;
  const song = await attempt(() => api("GET", `/songs/${item.song_id}`));
  if (song) shared.openEditor(song);
}

function itemMenu(item) {
  const at = setlist.items.findIndex((i) => i.id === item.id);
  const songs = setlist.items.filter((i) => i.song_id);
  return [
    { label: "Show on screen", icon: "send", action: () => show(item) },
    { label: "Show in Preview", icon: "screen", action: () => open(item) },
    { separator: true },
    {
      label: item.song_kind === "message" ? "Edit Presentation…" : "Edit Item…",
      icon: "edit",
      disabled: !item.song_id,
      action: () => editItem(item),
    },
    {
      label: "Edit Title…",
      action: () => rename(item, "title", "Title shown in this schedule:", item.title),
    },
    {
      label: "Edit Note…",
      action: () => rename(item, "note", "Note for this place in the schedule:", item.note),
    },
    { separator: true },
    { label: "Move Item Up", icon: "up", disabled: at <= 0, action: () => moveBy(item, -1) },
    {
      label: "Move Item Down",
      icon: "down",
      disabled: at >= setlist.items.length - 1,
      action: () => moveBy(item, 1),
    },
    { separator: true },
    {
      label: item.sung ? "Mark as not done" : "Mark as done",
      icon: "check",
      action: () => change("PATCH", `/setlist-items/${item.id}`, { sung: !item.sung }),
    },
    {
      label: "Remove from Schedule",
      icon: "trash",
      action: () => change("DELETE", `/setlist-items/${item.id}`),
    },
    { separator: true },
    {
      label: "Expand All Items",
      disabled: !songs.length,
      action: () => {
        for (const i of songs) opened.add(i.id);
        render();
      },
    },
    {
      label: "Collapse All Items",
      disabled: !opened.size,
      action: () => {
        opened.clear();
        render();
      },
    },
    { separator: true },
    { label: "Refresh Thumbnails", action: redrawSchedule },
  ];
}

// ---- dropping onto the schedule

/** The row under the pointer, and whether the drop goes after it. */
function place(event) {
  // Over a song's slides counts as just after the song.
  const slides = event.target.closest?.("#setlist-items .sub-slides");
  if (slides) return { row: slides.previousElementSibling, after: true };
  const row = event.target.closest?.("#setlist-items .item");
  if (!row) return { row: null, after: false };
  const box = row.getBoundingClientRect();
  return { row, after: event.clientY > box.top + box.height / 2 };
}

/** Where in the list a drop would go; null means at the end. */
function indexAt(event) {
  const { row, after } = place(event);
  if (!row) return null;
  const at = setlist.items.findIndex((item) => item.id === row.dataset.id);
  return at + (after ? 1 : 0);
}

function unmark() {
  for (const row of $("setlist-items").querySelectorAll(".item")) {
    row.classList.remove("drop-before", "drop-after", "drop-on");
  }
}

/** A picture or video held over the middle of a song is its background, as in EasyWorship. */
function songUnder(event, kind) {
  if (kind !== "media") return null;
  const row = event.target.closest?.("#setlist-items .item");
  if (!row?.dataset.song) return null;
  const box = row.getBoundingClientRect();
  const inside = event.clientY > box.top + box.height * 0.25 && event.clientY < box.bottom - box.height * 0.25;
  return inside ? row : null;
}

function mark(event, kind) {
  unmark();
  const onto = songUnder(event, kind);
  if (onto) {
    onto.classList.add("drop-on");
    $("schedule").dataset.drop = "Background for this song";
    return;
  }
  const { row, after } = place(event);
  row?.classList.add(after ? "drop-after" : "drop-before");
}

async function backgroundFor(row, mediaId) {
  const media = findMedia(mediaId);
  if (!media) return;
  await setBackground(media, row.dataset.song);
  forgetSongs();
  render();
}

function move(itemId, index) {
  const ids = setlist?.items.map((item) => item.id) ?? [];
  const from = ids.indexOf(itemId);
  if (from < 0) return;
  let to = index ?? ids.length;
  if (from < to) to -= 1; // the list is shorter once the row is taken out
  if (to === from) return;
  ids.splice(from, 1);
  ids.splice(to, 0, itemId);
  change("PUT", `/setlists/${setlist.id}/order`, { item_ids: ids });
}

export function setUpSetlist() {
  $("setlist-select").addEventListener("change", async (event) => {
    const id = event.target.value;
    event.target.blur();
    if (!(await shared.guardSchedule?.())) {
      event.target.value = setlist?.id ?? ""; // the operator chose to stay
      return;
    }
    dirty = false;
    if (id) change("GET", `/setlists/${id}`);
    else {
      setlist = null;
      render();
    }
  });
  $("setlist-new").addEventListener("click", async () => {
    if (!(await shared.guardSchedule?.())) return;
    const name = prompt("Name of the new schedule for today:", "Church service");
    if (!name?.trim()) return;
    dirty = false;
    attempt(() => create(name.trim()));
  });
  $("setlist-delete").addEventListener("click", () => {
    if (!setlist || !confirm(`Delete the schedule “${setlist.name}”?`)) return;
    attempt(async () => {
      await api("DELETE", `/setlists/${setlist.id}`);
      setlist = null;
      dirty = false;
      await loadSetlists();
    });
  });

  // The position is read at once: the list may change while files upload.
  dropZone(
    $("schedule"),
    {
      item: ["Move here", (id, event) => move(id, indexAt(event))],
      song: ["Add to schedule", (id, e) => schedule([{ song_id: id }], indexAt(e))],
      media: [
        "Add to schedule",
        (id, e) => {
          const onto = songUnder(e, "media");
          if (onto) backgroundFor(onto, id);
          else schedule([{ media_id: id }], indexAt(e));
        },
      ],
      online: [
        "Save and schedule",
        async (key, event) => {
          const index = indexAt(event);
          const song = await useResult(key, { save: true });
          if (song) schedule([{ song_id: song.id }], index);
        },
      ],
      files: [
        "Add to schedule",
        async (files, event) => {
          const index = indexAt(event);
          schedule(await addFiles(files), index);
        },
      ],
    },
    { over: mark, leave: unmark },
  );
  loadSetlists();
}
