import { useEffect, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useDialogs } from "./dialogState";
import { useVerses } from "./verse";

type Version = { id: string; short: string };
type Passage = { reference: string; short: string; verses: { n: number; text: string }[] };
type Hit = { reference: string; text: string };

/** Type "jn 3 16" anywhere and press Enter: the verse is on the screen. */
export function VerseDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "verse";
  const verses = useVerses();
  const [versions, setVersions] = useState<Version[]>([]);
  const [version, setVersion] = useState(() => localStorage.getItem("nnwom-bible") || "kjv");
  const [text, setText] = useState("");
  const [passage, setPassage] = useState<Passage | null>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (!open) return;
    setText("");
    setPassage(null);
    setHits([]);
    void api<{ versions: Version[] }>("GET", "/bible").then((all) => setVersions(all.versions)).catch(() => undefined);
  }, [open, dialogs.biblesVersion]);

  // What is typed is looked up a moment later: a place first, then the words.
  useEffect(() => {
    const typed = text.trim();
    if (!open || !typed) {
      setPassage(null);
      setHits([]);
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const place = await api<Passage>("GET", `/bible/passage?q=${encodeURIComponent(typed)}&version=${version}`).catch(() => null);
      if (!current) return;
      setPassage(place);
      setAt(0);
      if (place) return setHits([]);
      const found = await api<Hit[]>("GET", `/bible/search?q=${encodeURIComponent(typed)}&version=${version}`).catch(() => []);
      if (current) setHits(found.slice(0, 6));
    }, 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, version, open]);

  const choose = (id: string) => {
    localStorage.setItem("nnwom-bible", id);
    setVersion(id);
  };

  const go = (how: "show" | "preview" | "schedule") => {
    const q = passage ? text.trim() : hits[at]?.reference;
    if (!q) return;
    const ref = { q, version };
    void verses[how](ref);
    dialogs.close();
  };

  return (
    <Dialog id="verse" className="narrow" open={open} onClose={dialogs.close}>
      <h2>Verse</h2>
      <div className="bar">
        <input
          id="verse-input"
          type="text"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="John 3:16, or a few words"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setAt((now) => Math.max(0, Math.min(hits.length - 1, now + (e.key === "ArrowDown" ? 1 : -1))));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(e.shiftKey ? "preview" : e.ctrlKey ? "schedule" : "show");
            }
          }}
        />
        <select aria-label="Bible" value={version} onChange={(e) => choose(e.target.value)}>
          {versions.map((v) => <option key={v.id} value={v.id}>{v.short}</option>)}
        </select>
      </div>
      <div id="verse-found">
        {passage && (
          <>
            <strong>{passage.reference} ({passage.short})</strong>
            <p>{passage.verses.slice(0, 3).map((v) => v.text).join(" ")}{passage.verses.length > 3 ? " …" : ""}</p>
          </>
        )}
        {!passage && hits.map((hit, i) => (
          <div key={hit.reference} className={i === at ? "hit on" : "hit"} onClick={() => setAt(i)} onDoubleClick={() => go("show")}>
            <strong>{hit.reference}</strong> {hit.text}
          </div>
        ))}
        {!passage && !hits.length && text.trim() && <p className="note">No place or verse found.</p>}
      </div>
      <p className="hint">Enter shows it. Shift+Enter previews. Ctrl+Enter schedules.</p>
    </Dialog>
  );
}
