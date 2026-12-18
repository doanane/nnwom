const LETTERS = ["ɛ", "ɔ", "Ɛ", "Ɔ", "ŋ"];

/** Put a letter where the cursor is, and tell React the text changed. */
export function insertLetter(field: HTMLTextAreaElement | HTMLInputElement, letter: string) {
  field.setRangeText(letter, field.selectionStart ?? 0, field.selectionEnd ?? 0, "end");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** One-click ɛ ɔ ŋ buttons that type into the field they are given. */
export function LetterButtons({ field, id = "editor-letters" }: { field: () => HTMLTextAreaElement | null; id?: string }) {
  return (
    <div id={id} className="letters">
      {LETTERS.map((letter) => (
        <button
          key={letter}
          type="button"
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const target = field();
            if (!target) return;
            target.focus();
            insertLetter(target, letter);
          }}
        >
          {letter}
        </button>
      ))}
    </div>
  );
}
