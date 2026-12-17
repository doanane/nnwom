// The File, Edit, Live and View menus. Each entry presses a button that
// already exists, so a menu and its button always do the same thing.

import { $, shared } from "./common.js";
import { closeMenu, openMenu } from "./menu.js";
import { showTab } from "./tabs.js";
import { focusSearch } from "../library/library.js";
import { previewed } from "../panels/preview.js";
import { resetLayout } from "./layout.js";
import { exitApp, openScheduleDialog, saveSchedule } from "../dialogs/schedulefile.js";

const PREVIEW_KEY = "nnwom-preview";
const LINE = { separator: true };

/** An entry that presses the button with this id. */
function press(label, id, hint = "") {
  const button = $(id);
  return {
    label,
    hint,
    checked: button.classList.contains("on"),
    disabled: button.disabled,
    action: () => button.click(),
  };
}

const tab = (label, name) => ({ label, action: () => showTab(name) });

const previewShown = () => !document.body.classList.contains("no-preview");

function showPreview(shown) {
  document.body.classList.toggle("no-preview", !shown);
  localStorage.setItem(PREVIEW_KEY, shown ? "on" : "off");
}

const MENUS = {
  file: () => [
    press("New song", "new-song"),
    press("Import files…", "import-songs"),
    LINE,
    press("New schedule", "setlist-new"),
    { label: "Save schedule", hint: "Ctrl+S", action: saveSchedule },
    { label: "Save schedule as…", action: () => saveSchedule({ saveAs: true }) },
    { label: "Open schedule…", action: openScheduleDialog },
    press("Delete schedule", "setlist-delete"),
    LINE,
    press("Service log", "open-log"),
    press("Settings", "open-settings"),
    LINE,
    { label: "Exit", action: exitApp },
  ],
  edit: () => {
    const song = previewed();
    return [
      { label: "Edit the words", disabled: !song, action: () => shared.openEditor(song) },
      {
        label: "Add to schedule",
        disabled: !song,
        action: () => shared.addToSetlist(song.id),
      },
      LINE,
      { label: "Search songs", hint: "Ctrl+K", action: focusSearch },
    ];
  },
  live: () => [
    press("Go Live", "go-live", "Enter"),
    press("Previous slide", "prev", "PageUp"),
    press("Next slide", "next", "Space"),
    LINE,
    press("Logo", "logo", "G"),
    press("Black", "black", "B"),
    press("Clear", "clear", "X"),
    LINE,
    press("Automatic slides", "follow", "A"),
    press("Live typing", "open-live-type", "L"),
    press("Countdown…", "open-countdown"),
    LINE,
    press("Open the live screen", "open-projector"),
  ],
  view: () => [
    tab("Songs", "songs"),
    tab("Online", "online"),
    tab("Media", "media"),
    tab("Themes", "themes"),
    LINE,
    {
      label: "Preview panel",
      checked: previewShown(),
      action: () => showPreview(!previewShown()),
    },
    { label: "Reset layout", action: resetLayout },
    LINE,
    press("Stage screen", "open-stage"),
    press("Phone remote", "open-remote"),
  ],
};

export function setUpMenuBar() {
  showPreview(localStorage.getItem(PREVIEW_KEY) !== "off");
  const titles = [...document.querySelectorAll("#menubar [data-opens]")];
  let open = null;

  function show(title) {
    open = title;
    for (const other of titles) other.classList.toggle("open", other === title);
    const box = title.getBoundingClientRect();
    openMenu(box.left, box.bottom, MENUS[title.dataset.opens]());
  }

  for (const title of titles) {
    title.addEventListener("click", () => {
      if (open === title && !$("menu").hidden) closeMenu();
      else show(title);
    });
    // With one menu open, pointing at the next title opens that one.
    title.addEventListener("pointerenter", () => {
      if (open && open !== title && !$("menu").hidden) show(title);
    });
  }
  $("menu").addEventListener("menuclosed", () => {
    open = null;
    for (const title of titles) title.classList.remove("open");
  });
}
