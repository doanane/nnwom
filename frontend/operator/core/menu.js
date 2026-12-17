// A small pop-up menu for the add and options buttons, and for right-clicks.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";
import { $ } from "./common.js";

let openedBy = null;

export function closeMenu() {
  $("menu").hidden = true;
  openedBy = null;
  $("menu").dispatchEvent(new Event("menuclosed"));
}

function entry(item) {
  if (item.separator) return h("li", { class: "separator" });
  const mark = item.checked ? "check" : item.icon;
  return h(
    "li",
    {},
    h(
      "button",
      {
        type: "button",
        disabled: Boolean(item.disabled),
        onclick: () => {
          closeMenu();
          item.action();
        },
      },
      mark ? icon(mark) : h("span", { class: "no-icon" }),
      h("span", { class: "words" }, item.label),
      item.hint && h("span", { class: "hint" }, item.hint),
    ),
  );
}

/**
 * `items` are { label, icon, action, disabled, checked, hint } or
 * { separator: true }. Open next to a point.
 */
export function openMenu(x, y, items) {
  const menu = $("menu");
  menu.replaceChildren(...items.map(entry));
  menu.hidden = false;
  // Keep it inside the window.
  menu.style.left = `${Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6))}px`;
  menu.style.top = `${Math.max(6, Math.min(y, innerHeight - menu.offsetHeight - 6))}px`;
}

/** Open a menu above a button; clicking the button again closes it. */
export function openMenuAt(button, items) {
  const again = openedBy === button && !$("menu").hidden;
  closeMenu();
  if (again) return;
  const box = button.getBoundingClientRect();
  openMenu(box.left, box.bottom, items);
  const height = $("menu").offsetHeight;
  if (box.top - height - 6 > 0) {
    $("menu").style.top = `${box.top - height - 6}px`;
  }
  openedBy = button;
}

export function setUpMenu() {
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest("#menu, [data-menu]")) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("menu").hidden) {
      event.preventDefault();
      closeMenu();
    }
  });
}
