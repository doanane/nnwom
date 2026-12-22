import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { api } from "./api";
import { useDialogs } from "./dialogState";
import { dragProps } from "./dnd";
import { Icon } from "./icons";
import { useMenu } from "./Menu";
import { useToast } from "./Toast";
import { useVerses, type VerseRef } from "./verse";

type Version = { id: string; short: string; name: string };
type Text = { id: string; short: string; books: { name: string; chapters: string[][] }[] };
type Hit = { reference: string; text: string };
type Loc = { b: number; c: number; v: number };

const ROW = 48;
const cache = new Map<string, Text>();

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const bookLabel = (name: string) => (name === "Psalms" ? "Psalm" : name);

/** The Bible tab: a list of Bibles, a box to type a place (Tab moves book, chapter, verse), and every verse. */
export function BibleTab() {
  const { attempt } = useToast();
  const dialogs = useDialogs();
  const { openMenuAt } = useMenu();
  const verses = useVerses();
  const [versions, setVersions] = useState<Version[]>([]);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(() => localStorage.getItem("nnwom-bible") || "kjv");
  const [text, setText] = useState<Text | null>(null);
  const [sel, setSel] = useState<[number, number]>([0, 0]); // flat positions; the range stays in one chapter
  const [mode, setMode] = useState<"place" | "words">("place");
  const [words, setWords] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [hit, setHit] = useState(0);
  const [part, setPart] = useState<0 | 1 | 2>(0); // which part of the place is being typed: book, chapter, verse
  const typed = useRef("");
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 400 });

  useEffect(() => {
    cache.clear();
    void attempt(async () => {
      const info = await api<{ versions: Version[]; aliases: Record<string, string> }>("GET", "/bible");
      setVersions(info.versions);
      setAliases(info.aliases);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogs.biblesVersion]);

  useEffect(() => {
    let current = true;
    const known = cache.get(version);
    if (known) {
      setText(known);
      return;
    }
    void attempt(async () => {
      const found = await api<Text>("GET", `/bible/text?version=${encodeURIComponent(version)}`);
      cache.set(version, found);
      if (current) setText(found);
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, dialogs.biblesVersion]);

  // Where each verse sits in the one long list.
  const locs = useMemo(() => {
    const all: Loc[] = [];
    text?.books.forEach((book, b) => book.chapters.forEach((chapter, c) => chapter.forEach((_, v) => all.push({ b, c: c + 1, v: v + 1 }))));
    return all;
  }, [text]);
  const starts = useMemo(() => {
    const map = new Map<string, number>();
    locs.forEach((l, i) => map.set(`${l.b}:${l.c}:${l.v}`, i));
    return map;
  }, [locs]);
  const flat = (b: number, c: number, v: number) => starts.get(`${b}:${c}:${v}`) ?? starts.get(`${b}:${c}:1`) ?? starts.get(`${b}:1:1`) ?? 0;

  const here = locs[Math.min(sel[0], Math.max(0, locs.length - 1))];
  const book = here && text ? text.books[here.b] : null;
  const shown = here && book ? `${book.name} ${here.c}:${here.v}` : "";

  // The part being typed is the part that is highlighted.
  useLayoutEffect(() => {
    const input = box.current;
    if (!input || mode !== "place" || document.activeElement !== input || !book || !here) return;
    const first = book.name.length;
    const second = first + 1 + String(here.c).length;
    const range = [[0, first], [first + 1, second], [second + 1, shown.length]][part];
    input.setSelectionRange(range[0], range[1]);
  });

  const go = useCallback(
    (i: number, extend = false) => {
      const at = Math.max(0, Math.min(locs.length - 1, i));
      setSel((now) => (extend && locs[now[0]]?.b === locs[at]?.b && locs[now[0]]?.c === locs[at]?.c ? [now[0], at] : [at, at]));
      const area = list.current;
      if (area) area.scrollTop = Math.max(0, at * ROW - area.clientHeight / 2 + ROW / 2);
    },
    [locs],
  );

  // The place last seen comes back when the tab is opened again.
  const opened = useRef(false);
  useEffect(() => {
    if (!locs.length || opened.current) return;
    opened.current = true;
    const saved = Number(localStorage.getItem("nnwom-bible-at"));
    go(saved > 0 && saved < locs.length ? saved : 0);
  }, [locs, go]);
  useEffect(() => {
    if (locs.length) localStorage.setItem("nnwom-bible-at", String(sel[0]));
  }, [sel, locs.length]);

  useEffect(() => {
    const area = list.current;
    if (!area) return;
    const watch = new ResizeObserver(() => setScroll((s) => ({ ...s, height: area.clientHeight })));
    watch.observe(area);
    return () => watch.disconnect();
  }, []);

  // Words: look them up a moment after typing stops.
  useEffect(() => {
    const q = words.trim();
    if (mode !== "words" || !q) {
      setHits([]);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api<Hit[]>("GET", `/bible/search?q=${encodeURIComponent(q)}&version=${encodeURIComponent(version)}&limit=200`)
        .then((found) => {
          if (!current) return;
          setHits(found);
          setHit(0);
        })
        .catch(() => current && setHits([]));
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [words, mode, version]);

  const chooseVersion = (id: string) => {
    localStorage.setItem("nnwom-bible", id);
    setVersion(id);
  };

  // ------------------------------------------------------------ typing a place

  const bookFor = (buffer: string) => {
    if (!text) return -1;
    const s = squash(buffer);
    if (!s) return -1;
    const names = text.books.map((b) => squash(b.name));
    const exact = names.indexOf(s);
    if (exact >= 0) return exact;
    const alias = aliases[s];
    if (alias) {
      const at = text.books.findIndex((b) => b.name === alias);
      if (at >= 0) return at;
    }
    return names.findIndex((n) => n.startsWith(s));
  };

  const typeNumber = (which: 1 | 2, digit: string) => {
    if (!here || !text) return;
    const most = which === 1 ? text.books[here.b].chapters.length : text.books[here.b].chapters[here.c - 1]?.length ?? 1;
    let next = typed.current + digit;
    if (Number(next) > most) next = digit; // "35" in a book of 28 chapters starts again at 5
    typed.current = next;
    if (!next) return;
    const n = Math.max(1, Math.min(most, Number(next) || 1));
    go(which === 1 ? flat(here.b, n, 1) : flat(here.b, here.c, n));
  };

  const setPartTo = (next: 0 | 1 | 2) => {
    typed.current = "";
    setPart(next);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !here) return;
    const { key } = event;
    if (key === "Tab") {
      const next = part + (event.shiftKey ? -1 : 1);
      if (next < 0 || next > 2) return; // out of the box, as usual
      event.preventDefault();
      setPartTo(next as 0 | 1 | 2);
    } else if (key === "Enter") {
      event.preventDefault();
      act(event.shiftKey ? "preview" : "show");
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      go(sel[0] + (key === "ArrowDown" ? 1 : -1), event.shiftKey);
      typed.current = "";
    } else if (key === "PageDown" || key === "PageUp") {
      event.preventDefault();
      go(sel[0] + (key === "PageDown" ? 10 : -10));
    } else if (key === "ArrowRight" || key === "ArrowLeft") {
      event.preventDefault();
      const next = part + (key === "ArrowRight" ? 1 : -1);
      if (next >= 0 && next <= 2) setPartTo(next as 0 | 1 | 2);
    } else if (key === "Backspace") {
      event.preventDefault();
      typed.current = typed.current.slice(0, -1);
      if (part === 0) {
        const at = bookFor(typed.current);
        if (at >= 0) go(flat(at, 1, 1));
      } else {
        typeNumber(part, "");
      }
    } else if (key.length === 1) {
      event.preventDefault();
      if (/[:.,]/.test(key) || (key === " " && part > 0)) {
        if (part < 2 && typed.current) setPartTo((part + 1) as 1 | 2);
      } else if (part === 0) {
        if (/\d/.test(key) && /[a-z]/i.test(typed.current)) {
          // A number after the name of a book is the chapter.
          setPartTo(1);
          typeNumber(1, key);
          return;
        }
        const buffer = typed.current + key;
        const at = bookFor(buffer);
        if (at >= 0) {
          typed.current = buffer;
          go(flat(at, 1, 1));
        }
      } else if (/\d/.test(key)) {
        typeNumber(part, key);
      }
    }
  };

  const clickBox = (event: MouseEvent<HTMLInputElement>) => {
    if (!book || !here) return;
    const caret = event.currentTarget.selectionStart ?? 0;
    const first = book.name.length;
    setPartTo(caret <= first ? 0 : caret <= first + 1 + String(here.c).length ? 1 : 2);
  };

  // ------------------------------------------------------------------ rows

  const inPlaces = mode === "place";
  const count = inPlaces ? locs.length : hits.length;
  const row = (i: number) => {
    if (inPlaces) {
      const l = locs[i];
      const b = text!.books[l.b];
      return { ref: `${bookLabel(b.name)} ${l.c}:${l.v}`, words: b.chapters[l.c - 1][l.v - 1] };
    }
    return { ref: hits[i].reference, words: hits[i].text };
  };
  const chosen = (i: number) => (inPlaces ? i >= Math.min(...sel) && i <= Math.max(...sel) : i === hit);

  /** What the chosen verses are, for Show, Preview, Schedule and dragging. */
  const refFor = (i = inPlaces ? sel[0] : hit): VerseRef | null => {
    if (!inPlaces) {
      const found = hits[i];
      return found ? { q: found.reference, version } : null;
    }
    const l = locs[i];
    if (!l || !text) return null;
    const lo = chosen(i) ? Math.min(...sel) : i;
    const hi = chosen(i) ? Math.max(...sel) : i;
    const first = locs[lo].v;
    const last = locs[hi].v;
    return { q: `${text.books[l.b].name} ${l.c}:${first}${last > first ? `-${last}` : ""}`, version, first, last };
  };
  const act = (how: "show" | "preview" | "schedule") => {
    const ref = refFor();
    if (ref) void verses[how](ref);
  };
  const wholeChapter = () => {
    if (!here || !text) return;
    const last = text.books[here.b].chapters[here.c - 1].length;
    setSel([flat(here.b, here.c, 1), flat(here.b, here.c, last)]);
  };

  const pick = (i: number, shift: boolean) => {
    if (inPlaces) {
      go(i, shift);
      typed.current = "";
    } else setHit(i);
  };

  const from = Math.max(0, Math.floor(scroll.top / ROW) - 4);
  const to = Math.min(count, from + Math.ceil(scroll.height / ROW) + 8);
  const rows = [];
  for (let i = from; i < to; i++) {
    const r = row(i);
    rows.push(
      <div
        key={i}
        role="row"
        className={`verse-row${chosen(i) ? " on" : ""}`}
        style={{ top: i * ROW }}
        onClick={(event) => pick(i, event.shiftKey)}
        onDoubleClick={() => {
          pick(i, false);
          const ref = refFor(i);
          if (ref) void verses.show(ref);
        }}
        {...dragProps({ verse: JSON.stringify(refFor(i) ?? {}) }, r.ref)}
      >
        <span className="tr">{text?.short}</span>
        <span className="rf">{r.ref}</span>
        <span className="words">{r.words}</span>
      </div>,
    );
  }

  const menu = (target: HTMLElement) =>
    openMenuAt(target, [
      { label: "Go to a place", icon: "book", checked: inPlaces, action: () => { setMode("place"); setTimeout(() => box.current?.focus(), 30); } },
      { label: "Search the words", icon: "search", checked: !inPlaces, action: () => { setMode("words"); setTimeout(() => box.current?.focus(), 30); } },
    ]);

  return (
    <div id="tab-bible" className="tab">
      <aside className="tree">
        <div className="verse-box">
          <button type="button" className="compact" title="Place or words" aria-label="Place or words" data-menu="" onClick={(event) => menu(event.currentTarget)}>
            <Icon name={inPlaces ? "menu" : "search"} />
          </button>
          {inPlaces ? (
            <input
              ref={box}
              id="bible-input"
              type="text"
              aria-label="Book, chapter and verse"
              autoComplete="off"
              spellCheck={false}
              value={shown}
              readOnly
              onKeyDown={onKey}
              onClick={clickBox}
              onFocus={() => setPartTo(0)}
            />
          ) : (
            <>
              <input
                ref={box}
                id="bible-input"
                type="text"
                placeholder="Search words"
                autoComplete="off"
                spellCheck={false}
                value={words}
                onChange={(e) => setWords(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") act(e.shiftKey ? "preview" : "show");
                  else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setHit((h) => Math.max(0, Math.min(hits.length - 1, h + (e.key === "ArrowDown" ? 1 : -1))));
                  }
                }}
              />
              {words && (
                <button type="button" className="compact" aria-label="Clear" onClick={() => { setWords(""); box.current?.focus(); }}>
                  <Icon name="close" />
                </button>
              )}
            </>
          )}
        </div>
        <h3>Scriptures</h3>
        {versions.map((v) => (
          <button key={v.id} type="button" className={v.id === version ? "active" : ""} title={v.name} onClick={() => chooseVersion(v.id)}>
            <Icon name="book" />
            {v.short}
          </button>
        ))}
        <button type="button" id="bible-more" className="more-bibles" onClick={() => dialogs.open("bibles")}>More Available…</button>
      </aside>
      <div className="content">
        <div className="verse-head" role="row">
          <span className="tr">Transl…</span>
          <span className="rf">Reference</span>
          <span className="words">Scripture</span>
        </div>
        <div ref={list} id="bible-verses" role="grid" onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}>
          <div style={{ height: count * ROW, position: "relative" }}>{rows}</div>
          {!inPlaces && words.trim() && !hits.length && <p className="note">No verse has those words.</p>}
        </div>
        <div className="library-footer">
          <span className="count">{inPlaces ? `${locs.length} references` : `${hits.length} found`}</span>
          <span className="spacer" />
          {inPlaces && <button type="button" onClick={wholeChapter}>Whole chapter</button>}
          <button id="bible-show" type="button" className="primary" onClick={() => act("show")}><Icon name="send" />Show</button>
          <button id="bible-preview" type="button" onClick={() => act("preview")}>Preview</button>
          <button id="bible-add" type="button" onClick={() => act("schedule")}><Icon name="queue" />Schedule</button>
        </div>
      </div>
    </div>
  );
}
