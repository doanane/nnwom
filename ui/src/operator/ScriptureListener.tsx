import { useEffect, useRef, useSyncExternalStore } from "react";
import { api } from "./api";
import { Icon } from "./icons";
import { listen } from "./listenEngine";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { BOOK_NAMES } from "./bibleBooks";
import { goToBible } from "./bibleGo";
import { useVerses } from "./verse";

type Engines = { browser_ok: boolean; whisper_installed: boolean; mic: string };
type Match = { q: string; reference: string; text: string; first: number; last: number; version: string };
type Spoken = Partial<Match> & { found: boolean; implied?: boolean; book?: string; chapter?: number; matches: Match[] };

/** A place that was heard, waiting to be shown. */
export type Heard = { listening: boolean; words: string; pending: Match[] };

const SESSION = 10 * 60_000; // the microphone session is renewed after this long
const PAUSE = 900; // this long after the last word, what was said is looked at
const SAME = 20_000; // the same place said again within this time is not shown twice
const KEEP = 40; // words looked at
const QUOTE_AT = 6; // words needed before a quotation is looked for

let heard: Heard = { listening: false, words: "", pending: [] };
const watchers = new Set<() => void>();
const update = (change: Partial<Heard>) => {
  heard = { ...heard, ...change };
  watchers.forEach((tell) => tell());
};
export const useHeard = () =>
  useSyncExternalStore(
    (tell) => {
      watchers.add(tell);
      return () => void watchers.delete(tell);
    },
    () => heard,
  );

/**
 * With the setting on, Nnwom listens for Bible places said aloud ("Exodus chapter 5 verse 2",
 * "John 316") and for lines quoted from scripture. What it hears is offered in a small panel;
 * with automatic showing on, a named place goes on the screen at once.
 */
export function ScriptureListener() {
  const op = useOp();
  const { toast } = useToast();
  const verses = useVerses();
  const on = Boolean(op.settings?.scripture_listen);
  const ask = op.settings?.scripture_confirm !== false;
  const latest = useRef({ verses, toast, ask });
  latest.current = { verses, toast, ask };
  const shownAt = useRef({ q: "", at: 0 });
  const pending = useHeard().pending;

  const accept = async (match: Match, how: "show" | "preview" | "schedule") => {
    update({ pending: heard.pending.filter((m) => m.q !== match.q), words: "" });
    shownAt.current = { q: match.q, at: Date.now() };
    await latest.current.verses[how]({ q: match.q, version: match.version, first: match.first, last: match.last });
  };

  useEffect(() => {
    if (!on) {
      update({ pending: [] });
      return;
    }
    let alive = true;
    let stop: (() => void) | null = null;
    let timer: number | undefined;
    let consumed = 0; // words already dealt with
    let blocked = false;

    const look = async (all: string[]) => {
      const tail = all.slice(consumed).slice(-KEEP).join(" ");
      if (!tail) return;
      const version = localStorage.getItem("nnwom-bible") || "kjv";
      let said: Spoken;
      try {
        said = await api<Spoken>("POST", "/bible/spoken", { text: tail, version });
      } catch {
        return;
      }
      if (!alive) return;
      if (said.found && said.q) {
        if (said.book && said.chapter) goToBible({ book: said.book, chapter: said.chapter, first: said.first ?? 1, last: said.last ?? 1 });
        const match = { q: said.q, reference: said.reference ?? said.q, text: said.text ?? "", first: said.first ?? 1, last: said.last ?? 1, version };
        // "Psalm 23" may be followed by "verse 4": wait a little before letting those words go.
        if (!said.implied || all.length - consumed > 12) consumed = all.length;
        // Only a book and chapter: the chapter is listed with verse 1 chosen, and nothing goes on the screen.
        if (said.implied) return;
        if (match.q === shownAt.current.q && Date.now() - shownAt.current.at < SAME) return;
        if (latest.current.ask) {
          update({ pending: [match, ...heard.pending.filter((m) => m.q !== match.q)].slice(0, 5), words: "" });
        } else {
          latest.current.toast(`Showing ${match.reference}`);
          update({ pending: [], words: "" });
          await accept(match, "show");
        }
        return;
      }
      if (said.matches.length && tail.split(" ").length >= QUOTE_AT) {
        consumed = all.length;
        update({ pending: said.matches.filter((m) => m.q !== shownAt.current.q).slice(0, 5), words: "" });
        return;
      }
      if (all.length - consumed > KEEP) consumed = all.length - 12; // plain talk is let go
    };

    const onWords = (text: string) => {
      const all = text.trim().split(/\s+/).filter(Boolean);
      if (all.length < consumed) consumed = all.length; // the engine reworded what it had heard
      update({ words: all.slice(consumed).slice(-10).join(" ") });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void look(all), PAUSE);
    };

    const begin = async () => {
      let engines: Engines;
      try {
        engines = await api<Engines>("GET", "/listen/engines");
      } catch {
        return;
      }
      if (!alive) return;
      const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
      const speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
      const online = engines.browser_ok && navigator.onLine && Boolean(speech);
      const engine = online || !engines.whisper_installed ? "browser" : "whisper";
      consumed = 0;
      update({ listening: true });
      stop = listen({
        engine,
        hints: BOOK_NAMES,
        fallback: engines.whisper_installed,
        clip: false,
        transcribe: async (wav) => (await api<{ text: string }>("POST", "/listen/transcribe", wav)).text,
        onWords: (text) => onWords(text),
        onUnclear: () => {},
        mic: engines.mic,
        onMic: () => {},
        onLevel: () => {},
        onQuiet: () => {},
        onProblem: (message) => {
          blocked = true;
          latest.current.toast(message, true);
        },
        onStopping: () => {},
        onStop: () => {
          stop = null;
          if (alive && !blocked) window.setTimeout(() => void begin(), 300); // a long service: start another session
          else update({ listening: false });
        },
        duration: SESSION,
      });
    };

    void begin();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      stop?.();
      update({ listening: false, words: "" });
    };
  }, [on]);

  if (!on || !pending.length) return null;
  return (
    <div id="heard-panel" role="region" aria-label="Heard in the message">
      <div className="head">
        <Icon name="mic" />
        <span>{pending[0].text && pending.length > 1 ? "Is it one of these?" : "Heard"}</span>
        <span className="spacer" />
        <button type="button" className="compact" aria-label="Dismiss" title="Dismiss" onClick={() => update({ pending: [] })}>
          <Icon name="close" />
        </button>
      </div>
      <ul>
        {pending.map((m) => (
          <li key={m.q}>
            <div className="what">
              <strong>{m.reference}</strong>
              <span className="short">{m.version.toUpperCase()}</span>
              {m.text && <p>{m.text}</p>}
            </div>
            <button type="button" className="primary" onClick={() => void accept(m, "show")}>
              <Icon name="send" />Show
            </button>
            <button type="button" onClick={() => void accept(m, "preview")}>Preview</button>
            <button type="button" className="compact" title="Add to the schedule for later" aria-label="Add to the schedule" onClick={() => void accept(m, "schedule")}>
              <Icon name="queue" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
