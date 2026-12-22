import { useEffect } from "react";
import type { Operator } from "./store";

const NEXT = ["ArrowRight", "ArrowDown", " ", "PageDown"];
const PREVIOUS = ["ArrowLeft", "ArrowUp", "PageUp"];
const SCREENS: Record<string, string> = { b: "black", x: "clear", g: "logo" };

export function isTextField(element: EventTarget | null): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  return (
    element instanceof HTMLInputElement &&
    !["checkbox", "radio", "button", "submit", "file", "color"].includes(element.type)
  );
}

/** Keyboard control. PageDown and PageUp are what presentation clickers send. */
export function useShortcuts(op: Operator, extra: { search: () => void; finder: () => void; listen: () => void; type: () => void; auto: () => void; verse: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if ((event.ctrlKey || event.metaKey) && key === "k") {
        event.preventDefault();
        extra.search();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextField(event.target)) return;

      let run: (() => void) | null = null;
      if (key === " " && op.live?.media?.kind === "video") {
        run = () => !event.repeat && void op.liveCommand("media_play");
      } else if (NEXT.includes(key)) run = () => void op.liveCommand("next");
      else if (PREVIOUS.includes(key)) run = () => void op.liveCommand("prev");
      else if (/^[1-9]$/.test(key)) run = () => void op.liveCommand("section", { section: Number(key) });
      else if (key === "f") run = () => extra.finder();
      else if (key === "m") run = () => extra.listen();
      else if (key === "l") run = () => extra.type();
      else if (key === "a") run = () => extra.auto();
      else if (key === "v") run = () => extra.verse();
      else if (key === "c") run = () => void op.liveCommand("chorus");
      else if (SCREENS[key]) run = () => !event.repeat && void op.liveCommand(SCREENS[key]);
      // Enter on a focused button presses that button instead.
      else if (key === "Enter" && !(event.target as Element | null)?.closest?.("button:not(.slide-row), a")) {
        run = () => !event.repeat && op.goLive();
      }
      if (!run) return;
      event.preventDefault(); // no scrolling, and no "l" typed into the box
      run();
    };
    // Space must mean "next slide", not "press the last clicked button again".
    const keyUp = (event: KeyboardEvent) => {
      if (event.key !== " " || isTextField(event.target)) return;
      if (!document.querySelector("dialog[open]")) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      const clicked = (event.target as Element).closest("button, a, summary, input[type=checkbox]") as HTMLElement | null;
      // detail is 0 for keyboard "clicks"; those users keep their focus.
      if (clicked && event.detail > 0 && !clicked.closest("dialog")) clicked.blur();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", keyUp);
    document.addEventListener("click", click);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", keyUp);
      document.removeEventListener("click", click);
    };
  }, [op, extra]);
}

/** Alt+E types ɛ and Alt+O types ɔ in any text box. Shift gives capitals. */
export function useLetterKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const letter = ({ KeyE: "ɛƐ", KeyO: "ɔƆ" } as Record<string, string>)[event.code];
      const field = event.target as HTMLInputElement | HTMLTextAreaElement;
      if (!letter || !isTextField(field) || field.selectionStart == null) return;
      event.preventDefault();
      field.setRangeText(letter[event.shiftKey ? 1 : 0], field.selectionStart, field.selectionEnd ?? field.selectionStart, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
