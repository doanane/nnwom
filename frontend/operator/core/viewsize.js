// How big the schedule and the slide lists are drawn: Large, Medium or Small
// pictures, or a compact Ledger view. A small menu in each panel's header.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";
import { $ } from "./common.js";
import { openMenuAt } from "./menu.js";

const SIZES = [
  ["large", "Large"],
  ["medium", "Medium"],
  ["small", "Small"],
  ["ledger", "Ledger view"],
];
const LISTS = [
  { key: "schedule", header: "#schedule > header", list: "setlist-items", before: "setlist-new" },
  { key: "preview", header: "#preview-panel > header", list: "preview" },
  { key: "live", header: "#live-panel > header", list: "live-slides" },
];

const chosen = (key) => localStorage.getItem(`nnwom-view-${key}`) ?? "medium";

function apply({ key, list }) {
  const box = $(list);
  for (const [name] of SIZES) box.classList.remove(`view-${name}`);
  box.classList.add(`view-${chosen(key)}`);
}

export function setUpViewSizes() {
  for (const target of LISTS) {
    const button = h(
      "button",
      {
        type: "button",
        class: "compact view-size",
        "data-menu": "",
        title: "How the list is drawn",
        "aria-label": "How the list is drawn",
        onclick: () =>
          openMenuAt(
            button,
            SIZES.map(([name, label]) => ({
              label,
              checked: chosen(target.key) === name,
              action: () => {
                localStorage.setItem(`nnwom-view-${target.key}`, name);
                apply(target);
              },
            })),
          ),
      },
      icon("swatches"),
      icon("down"),
    );
    const header = document.querySelector(target.header);
    const before = target.before && $(target.before);
    if (before) header.insertBefore(button, before);
    else header.append(button);
    apply(target);
  }
}
