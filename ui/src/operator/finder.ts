// Search by typing or by listening, check the words, then show the song on
// screen and, if wanted, save it.

import { api } from "./api";
import { listen, microphones } from "./listenEngine";
import type { Song } from "./types";

const HEARD_EVERY = 2500; // at most one search this often while listening
const HEARD_WORDS = 60; // search with the newest words only
const ENGINES: Record<string, string> = { whisper: "Whisper · offline", browser: "Edge speech + offline" };
const NO_INTERNET = "Could not reach the internet";

export type Result = {
  title: string;
  artist?: string;
  lyrics?: string;
  source?: string;
  song_id?: string | null;
  score: number;
  confidence: "recording" | "strong" | "possible" | "weak";
  line?: string;
  highlights: [number, number][];
};

export type FinderView = {
  results: Result[];
  chosen: Result | null;
  status: string;
  heard: string;
  listening: boolean;
  micShown: boolean;
  engine: string;
  mics: { value: string; label: string }[];
  micValue: string;
  level: number;
  auddButton: boolean;
  auddDisabled: boolean;
  otherButton: boolean;
  otherDisabled: boolean;
};

export type FinderHost = {
  toast: (message: string, bad?: boolean) => void;
  attempt: <T>(action: () => Promise<T>) => Promise<T | undefined>;
  autoSave: () => boolean;
  showSong: (song: Song, slideIndex: number | null) => void;
  schedule: (id: string) => Promise<unknown>;
  bumpLibrary: () => void;
  stopFollowing: () => void;
  openTab: () => void;
  focusInput: () => void;
  blurInput: () => void;
};

type Engines = { browser_ok: boolean; whisper_installed: boolean; mic?: string; audd: boolean; recordings: boolean };
type Answer = { results: Result[]; problems: string[]; audd: boolean };

export const keyOf = (result: Result | null) => `${result?.song_id ?? ""}|${result?.title}|${result?.artist}`.toLowerCase();

export class Finder {
  private results: Result[] = [];
  private chosen: Result | null = null;
  private pickedByHand = false;
  private searchNumber = 0;
  searchedText: string | null = null;
  private stopListening: (() => void) | null = null;
  private starting = false;
  private finishing = false;
  private heard = "";
  private heardSearched = "";
  private heardAt = 0;
  private heardTimer: number | undefined;
  private problems = new Set<string>();
  private auddReady = false;
  private clip: Blob | null = null;
  private message = "";
  private listening = false;
  private micShown = false;
  private engine = "";
  private mics: { value: string; label: string }[] = [];
  private micValue = "";
  private level = 0;
  private auddButton = false;
  private auddDisabled = false;
  private otherButton = false;
  private otherDisabled = false;
  private heardText = "";
  private listeners = new Set<() => void>();
  private snapshot: FinderView;

