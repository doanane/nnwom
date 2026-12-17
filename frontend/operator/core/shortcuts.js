// Keyboard control. PageDown and PageUp are what presentation clickers send.

import { live, shared } from "./common.js";
import { openFinder, toggleListening } from "../library/finder.js";
import { toggleFollowing } from "../panels/follow.js";
import { isTextField } from "./letters.js";
import { focusSearch } from "../library/library.js";
import { openLiveType } from "../dialogs/livetype.js";
import { goLive } from "../panels/preview.js";

const NEXT = ["ArrowRight", "ArrowDown", " ", "PageDown"];
const PREVIOUS = ["ArrowLeft", "ArrowUp", "PageUp"];
const SCREENS = { b: "black", x: "clear", g: "logo" };

function onKey(event) {
  if (document.querySelector("dialog[open]")) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if ((event.ctrlKey || event.metaKey) && key === "k") {
    event.preventDefault();
    focusSearch();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (isTextField(event.target)) return;

  let run = null;
  if (key === " " && shared.live?.media?.kind === "video") {
    run = () => !event.repeat && live("media_play");
  } else if (NEXT.includes(key)) run = () => live("next");
  else if (PREVIOUS.includes(key)) run = () => live("prev");
  else if (/^[1-9]$/.test(key)) run = () => live("section", { section: Number(key) });
  else if (key === "c") run = () => live("chorus");
  else if (SCREENS[key]) run = () => !event.repeat && live(SCREENS[key]);
  else if (key === "l") run = openLiveType;
  else if (key === "f") run = () => openFinder();
  else if (key === "m") run = () => !event.repeat && toggleListening();
  else if (key === "a") run = () => !event.repeat && toggleFollowing();
  else if (key === "/") run = focusSearch;
  // Enter on a focused button presses that button instead.
  else if (key === "Enter" && !event.target.closest?.("button:not(.slide-row), a")) {
    run = () => !event.repeat && goLive();
  }
  if (!run) return;
  event.preventDefault(); // no scrolling, and no "l" typed into the box
  run();
}

export function setUpShortcuts() {
  document.addEventListener("keydown", onKey);
  // Space must mean "next slide", not "press the last clicked button again".
  document.addEventListener("keyup", (event) => {
    if (event.key !== " " || isTextField(event.target)) return;
    if (!document.querySelector("dialog[open]")) event.preventDefault();
  });
  document.addEventListener("click", (event) => {
    const clicked = event.target.closest("button, a, summary, input[type=checkbox]");
    // detail is 0 for keyboard "clicks"; those users keep their focus.
    if (clicked && event.detail > 0 && !clicked.closest("dialog")) clicked.blur();
  });
}
