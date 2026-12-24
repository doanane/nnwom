import { useEffect, useState, type FormEvent } from "react";
import type { ApiError, RemoteApi } from "../lib/api";
import { bookPart, bookRest, booksFor, finishBook } from "../lib/bookHint";
import { useStored } from "../lib/useStored";

type Version = { id: string; short: string; name: string };

/** Type a verse on the phone, and it is on the screen. */
export function BibleTab({
  api,
  guard,
  onShown,
}: {
  api: RemoteApi;
  guard: (failure: unknown) => ApiError;
  onShown: () => void;
}) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [version, setVersion] = useStored("nnwom-remote-bible", "kjv");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Version[]>("bible").then(setVersions).catch(guard);
  }, [api, guard]);

  const typing = bookPart(text);
  const rest = bookRest(text);
  const choices = typing && !/\s$/.test(typing) ? booksFor(typing).slice(0, 6) : [];

  const show = async (event: FormEvent) => {
    event.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setNote("");
    try {
      await api.post("bible", { q, version });
      navigator.vibrate?.(25);
      setText("");
      onShown();
    } catch (failure) {
      const known = guard(failure);
      if (known.status !== 401) setNote(known.status === 404 ? "That is not a place in the Bible. Try John 3:16." : known.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={show} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 py-1.5">
      <div className="relative rounded-md bg-well">
        {rest && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre rounded-md border border-transparent p-3.5 text-[1.1rem]">
            <span className="invisible">{text}</span>
            <span className="text-dim">{rest}</span>
          </div>
        )}
        <input
          type="text"
          value={text}
          onChange={(event) => setText(finishBook(event.target.value, text))}
          placeholder="John 3:16"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus
          className="w-full rounded-md border border-edge bg-transparent p-3.5 text-[1.1rem] [user-select:text]"
        />
      </div>
      {choices.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {choices.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setText(`${name} `)}
              className="min-h-[40px] rounded-md border border-edge bg-well px-3 text-[0.95rem]"
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <select
        value={version}
        onChange={(event) => setVersion(event.target.value)}
        aria-label="Bible"
        className="rounded-md border border-edge bg-well p-3 text-[1.05rem]"
      >
        {versions.map((v) => <option key={v.id} value={v.id}>{v.short} · {v.name}</option>)}
      </select>
      <button type="submit" disabled={busy || !text.trim()} className="min-h-[52px] rounded-md bg-blue text-[1.05rem] font-bold disabled:opacity-50">
        Show
      </button>
      <p role="alert" className="m-0 min-h-[1.2em] text-center text-sm text-warn">{note}</p>
    </form>
  );
}
