// The bottom area: Songs, Online & Listen, Media, Themes.

import { $ } from "./common.js";

const listeners = new Map();

/** Run `action` whenever the tab is opened. */
export function onTab(name, action) {
  listeners.set(name, action);
}

export function showTab(name) {
  for (const button of $("tabs").children) {
    button.classList.toggle("active", button.dataset.tab === name);
  }
  for (const tab of document.querySelectorAll("#resources > .tab")) {
    tab.hidden = tab.id !== `tab-${name}`;
  }
  listeners.get(name)?.();
}

export const isTabOpen = (name) => !$(`tab-${name}`).hidden;

export function setUpTabs() {
  for (const button of $("tabs").children) {
    button.addEventListener("click", () => showTab(button.dataset.tab));
  }

  // Drag the dividing line to give the library more or less room.
  const splitter = $("splitter");
  const apply = (height) => {
    const limited = Math.max(150, Math.min(height, innerHeight - 300));
    document.documentElement.style.setProperty("--resources", `${limited}px`);
    return limited;
  };
  const saved = Number(localStorage.getItem("nnwom-resources"));
  if (saved) apply(saved);
  splitter.addEventListener("pointerdown", (event) => {
    splitter.setPointerCapture(event.pointerId);
    const move = (e) => {
      localStorage.setItem("nnwom-resources", apply(innerHeight - e.clientY));
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener(
      "pointerup",
      () => splitter.removeEventListener("pointermove", move),
      { once: true },
    );
  });
}
