// Drag and drop: songs, pictures, videos, themes and files from the laptop can
// be dragged to where they are wanted.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";

const TYPES = {
  item: "application/x-nnwom-item", // a schedule row being moved
  song: "application/x-nnwom-song",
  media: "application/x-nnwom-media",
  theme: "application/x-nnwom-theme",
  online: "application/x-nnwom-online", // a search result not saved yet
  files: "Files",
};

/**
 * Let `element` be dragged. `data` names what it carries, for example
 * { song: id }. A small label with an icon follows the pointer.
 */
export function draggable(element, data, label, iconName) {
  element.setAttribute("draggable", "true");
  element.addEventListener("dragstart", (event) => {
    for (const [kind, value] of Object.entries(data)) {
      event.dataTransfer.setData(TYPES[kind], value);
    }
    event.dataTransfer.effectAllowed = "copyMove";
    const chip = h("div", { class: "drag-chip" }, icon(iconName), label);
    document.body.append(chip);
    event.dataTransfer.setDragImage(chip, 16, 18);
    setTimeout(() => chip.remove()); // the browser has taken its picture
  });
}

function clearMarks(except = null) {
  for (const marked of document.querySelectorAll(".dropping")) {
    if (marked !== except) marked.classList.remove("dropping");
  }
}

/**
 * Accept drops on `element`.
 *
 * `accepts` maps each kind to the words shown while it hovers, and a function
 * to run when it is dropped: { song: ["Show now", (id, event) => ...] }.
 * The first kind that the dragged thing carries wins. `files` receives a list.
 */
export function dropZone(element, accepts, { over, leave } = {}) {
  const kindOf = (event) =>
    Object.keys(accepts).find((kind) =>
      event.dataTransfer.types.includes(TYPES[kind]),
    );
  const done = () => {
    element.classList.remove("dropping");
    leave?.();
  };
  element.classList.add("drop-zone");
  element.addEventListener("dragover", (event) => {
    const kind = kindOf(event);
    if (!kind) return;
    event.preventDefault();
    event.stopPropagation(); // an inner place wins over the one around it
    clearMarks(element);
    element.dataset.drop = accepts[kind][0];
    element.classList.add("dropping");
    over?.(event, kind);
  });
  element.addEventListener("dragleave", (event) => {
    if (!element.contains(event.relatedTarget)) done();
  });
  element.addEventListener("drop", (event) => {
    const kind = kindOf(event);
    if (!kind) return;
    event.preventDefault();
    event.stopPropagation();
    const value =
      kind === "files"
        ? [...event.dataTransfer.files]
        : event.dataTransfer.getData(TYPES[kind]);
    accepts[kind][1](value, event);
    done();
  });
}

export function setUpDragging() {
  document.addEventListener("dragend", () => clearMarks());
  // A file dropped in the wrong place must not replace the operator screen.
  for (const kind of ["dragover", "drop"]) {
    document.addEventListener(kind, (event) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      if (kind === "dragover") event.dataTransfer.dropEffect = "none";
      else clearMarks();
    });
  }
}
