// Resizable panels, as in EasyWorship: drag the line between two panels to make
// one wider, double-click a line to fold the panel beside it away (and again to
// bring it back), or maximise a panel with the button in its header. The choice
// is remembered.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";
import { $ } from "./common.js";

const KEY = "nnwom-layout";
// Shares of the width: Schedule and Preview. Live has the rest.
const USUAL = { a: 0.56 / 2.56, b: 1 / 2.56 };
const SNAP = 0.05; // narrower than this folds the panel away
const SCALE = 1000; // grid tracks need flex factors that add up to more than 1
const PANELS = [
  { name: "schedule", id: "schedule", title: "Schedule" },
  { name: "preview", id: "preview-panel", title: "Preview" },
  { name: "live", id: "live-panel", title: "Live" },
];

let sizes = { ...USUAL };
let folded = {}; // what a folded panel had, to bring it back: { a: 0.2 }
let maximised = null; // a panel name, or null
let workspace;
let handles = [];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (saved && saved.a >= 0 && saved.b >= 0 && saved.a + saved.b <= 1) {
      sizes = { a: saved.a, b: saved.b };
      folded = saved.folded ?? {};
    }
  } catch {
    // Unreadable: the usual layout.
  }
}

function save() {
  localStorage.setItem(KEY, JSON.stringify({ ...sizes, folded }));
}

/** The width of each panel as a share of the whole. */
function shares() {
  if (maximised) {
    return PANELS.map((panel) => (panel.name === maximised ? 1 : 0));
  }
  return [sizes.a, sizes.b, Math.max(0, 1 - sizes.a - sizes.b)];
}

function apply() {
  const tracks = shares().map((share) => `minmax(0, ${Math.round(share * SCALE)}fr)`);
  workspace.style.setProperty("--cols", tracks.join(" "));
  PANELS.forEach(({ name, id, title }, i) => {
    const button = $(id).querySelector(".panel-max");
    const on = maximised === name;
    button.replaceChildren(icon(on ? "shrink" : "expand"));
    button.title = on ? `Restore ${title}` : `Make ${title} fill the screen`;
    $(id).classList.toggle("folded", shares()[i] === 0);
  });
  requestAnimationFrame(place);
}

/** Put the grips on the lines between the panels. */
function place() {
  const box = workspace.getBoundingClientRect();
  const edges = [$("schedule"), $("preview-panel")];
  handles.forEach((handle, i) => {
    const panel = edges[i].getBoundingClientRect();
    handle.style.left = `${panel.right - box.left - 4}px`;
    const noPreview = i === 1 && document.body.classList.contains("no-preview");
    handle.hidden = Boolean(maximised) || noPreview;
  });
}

function drag(index, event) {
  event.preventDefault();
  const handle = handles[index];
  const box = workspace.getBoundingClientRect();
  const live = Math.max(0, 1 - sizes.a - sizes.b);
  handle.setPointerCapture(event.pointerId);
  const move = (at) => {
    const share = Math.min(1, Math.max(0, (at.clientX - box.left) / box.width));
    if (index === 0) {
      // Schedule against Preview; Live keeps its width.
      sizes.a = Math.min(share, 1 - live);
      sizes.b = 1 - live - sizes.a;
    } else {
      // Preview against Live; Schedule keeps its width.
      sizes.b = Math.min(share - sizes.a, 1 - sizes.a);
      sizes.b = Math.max(0, sizes.b);
    }
    apply();
  };
  const end = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    // A panel dragged almost shut folds away.
    if (sizes.a < SNAP) sizes.a = 0;
    if (sizes.b < SNAP) sizes.b = 0;
    if (1 - sizes.a - sizes.b < SNAP) {
      sizes.b = Math.max(0, sizes.b - (SNAP - (1 - sizes.a - sizes.b)));
    }
    save();
    apply();
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
}

/** Fold the panel left of grip `index` away, or bring it back. */
function fold(index) {
  const key = index === 0 ? "a" : "b";
  if (sizes[key] > 0) {
    folded[key] = sizes[key];
    sizes[key] = 0;
  } else {
    // Live keeps at least a seventh of the width.
    const other = index === 0 ? sizes.b : sizes.a;
    sizes[key] = Math.min(folded[key] ?? USUAL[key], 1 - other - 0.15);
  }
  save();
  apply();
}

function maximise(name) {
  maximised = maximised === name ? null : name;
  apply();
}

/** View > Reset layout. */
export function resetLayout() {
  sizes = { ...USUAL };
  folded = {};
  maximised = null;
  localStorage.removeItem(KEY);
  apply();
}

export function setUpLayout() {
  workspace = $("workspace");
  load();
  handles = [0, 1].map((index) => {
    const handle = h("div", {
      class: "col-split",
      title: "Drag to resize. Double-click to fold the panel away or bring it back.",
      onpointerdown: (event) => drag(index, event),
      ondblclick: () => fold(index),
    });
    workspace.append(handle);
    return handle;
  });
  for (const panel of PANELS) {
    const button = h("button", {
      type: "button",
      class: "compact panel-max",
      onclick: () => maximise(panel.name),
    });
    $(panel.id).querySelector("header").append(button);
  }
  apply();
  new ResizeObserver(place).observe(workspace);
}
