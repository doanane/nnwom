// Live type mode: for a song that is not in the library.

import { $, api, shared, toast } from "../core/common.js";
import { addLetterButtons } from "../core/letters.js";
import { refreshResults } from "../library/library.js";
import { showSong } from "../panels/preview.js";

const HINT = "Empty Enter: new verse · [Chorus]: chorus · Esc: close";

let draftId = null;
let newSection = false;
let queue = Promise.resolve();

export function openLiveType() {
  // Carry on with the draft only if it is still what is on screen.
  if (shared.live?.song_id !== draftId) forgetDraft();
  $("live-type").hidden = false;
  $("live-type-input").focus();
}

function closeLiveType() {
  $("live-type").hidden = true;
  $("live-type-input").blur();
  refreshResults({ keepSelection: true });
}

function forgetDraft() {
  draftId = null;
  newSection = false;
  $("live-type-hint").textContent = HINT;
}

function submit() {
  const input = $("live-type-input");
  const line = input.value.trim();
  if (!line) {
    if (draftId) {
      newSection = true;
      $("live-type-hint").textContent = "The next line starts a new verse.";
    }
    return;
  }
  input.value = "";
  // One at a time, so lines stay in order and go into the same draft.
  queue = queue.then(() => send(line));
}

async function send(line) {
  try {
    const result = await api("POST", "/live/type", {
      line,
      draft_id: draftId,
      new_section: newSection,
    });
    draftId = result.draft_id;
    newSection = false;
    $("live-type-hint").textContent = HINT;
    showSong(result.song, result.state.slide_index);
  } catch (error) {
    const input = $("live-type-input");
    input.value = input.value ? `${line} ${input.value}` : line; // do not lose words
    toast(error.message, true);
  }
}

export function setUpLiveType() {
  const input = $("live-type-input");
  addLetterButtons($("live-type-letters"), input);
  $("live-type-hint").textContent = HINT;
  $("open-live-type").addEventListener("click", openLiveType);
  $("live-type-close").addEventListener("click", closeLiveType);
  $("live-type-another").addEventListener("click", () => {
    forgetDraft();
    input.value = "";
    input.focus();
    toast("The next line starts a new song.");
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeLiveType();
    }
  });
}
