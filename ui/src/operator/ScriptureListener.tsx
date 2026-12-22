import { useEffect, useRef, useSyncExternalStore } from "react";
import { api } from "./api";
import { listen } from "./listenEngine";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { useVerses } from "./verse";

type Engines = { browser_ok: boolean; whisper_installed: boolean; mic: string };
type Spoken = { found: boolean; q?: string; reference?: string; first?: number; last?: number };

const SESSION = 10 * 60_000; // the microphone session is renewed after this long
const PAUSE = 900; // this long after the last word, a place is taken as said
const SAME = 20_000; // the same place said again within this time is not shown twice
const KEEP = 40; // words looked at

/** What the listener has heard, for the Bible tab to show. */
type Heard = { listening: boolean; words: string };
let heard: Heard = { listening: false, words: "" };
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

/** With the setting on, a Bible place said aloud ("Exodus chapter 5 verse 2") goes on the screen. */
export function ScriptureListener() {
  const op = useOp();
  const { toast } = useToast();
  const verses = useVerses();
  const on = Boolean(op.settings?.scripture_listen);
  const latest = useRef({ verses, toast });
  latest.current = { verses, toast };

  useEffect(() => {
    if (!on) return;
    let alive = true;
    let stop: (() => void) | null = null;
    let timer: number | undefined;
    let consumed = 0; // words already dealt with
    let before = { q: "", at: 0 };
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
      if (!said.found || !said.q) {
        if (all.length - consumed > KEEP) consumed = all.length - 12; // plain talk is let go
        return;
      }
      consumed = all.length;
      if (said.q === before.q && Date.now() - before.at < SAME) return;
      before = { q: said.q, at: Date.now() };
      latest.current.toast(`Showing ${said.reference ?? said.q}`);
      await latest.current.verses.show({ q: said.q, version, first: said.first, last: said.last });
    };

    const onWords = (text: string) => {
      const all = text.trim().split(/\s+/).filter(Boolean);
      if (all.length < consumed) consumed = all.length; // the engine reworded what it had heard
      update({ words: all.slice(-10).join(" ") });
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

  return null;
}
