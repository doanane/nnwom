import { useRef, useState } from "react";
import { api } from "./api";
import { LetterButtons } from "./letters";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { useUi } from "./uiState";
import type { Song } from "./types";

const HINT = "Empty Enter: new verse · [Chorus]: chorus · Esc: close";

/** Live type: for a song that is not in the library. */
export function LiveType() {
  const op = useOp();
  const { toast } = useToast();
  const ui = useUi();
  const input = useRef<HTMLInputElement>(null);
  const draft = useRef<string | null>(null);
  const newSection = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [hint, setHint] = useState(HINT);

  // Carry on with the draft only if it is still what is on screen.
  if (ui.liveType && op.live?.song_id !== draft.current && draft.current !== null) {
    draft.current = null;
    newSection.current = false;
    if (hint !== HINT) setHint(HINT);
  }

  const send = async (line: string) => {
    try {
      const result = await api<{ draft_id: string; song: Song; state: { slide_index: number } }>("POST", "/live/type", {
        line,
        draft_id: draft.current,
        new_section: newSection.current,
      });
      draft.current = result.draft_id;
      newSection.current = false;
      setHint(HINT);
      op.showSong(result.song, result.state.slide_index);
    } catch (error) {
      const field = input.current;
      if (field) field.value = field.value ? `${line} ${field.value}` : line; // do not lose words
      toast((error as Error).message, true);
    }
  };

  const submit = () => {
    const field = input.current!;
    const line = field.value.trim();
    if (!line) {
      if (draft.current) {
        newSection.current = true;
        setHint("The next line starts a new verse.");
      }
      return;
    }
    field.value = "";
    // One at a time, so lines stay in order and go into the same draft.
    queue.current = queue.current.then(() => send(line));
  };

  const close = () => {
    ui.setLiveType(false);
    op.bumpLibrary();
  };

  return (
    <div id="live-type" hidden={!ui.liveType}>
      <div className="bar">
        <strong>Live type</strong>
        <span className="spacer" />
        <button
          id="live-type-another"
          type="button"
          title="Start another song"
          onClick={() => {
            draft.current = null;
            newSection.current = false;
            setHint(HINT);
            if (input.current) input.current.value = "";
            input.current?.focus();
            toast("The next line starts a new song.");
          }}
        >
          <span className="label">New song</span>
        </button>
        <button id="live-type-close" type="button" className="compact" title="Close (Esc)" aria-label="Close (Esc)" onClick={close}>×</button>
      </div>
      <LetterButtons id="live-type-letters" field={() => input.current as unknown as HTMLTextAreaElement} />
      <input
        id="live-type-input"
        ref={input}
        type="text"
        maxLength={500}
        autoComplete="off"
        spellCheck={false}
        placeholder="Type a line, press Enter"
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
      />
      <p id="live-type-hint" className="help">{hint}</p>
    </div>
  );
}
