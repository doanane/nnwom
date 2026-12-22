import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { dragProps } from "./dnd";
import { useDialogs } from "./dialogState";
import { Icon } from "./icons";
import { EmptyState } from "./SlideRows";
import { useToast } from "./Toast";
import { useVerses, type VerseRef } from "./verse";

const MORE = "__more";
type Version = { id: string; short: string; name: string };
type Book = { name: string; verses: number[] };
type Verse = { n: number; text: string };
type Passage = { version: string; short: string; book: string; chapter: number; reference: string; verses: Verse[]; chapters: number };
type Hit = { reference: string; text: string };

/** The Bible tab: type a verse or a few words, pick the verses, put them on the screen. */
export function BibleTab() {
  const { attempt } = useToast();
  const dialogs = useDialogs();
  const verses = useVerses();
  const [versions, setVersions] = useState<Version[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [version, setVersion] = useState(() => localStorage.getItem("nnwom-bible") || "kjv");
  const [text, setText] = useState("");
  const [passage, setPassage] = useState<Passage | null>(null);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [note, setNote] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [pick, setPick] = useState<[number, number] | null>(null); // the verses chosen

  useEffect(() => {
    void attempt(async () => {
      const info = await api<{ versions: Version[]; books: Book[] }>("GET", `/bible?version=${version}`);
      setVersions(info.versions);
      setBooks(info.books);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, dialogs.biblesVersion]);

  const load = useCallback(
    async (q: string, ver = version) => {
      try {
        const found = await api<Passage>("GET", `/bible/passage?q=${encodeURIComponent(q)}&version=${ver}`);
        setPassage(found);
        setBook(books.find((b) => b.name === found.book) ?? null);
        setHits(null);
        setNote("");
        setPick(null);
        return true;
      } catch {
        return false;
      }
    },
    [version, books],
  );

  const find = async (q: string) => {
    const typed = q.trim();
    if (!typed) return;
    if (await load(typed)) return;
    // Not a place in the Bible: look for the words.
    try {
      const found = await api<Hit[]>("GET", `/bible/search?q=${encodeURIComponent(typed)}&version=${version}`);
      setHits(found);
      setPassage(null);
      setNote(found.length ? "" : "No verse has those words.");
    } catch (failure) {
      setNote(failure instanceof Error ? failure.message : "Could not search.");
    }
  };

  const chooseVersion = (id: string) => {
    if (id === MORE) {
      dialogs.open("bibles");
      return;
    }
    localStorage.setItem("nnwom-bible", id);
    setVersion(id);
    if (passage) void load(passage.reference, id);
  };

  const step = (by: number) => passage && void load(`${passage.book} ${passage.chapter + by}`);

  /** The chosen verses of the chapter shown, or all of it. */
  const refFor = (only: [number, number] | null = pick): VerseRef => ({
    q: `${passage!.book} ${passage!.chapter}`,
    version,
    ...(only ? { first: Math.min(...only), last: Math.max(...only) } : {}),
  });
  const show = (only: [number, number] | null = pick) => passage && void verses.show(refFor(only));
  const preview = () => passage && void verses.preview(refFor());
  const schedule = () => passage && void verses.schedule(refFor());

  const choose = (n: number, extend: boolean) =>
    setPick((now) => (extend && now ? [now[0], n] : [n, n]));
  const chosen = (n: number) => pick !== null && n >= Math.min(...pick) && n <= Math.max(...pick);

  return (
    <div id="tab-bible" className="tab">
      <div id="bible">
        <div className="bible-left">
          <div className="bar">
            <select id="bible-version" aria-label="Bible" value={version} onChange={(e) => chooseVersion(e.target.value)}>
              {versions.map((v) => <option key={v.id} value={v.id} title={v.name}>{v.short}</option>)}
              <option value={MORE}>More available…</option>
            </select>
            <div className="searchbox">
              <Icon name="search" />
              <input
                id="bible-input"
                type="search"
                placeholder="John 3:16, or a few words"
                autoComplete="off"
                spellCheck={false}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void find(text);
                  }
                }}
              />
            </div>
            <button id="bible-go" type="button" className="primary" onClick={() => void find(text)}>Find</button>
          </div>
          {note && <p id="bible-note" role="status">{note}</p>}
          {hits && hits.length > 0 && (
            <ul id="bible-hits">
              {hits.map((hit) => (
                <li key={hit.reference} className="result" onClick={() => { setText(hit.reference); void load(hit.reference); }}>
                  <div className="name">{hit.reference}</div>
                  <div className="match">{hit.text}</div>
                </li>
              ))}
            </ul>
          )}
          {!hits && !book && (
            <div id="bible-books" aria-label="Books">
              {books.map((b) => <button key={b.name} type="button" onClick={() => setBook(b)}>{b.name}</button>)}
            </div>
          )}
          {!hits && book && (
            <div id="bible-chapters">
              <button type="button" className="back" onClick={() => setBook(null)}><Icon name="previous" />{book.name}</button>
              <div className="numbers">
                {book.verses.map((_, i) => (
                  <button key={i} type="button" className={passage?.book === book.name && passage.chapter === i + 1 ? "on" : ""} onClick={() => { setText(`${book.name} ${i + 1}`); void load(`${book.name} ${i + 1}`); }}>{i + 1}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div id="bible-passage">
          {!passage ? (
            <EmptyState icon="book" words="Choose a book, or type a verse" />
          ) : (
            <>
              <div className="bar">
                <button type="button" className="compact" title="Previous chapter" aria-label="Previous chapter" disabled={passage.chapter <= 1} onClick={() => step(-1)}><Icon name="previous" /></button>
                <h3 id="bible-title">{`${passage.reference} (${passage.short})`}</h3>
                <button type="button" className="compact" title="Next chapter" aria-label="Next chapter" disabled={passage.chapter >= passage.chapters} onClick={() => step(1)}><Icon name="next" /></button>
                <span className="spacer" />
                <button id="bible-show" type="button" className="primary" onClick={() => show()}><Icon name="send" />Show</button>
                <button id="bible-preview" type="button" onClick={preview}>Preview</button>
                <button id="bible-add" type="button" onClick={schedule}><Icon name="queue" />Schedule</button>
              </div>
              <ol id="bible-verses">
                {passage.verses.map((v) => (
                  <li
                    key={v.n}
                    className={chosen(v.n) ? "on" : ""}
                    onClick={(e) => choose(v.n, e.shiftKey)}
                    onDoubleClick={() => { setPick([v.n, v.n]); show([v.n, v.n]); }}
                    {...dragProps({ verse: JSON.stringify(refFor(chosen(v.n) ? pick : [v.n, v.n])) }, `${passage.reference}:${v.n} (${passage.short})`)}
                  >
                    <span className="n">{v.n}</span>
                    {v.text}
                  </li>
                ))}
              </ol>
              <p className="hint">{pick ? "Show uses the chosen verses." : "Click a verse. Shift-click for more. Drag it to the schedule."}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
