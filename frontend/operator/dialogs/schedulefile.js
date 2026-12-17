// Saving the schedule to a file, opening one again, and the question asked when
// the schedule has changes that were not saved: on Exit, on the window's close
// button, and before another schedule replaces it.

import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, shared, toast } from "../core/common.js";
import { refreshResults } from "../library/library.js";
import {
  currentSetlistId,
  markSaved,
  scheduleDirty,
  showSetlist,
} from "../panels/setlist.js";

let leaving = false; // Nnwom is closing, so the browser need not ask again
let asking = false;

/** "The current Schedule is not saved." Resolves to "yes", "no" or "cancel". */
function askSave() {
  return new Promise((resolve) => {
    const dialog = $("save-schedule");
    let answer = "cancel"; // Esc, or closing the box
    const choose = (name) => () => {
      answer = name;
      dialog.close();
    };
    $("save-yes").onclick = choose("yes");
    $("save-no").onclick = choose("no");
    $("save-cancel").onclick = choose("cancel");
    dialog.addEventListener("close", () => resolve(answer), { once: true });
    dialog.showModal();
    $("save-yes").focus();
  });
}

const handles = new Map(); // schedule id -> the file chosen with Save As
const TYPES = [{ description: "Nnwom schedule", accept: { "application/json": [".nnwom"] } }];

/**
 * Save the schedule. The first time (or with `saveAs`) Windows asks where, as in
 * EasyWorship; a copy always goes to Nnwom's own folder too. False if cancelled.
 */
export async function saveSchedule({ saveAs = false } = {}) {
  const id = currentSetlistId();
  if (!id) {
    toast("There is no schedule to save.", true);
    return false;
  }
  let handle = saveAs ? null : handles.get(id);
  if (!handle && window.showSaveFilePicker) {
    try {
      const name = (await api("GET", `/setlists/${id}`)).name;
      handle = await window.showSaveFilePicker({
        suggestedName: `${name}.nnwom`,
        types: TYPES,
      });
      handles.set(id, handle);
    } catch (error) {
      if (error.name === "AbortError") return false; // Cancel
      handle = null; // no picker here: the copy in Nnwom's folder is the save
    }
  }
  const saved = await attempt(() => api("POST", `/setlists/${id}/save`));
  if (!saved) return false;
  if (handle) {
    try {
      const data = await api("GET", `/setlists/${id}/export`);
      const file = await handle.createWritable();
      await file.write(JSON.stringify(data, null, 2));
      await file.close();
    } catch (error) {
      toast(`Could not write ${handle.name}: ${error.message}`, true);
      return false;
    }
  }
  markSaved();
  toast(
    handle
      ? `Saved ${handle.name}. A copy is in ${saved.path}`
      : `Schedule saved: ${saved.path}`,
  );
  return true;
}

/**
 * Before the schedule is replaced or closed: ask if it has unsaved changes.
 * True when it is fine to go on.
 */
export async function guardSchedule() {
  if (!scheduleDirty()) return true;
  const answer = await askSave();
  if (answer === "cancel") return false;
  if (answer === "yes" && !(await saveSchedule())) return false;
  markSaved(); // "No": the changes are left behind
  return true;
}

async function closeApp() {
  leaving = true;
  await fetch("/api/system/quit", { method: "POST" }).catch(() => {});
  window.close();
  document.body.append(
    h("div", { class: "closed" }, "Nnwom has closed. You can close this window."),
  );
}

/** File > Exit. */
export async function exitApp() {
  if (await guardSchedule()) closeApp();
}

/** The window's own close button was pressed and the operator chose to stay. */
async function askAfterStaying() {
  if (leaving || asking || !scheduleDirty()) return;
  asking = true;
  const answer = await askSave();
  asking = false;
  if (answer === "cancel") return;
  if (answer === "yes" && !(await saveSchedule())) return;
  closeApp();
}

async function openFile(file) {
  $("open-schedule").close();
  if (!(await guardSchedule())) return;
  const opened = await attempt(() => api("POST", "/schedule-files/open", { file }));
  if (opened) await finishOpen(opened);
}

/** File > Open schedule: the saved ones, newest first. */
export async function openScheduleDialog() {
  const files = await attempt(() => api("GET", "/schedule-files"));
  if (!files) return;
  fill(
    $("open-schedule-list"),
    ...(files.length
      ? files.map((file) =>
          h(
            "li",
            {},
            h(
              "button",
              { type: "button", onclick: () => openFile(file.file) },
              h("strong", {}, file.name),
              h("span", {}, `${file.service_date} · ${file.items} items`),
            ),
          ),
        )
      : [h("li", { class: "empty" }, "No saved schedules yet. Use File > Save schedule.")]),
  );
  $("open-schedule").showModal();
}

/** Open a schedule file chosen anywhere on the laptop. */
async function browse() {
  if (!window.showOpenFilePicker) return;
  let chosen;
  try {
    [chosen] = await window.showOpenFilePicker({
      types: [{ description: "Nnwom schedule", accept: { "application/json": [".nnwom", ".json"] } }],
    });
  } catch {
    return; // Cancel
  }
  $("open-schedule").close();
  if (!(await guardSchedule())) return;
  const data = JSON.parse(await (await chosen.getFile()).text().catch(() => "null"));
  const opened = await attempt(() => api("POST", "/schedule-files/import", { data }));
  if (opened) await finishOpen(opened);
}

async function finishOpen(opened) {
  await showSetlist(opened.setlist.id);
  markSaved();
  const missing = opened.skipped.length;
  toast(
    missing
      ? `Opened. These were not found: ${opened.skipped.join(", ")}.`
      : `Opened “${opened.setlist.name}”.`,
    missing > 0,
  );
}

/** Nnwom was started by double-clicking a .nnwom file. */
async function openFromAddress() {
  const path = new URLSearchParams(location.search).get("open");
  if (!path) return;
  history.replaceState(null, "", location.pathname);
  if (/\.nnwomsongs$/i.test(path)) {
    const result = await attempt(() => api("POST", "/songs/pack/open-path", { path }));
    if (result) {
      toast(`Added ${result.added.length} ${result.added.length === 1 ? "song" : "songs"}.`);
      await refreshResults();
    }
    return;
  }
  const opened = await attempt(() => api("POST", "/schedule-files/open-path", { path }));
  if (opened) await finishOpen(opened);
}

export function setUpScheduleFiles() {
  shared.guardSchedule = guardSchedule;
  $("open-browse").addEventListener("click", browse);
  openFromAddress();
  // The window was closed with the close button (the browser's own question was
  // answered "Leave"): keep a copy in Nnwom's folder so nothing is lost.
  window.addEventListener("pagehide", () => {
    const id = currentSetlistId();
    if (!leaving && id && scheduleDirty()) navigator.sendBeacon(`/api/setlists/${id}/save`);
  });
  $("save-schedule-button").addEventListener("click", () => saveSchedule());
  window.addEventListener("beforeunload", (event) => {
    if (leaving || !scheduleDirty()) return;
    // The browser asks "Leave site?" itself. If the answer is to stay, ours follows.
    event.preventDefault();
    event.returnValue = "";
    setTimeout(askAfterStaying, 500);
  });
  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      saveSchedule();
    }
  });
}
