// Typing ɛ ɔ ŋ on an ordinary keyboard.

import { h } from "/static/shared/ui.js";

const LETTERS = ["ɛ", "ɔ", "Ɛ", "Ɔ", "ŋ"];

export function isTextField(element) {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLSelectElement) return true;
  if (element?.isContentEditable) return true;
  return (
    element instanceof HTMLInputElement &&
    !["checkbox", "radio", "button", "submit", "file", "color"].includes(element.type)
  );
}

function insert(field, letter) {
  field.setRangeText(letter, field.selectionStart, field.selectionEnd, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** One-click letter buttons that type into `field`. */
export function addLetterButtons(container, field) {
  container.replaceChildren(
    ...LETTERS.map((letter) =>
      h(
        "button",
        {
          type: "button",
          tabindex: "-1",
          // Do not take the cursor away from the text.
          onmousedown: (event) => event.preventDefault(),
          onclick: () => {
            field.focus();
            insert(field, letter);
          },
        },
        letter,
      ),
    ),
  );
}

/** Alt+E types ɛ and Alt+O types ɔ in any text box. Shift gives capitals. */
export function setUpLetterKeys() {
  document.addEventListener("keydown", (event) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    const letter = { KeyE: "ɛƐ", KeyO: "ɔƆ" }[event.code];
    const field = event.target;
    if (!letter || !isTextField(field) || field.selectionStart == null) return;
    event.preventDefault();
    insert(field, letter[event.shiftKey ? 1 : 0]);
  });
}