  constructor(private host: FinderHost) {
    this.snapshot = this.build();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  isListening = () => Boolean(this.stopListening);
  stop = () => this.stopListening?.();

  private build(): FinderView {
    return {
      results: this.results,
      chosen: this.chosen,
      status: [this.message, ...this.problems].filter(Boolean).join(" "),
      heard: this.heardText,
      listening: this.listening,
      micShown: this.micShown,
      engine: this.engine,
      mics: this.mics,
      micValue: this.micValue,
      level: this.level,
      auddButton: this.auddButton,
      auddDisabled: this.auddDisabled,
      otherButton: this.otherButton,
      otherDisabled: this.otherDisabled,
    };
  }

  private emit() {
    this.snapshot = this.build();
    for (const listener of this.listeners) listener();
  }

  private status(message = "") {
    this.message = message;
    this.emit();
  }

  /** Add results, keeping one of each song, best first. */
  private merge(found: Result[]) {
    const byKey = new Map(this.results.map((r) => [keyOf(r), r]));
    for (const result of found) {
      const old = byKey.get(keyOf(result));
      if (!old || result.score >= old.score) byKey.set(keyOf(result), result);
    }
    // The church's own songs come before look-alikes found online.
    const rank = (r: Result) => r.score + (r.confidence === "recording" ? 200 : 0) + (r.source === "Your songs" ? 40 : 0);
    this.results = [...byKey.values()].sort((a, b) => rank(b) - rank(a)).slice(0, 15);
    // Open the best match's words only when it is a sure match, so a doubtful
    // guess is never presented as the answer.
    const kept = this.results.find((r) => keyOf(r) === keyOf(this.chosen));
    const best = this.results[0];
    if (this.pickedByHand && kept) this.chosen = kept;
    else {
      this.chosen = best && ["strong", "recording"].includes(best.confidence) ? best : null;
      this.pickedByHand = false;
    }
    this.emit();
  }

  private reset() {
    this.results = [];
    this.chosen = null;
    this.pickedByHand = false;
    this.problems = new Set();
    this.clip = null;
    this.auddButton = false;
    this.otherButton = false;
    this.emit();
  }

  private offerAudd() {
    this.auddButton = this.auddReady && Boolean(this.clip || this.searchedText);
    this.auddDisabled = false;
    this.emit();
  }

  /** Search saved songs or online, and add what is found. */
  private async search(body: object, number: number) {
    try {
      const answer = await api<Answer>("POST", "/online/search", body);
      if (number !== this.searchNumber) return;
      for (const problem of answer.problems) this.problems.add(problem);
      this.auddReady = answer.audd;
      this.merge(answer.results);
    } catch (error) {
      if (number === this.searchNumber) this.problems.add((error as Error).message);
    }
  }

  /** What to say when a search has finished. */
  private summary(nothing: string) {
    if (this.results.length) {
      const sure = this.results.some((r) => ["strong", "recording"].includes(r.confidence));
      return sure ? "" : "Not sure yet. Check the words before showing.";
    }
    const offline = [...this.problems].some((p) => p.startsWith(NO_INTERNET));
    return offline ? "Not in your saved songs. Other songs need the internet." : nothing;
  }

  /** One AudD request: name the recording just heard, or search the typed words. */
  askAudd = async () => {
    const number = this.searchNumber;
    this.auddDisabled = true;
    this.status("Asking AudD…");
    if (this.clip) {
      try {
        const answer = await api<Answer>("POST", "/listen/recognize", this.clip);
        if (number !== this.searchNumber) return;
        for (const problem of answer.problems) this.problems.add(problem);
        this.merge(answer.results);
      } catch (error) {
        if (number === this.searchNumber) this.problems.add((error as Error).message);
      }
    } else {
      await this.search({ text: this.searchedText, source: "online", paid: true }, number);
    }
    if (number !== this.searchNumber) return;
    this.auddButton = false; // asked once; search or listen again to ask again
    this.status(this.stopListening ? "Listening…" : "");
  };

  searchTyped = async (text: string) => {
    text = text.trim();
    if (!text) return;
    this.stopListening?.();
    this.reset();
    this.micShown = false;
    this.heardText = "";
    this.searchedText = text;
    const number = ++this.searchNumber;
    this.status("Searching…");
    // Saved songs come first: they are there with or without internet.
    await this.search({ text, source: "saved" }, number);
    if (number !== this.searchNumber) return;
    this.status("Searching online…");
    await this.search({ text, source: "online" }, number);
    if (number !== this.searchNumber) return;
    this.otherButton = true;
    this.otherDisabled = false;
    this.offerAudd();
    this.status(this.summary("No gospel song found. Try a line from the song, or the title. Lyrics from a website can be brought in with Import (a .lrc or .txt file)."));
  };

  /** Search again without the gospel limit, for a song that is not on the list. */
  searchOthers = async () => {
    const number = this.searchNumber;
    this.otherDisabled = true;
    this.status("Searching all kinds of songs…");
    await this.search({ text: this.searchedText, source: "online", everything: true }, number);
    if (number !== this.searchNumber) return;
    this.otherButton = false;
    this.status(this.summary("No other songs found."));
  };

  // ---- listening

  private finalStatus() {
    this.status(this.summary("No match yet. Listen again, or type a few words."));
  }

  private async searchHeard(number: number) {
    window.clearTimeout(this.heardTimer);
    this.heardTimer = undefined;
    if (this.heard === this.heardSearched || number !== this.searchNumber) return;
    this.heardSearched = this.heard;
    this.heardAt = Date.now();
    const text = this.heard.split(/\s+/).slice(-HEARD_WORDS).join(" ").slice(-900);
    await Promise.all([this.search({ text, heard: true, source: "saved" }, number), this.search({ text, heard: true, source: "online" }, number)]);
    if (number !== this.searchNumber) return;
    if (this.stopListening) this.status("Listening…");
    else this.finalStatus();
  }

  private onWords(text: string, final: boolean, number: number) {
    if (number !== this.searchNumber) return; // from an earlier listen
    this.heard = text;
    this.heardText = text ? `Heard: “${text.slice(-200)}”` : "";
    this.emit();
    if (text.split(/\s+/).length < 3) return;
    const wait = this.heardAt + HEARD_EVERY - Date.now();
    if (final && wait <= 0) void this.searchHeard(number);
    else this.heardTimer ??= window.setTimeout(() => void this.searchHeard(number), Math.max(wait, 1500));
  }

  /** Fill the microphone chooser. `using` names the one now open. */
  private async showMicrophones(using: string, wanted: string | undefined) {
    const found = await microphones();
    const chosen = using === wanted && found.some((d) => d.label === wanted);
    this.mics = [{ value: "", label: chosen ? "Windows default" : using }, ...found.map((d) => ({ value: d.label, label: d.label }))];
    this.micValue = chosen ? wanted! : "";
    if (wanted && !chosen) {
      this.problems.add(`“${wanted}” is not connected, so another microphone is used.`);
      this.message = "Listening…";
    }
    this.emit();
  }

  /** Remember the microphone and listen again with it. */
  changeMicrophone = async (label: string) => {
    this.host.blurInput();
    if (!(await this.host.attempt(() => api("PATCH", "/settings", { listen_mic: label })))) return;
    this.stopListening?.();
    this.stopListening = null; // so that this starts a new one
    await this.toggleListening();
  };

  private listeningButton(on: boolean) {
    this.listening = on;
    this.emit();
  }

  toggleListening = async () => {
    this.host.stopFollowing(); // one microphone: following lets go
    this.host.openTab();
    this.host.blurInput();
    if (this.stopListening && !this.finishing) {
      this.stopListening();
      return;
    }
    if (this.starting) return;
    this.starting = true;
    const engines = await this.host.attempt(() => api<Engines>("GET", "/listen/engines"));
    this.starting = false;
    if (!engines) return;
    this.reset();
    this.finishing = false;
    this.heard = this.heardSearched = "";
    this.auddReady = engines.audd;
    this.heardAt = 0;
    this.searchedText = null;
    const number = ++this.searchNumber;
    let microphone = "the microphone";
    this.heardText = "";
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    const speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    const online = engines.browser_ok && navigator.onLine && Boolean(speech);
    const engine = online || !engines.whisper_installed ? "browser" : "whisper";
    this.engine = ENGINES[engine];
    this.mics = [{ value: "", label: "Opening the microphone…" }];
    this.micValue = "";
    this.level = 0;
    this.micShown = true;
    this.listeningButton(true);
    this.status("Listening…");
    let ended = false;
    const stop = listen({
      engine,
      fallback: engines.whisper_installed,
      onEngine: (name) => {
        this.engine = ENGINES[name];
        this.problems.add("Speech service not reachable, so offline listening is used.");
        this.emit();
      },
      clip: engines.audd,
      // Songs whose recording was given are named from their sound, in seconds.
      onPrint: engines.recordings
        ? async (wav) => {
            const answer = await api<Answer>("POST", "/listen/fingerprint", wav).catch(() => null);
            if (number !== this.searchNumber || !answer?.results.length) return false;
            this.merge(answer.results);
            this.status("Heard the recording of this song.");
            this.stopListening?.();
            return true;
          }
        : undefined,
      transcribe: async (wav) => (await api<{ text: string }>("POST", "/listen/transcribe", wav)).text,
      onWords: (text, final) => this.onWords(text, final, number),
      onClip: (wav) => {
        if (number !== this.searchNumber) return;
        this.clip = wav;
        this.offerAudd();
      },
      onUnclear: (faint) => {
        if (number !== this.searchNumber) return;
        this.status(faint ? "Very quiet. Move closer to the microphone, or raise its volume in Windows." : "Listening… sound is arriving, but no clear words yet.");
      },
      mic: engines.mic,
      onMic: (name) => {
        microphone = `“${name}”`;
        void this.host.attempt(() => this.showMicrophones(name, engines.mic));
      },
      onQuiet: (silent) => {
        if (number !== this.searchNumber) return;
        this.status(silent ? `No sound from ${microphone}. Choose another microphone above.` : "Listening…");
      },
      onLevel: (level) => {
        if (Math.abs(level - this.level) > 0.04) {
          this.level = level;
          this.emit();
        }
      },
      onProblem: (message) => {
        this.problems.add(message);
        this.status(this.message);
      },
      onStopping: (working) => {
        if (number !== this.searchNumber) return;
        this.finishing = true;
        this.level = 0;
        this.listeningButton(false);
        if (working) this.status("Finishing…");
      },
      onStop: ({ sound }) => {
        ended = true;
        if (number !== this.searchNumber) return;
        this.stopListening = null;
        this.listeningButton(false);
        if (this.heard && this.heard !== this.heardSearched) void this.searchHeard(number);
        else if (this.results.length || this.heard) this.finalStatus();
        else if (sound === null) this.status(); // stopped before the microphone opened
        else if (sound === false) this.status(`No sound reached ${microphone}. Choose another microphone above.`);
        else this.status(`Sound reached ${microphone}, but no words were clear. Say a line, or type it.`);
      },
    });
    if (!ended) this.stopListening = stop;
  };

  // ---- showing results

  choose(result: Result) {
    this.chosen = result;
    this.pickedByHand = true;
    this.emit();
  }

  move(step: number) {
    if (!this.results.length) return;
    const at = Math.max(0, this.chosen ? this.results.indexOf(this.chosen) : 0);
    this.chosen = this.results[Math.max(0, Math.min(at + step, this.results.length - 1))];
    this.pickedByHand = true;
    this.emit();
  }

  /** A result being dragged is named by its key. Returns the song, if it worked. */
  useKey(key: string, options: { show?: boolean; save?: boolean }) {
    const result = this.results.find((r) => keyOf(r) === key);
    return result ? this.use(result, options) : Promise.resolve(undefined);
  }

  use = async (result: Result, { show = false, save = false } = {}) =>
    this.host.attempt(async () => {
      let song: Song;
      if (result.song_id) {
        if (show) await api("POST", "/live", { action: "goto", song_id: result.song_id, slide_index: 0 });
        song = await api<Song>("GET", `/songs/${result.song_id}`);
      } else {
        const { title, artist, lyrics, source } = result;
        song = await api<Song>("POST", "/online/use", { title, artist, lyrics, source, show, save });
      }
      this.host.showSong(song, show ? 0 : null);
      if (save) {
        result.song_id = song.id;
        this.host.bumpLibrary();
        this.host.toast(`Saved “${song.title}”.`);
        this.emit();
      }
      if (show) {
        this.stopListening?.();
        this.host.blurInput(); // the slide keys work straight away
      }
      return song;
    });

  /** A double-click shows the song in Preview and adds it to the schedule. A song from
   * online is kept only when the setting says so; otherwise it waits for the Save button
   * (the schedule holds only saved songs, so it is not added until then). */
  addToSchedule = async (result: Result) => {
    const keep = this.host.autoSave();
    if (!result.song_id && !keep) {
      const shown = await this.use(result, { save: false });
      if (shown) this.host.toast("Shown in Preview, not saved. Press Save to keep it.");
      return;
    }
    const song = await this.use(result, { save: !result.song_id });
    if (!song) return;
    await this.host.schedule(song.id);
    this.host.toast("Added to the schedule.");
  };

  dispose() {
    this.stopListening?.();
  }
}
