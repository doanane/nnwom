// Automatic slides, like synced lyrics. A clock follows the song and the slide
// that belongs to the clock is shown. The aim is that every line is sung before
// its slide is left, so when in doubt the slide stays a little longer:
//  - times come from the recording's synced lyrics when they are found (free,
//    online), from the operator's own "Teach it" run, or else from the words;
//  - the operator can set a delay (and a time for each line) for the song;
//  - with the microphone, a slide is not left until its last words were heard
//    (unless it is well overdue);
//  - the screen is only ever moved forward, and jumps to catch up;
//  - a slide changed by hand tells the clock where the song is.

import { api } from "./api";
import { buildStarts, heardEnding, learnRate, progress, shouldAdvance, slideSeconds, targetSlide, wordsOf, type TimedSlide } from "./followmatch";
import { listen } from "./listenEngine";
import type { LiveState } from "./types";

const TICK = 250; // how often the clock is looked at, in milliseconds
const LEAD = 0; // slides never appear before the clock says
const DURATION = 10 * 60_000; // a microphone session; a new one starts after it
const SPACING = 1200; // least time between two moves heard, in milliseconds
const NO_WORDS_AFTER = 8000; // silence this long deserves an explanation
const MIC_ALIVE = 10_000; // words heard this recently mean the microphone works
const GRACE = 5; // seconds a slide may be overdue while its end is awaited
const SHOWN_WORDS = 5; // heard words shown on screen
const WAIT_FOR_MOVE = 2000; // how long our own move may take to show
const NUDGE = 5; // seconds the -5s and +5s buttons move the song by
const STEP = 0.5; // seconds a Timing button changes a value by
const PAUSE_WORD = /[,.;:!?)]$/; // a pause after the word

export type FollowHost = {
  getLive: () => LiveState | null;
  highlightOn: () => boolean;
  liveCommand: (action: string, extra?: object) => Promise<unknown>;
  toast: (message: string, bad?: boolean) => void;
  attempt: <T>(action: () => Promise<T>) => Promise<T | undefined>;
  stopListening: () => void;
  mode: () => string;
};

export type FollowView = {
  following: boolean;
  paused: boolean;
  teaching: boolean;
  text: string;
  level: number;
  showLevel: boolean;
  label: string;
  delay: string;
  perLine: string;
  perLineLocked: boolean;
  note: string;
  teachLabel: string;
  song: string | null;
};

type Timing = { slides: (TimedSlide & { lines: string[] })[]; starts: (number | null)[] | null; source?: string; tempo?: number; delay?: number; per_line?: number };
type Song = { id: string; slides: Timing["slides"]; synced: (number | null)[] | null | undefined; source?: string; rate: number; delay: number; perLine: number; starts: number[] };
type Engines = { browser_ok: boolean; whisper_installed: boolean; mic?: string; audd: boolean; recordings: boolean };
type Shown = LiveState & { current?: { lines: string[] } | null; next?: { lines: string[] } | null };

const OFF: FollowView = { following: false, paused: false, teaching: false, text: "", level: 0, showLevel: false, label: "", delay: "+0.0s", perLine: "auto", perLineLocked: false, note: "", teachLabel: "Teach it", song: null };

export class Follower {
  private stop: (() => void) | null = null;
  private following = false;
  private mode = "time"; // time, words or both
  private usualPerLine = 0;
  private engines: Engines | null = null;
  private words: string[] = [];
  private consumed = 0;
  private seen: string | null = null;
  private movedAt = 0;
  private warned = false;
  private startedAt = 0;
  private lastWordAt = 0;
  private ticker: number | undefined;
  private lastTick = 0;
  private saveTimer: number | undefined;
  private song: Song | null = null;
  private loading: string | null = null;
  private anchorPos = 0;
  private anchorAt = 0;
  private paused = false;
  private frozen = false;
  private expect: { id: string | null | undefined; index: number; until: number } | null = null;
  private truth: { at: number; pos: number } | null = null;
  private teaching = false;
  private taps: { index: number; time: number; text: string }[] = [];
  private activeMs = 0;
  private marked = "";
  private markedAt = 0;
  private level = 0;
  private sentAt = 0;
  private sentStatus = "";
  private text = "";
  private listeners = new Set<() => void>();
  private snapshot: FollowView = OFF;

  constructor(private host: FollowHost) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;
  isFollowing = () => this.following;

  private byTime = () => this.mode !== "words";
  private byWords = () => this.mode !== "time";
  private live = () => this.host.getLive() as Shown | null;
  private placeOf = (state: Shown | null) => (state ? `${state.song_id}|${state.slide_index}` : null);

  /** Is the screen showing a song's words that this may move on? */
  private movable(state: Shown | null) {
    return Boolean(state && state.current && state.next && !state.media && state.mode !== "live_type" && !state.black && !state.logo && !state.clear && !state.countdown_end);
  }

  private position(now = Date.now()) {
    if (this.paused || this.frozen || !this.song) return this.anchorPos;
    return this.anchorPos + ((now - this.anchorAt) / 1000) * this.song.rate;
  }

  private setClock(pos: number, learn = false) {
    const now = Date.now();
    this.anchorPos = pos;
    this.anchorAt = now;
    this.truth = learn && !this.paused && !this.frozen ? { at: now, pos } : null;
  }

  /** The song's clock is at the start of slide `index` (or of the music, for slide 1). */
  private anchorTo(index: number, { learn = false, begin = false } = {}) {
    const song = this.song;
    const start = song?.starts[index];
    if (!song || start === undefined || !Number.isFinite(start)) return;
    if (learn && this.truth && start > this.truth.pos) {
      const was = song.rate;
      song.rate = learnRate(was, start - this.truth.pos, (Date.now() - this.truth.at) / 1000);
      if (song.rate !== was) this.saveAdjust();
    }
    // Slide 1 starts when the music does, ahead of its first line.
    this.setClock(begin && index === 0 ? 0 : start, true);
  }

  /** Keep what was set for this song (tempo, delay, time for each line). */
  private saveAdjust() {
    window.clearTimeout(this.saveTimer);
    const { id, rate, delay, perLine } = this.song!;
    this.saveTimer = window.setTimeout(() => void this.host.attempt(() => api("PATCH", `/songs/${id}/timing`, { tempo: rate, delay, per_line: perLine })), 800);
  }

  private rebuild() {
    const s = this.song!;
    s.starts = buildStarts(s.slides, s.synced, s.perLine || this.usualPerLine, s.delay);
  }

  private setSong(id: string, timing: Timing) {
    this.song = { id, slides: timing.slides, synced: timing.starts, source: timing.source, rate: timing.tempo || 1, delay: Number(timing.delay) || 0, perLine: Number(timing.per_line) || 0, starts: [] };
    this.rebuild();
  }

  /** The timing of a song was saved elsewhere; the song on Auto takes it up. */
  timingChanged(id: string, timing: Timing) {
    if (this.following && this.song?.id === id) {
      this.setSong(id, timing);
      this.showStatus();
    }
  }

  private async loadSong(state: Shown) {
    const id = state.song_id!;
    this.loading = id;
    const timing = await this.host.attempt(() => api<Timing>("GET", `/songs/${id}/timing`));
    if (!this.following || this.loading !== id || !timing) return;
    this.setSong(id, timing);
    const now = this.live();
    this.anchorTo(now?.song_id === id ? now.slide_index : 0, { begin: true });
    this.showStatus();
    if (!timing.starts && navigator.onLine) void this.fetchTiming(id);
  }

  /** Ask for the song's real timing online, once, while the song is playing. */
  private async fetchTiming(id: string) {
    this.loading = `fetch:${id}`;
    this.showStatus();
    const timing = await this.host.attempt(() => api<Timing>("POST", `/songs/${id}/timing/fetch`));
    this.loading = null;
    if (!this.following || !timing || this.song?.id !== id || !timing.starts) return this.showStatus();
    const live = this.live();
    const index = live?.song_id === id ? live.slide_index : 0;
    const was = this.position();
    this.setSong(id, timing);
    if (index === 0) this.setClock(was); // still in the opening slide: the time since the start is still right
    else this.anchorTo(index);
    this.host.toast("Timing found for this song.");
    this.showStatus();
  }

  /** May the screen leave the current slide for `target`? Only after its end was sung. */
  private endSung(state: Shown, due: number) {
    const hearing = this.lastWordAt && Date.now() - this.lastWordAt < MIC_ALIVE;
    if (!this.byWords() || !hearing) return true; // nothing is heard: the clock decides
    if (heardEnding(state, this.words, this.consumed)) return true;
    return this.position() - due > GRACE * this.song!.rate; // far overdue: do not wait forever
  }

  private estimatedPerLine() {
    const lines = (this.live()?.current?.lines ?? []).filter((l) => l.trim());
    return lines.length ? slideSeconds(lines) / lines.length : 4;
  }

  /** Which word of the slide is being sung; the screens colour it (only when the setting is on). */
  private sendHighlight(state: Shown) {
    if (!this.host.highlightOn() || !this.song) return;
    const lines = state.current?.lines ?? [];
    const start = this.song.starts[state.slide_index];
    if (!lines.length || !Number.isFinite(start)) return;
    let end = this.song.starts[state.slide_index + 1];
    if (!Number.isFinite(end) || end <= start) end = start + lines.length * this.estimatedPerLine();
    const done = (this.position() - start) / (end - start);
    let line = 0;
    let word = -1;
    if (done >= 0) {
      const parts = lines.flatMap((text, number) =>
        text.split(/\s+/).filter(Boolean).map((w, index) => ({ line: number, word: index, weight: w.length + (PAUSE_WORD.test(w) ? 3 : 1) })),
      );
      const total = parts.reduce((sum, part) => sum + part.weight, 0);
      let reached = Math.min(done, 0.999) * total;
      const chosen = parts.find((part) => (reached -= part.weight) < 0) ?? parts.at(-1);
      if (chosen) ({ line, word } = chosen);
    }
    const key = `${state.song_id}|${state.slide_index}|${line}|${word}`;
    if (key === this.marked && Date.now() - this.markedAt < 700) return; // says it again, for a screen that was redrawn
    this.marked = key;
    this.markedAt = Date.now();
    api("POST", "/live/highlight", { song_id: state.song_id, slide_index: state.slide_index, line, word }).catch(() => {});
  }

  private tick() {
    const now = Date.now();
    const gap = this.lastTick ? now - this.lastTick : 0;
    this.lastTick = now;
    if (!this.following || !this.byTime() || !this.song) return;
    if (!this.paused) this.activeMs += gap;
    if (this.teaching) return; // the operator moves the slides, and they are timed
    const state = this.live();
    if (!state || state.song_id !== this.song.id) return;
    const showing = this.movable(state);
    if (!showing && !this.frozen && !this.paused) {
      this.anchorPos = this.position(); // black screen, logo, countdown...: time stands still
      this.frozen = true;
    } else if (showing && this.frozen) {
      this.frozen = false;
      this.anchorAt = Date.now();
      this.truth = null;
    }
    if (showing && !this.paused && !this.frozen) this.sendHighlight(state);
    if (!showing || this.paused || (this.expect && now < this.expect.until)) return;
    const target = targetSlide(this.song.starts, state.slide_index, this.position(), LEAD);
    if (target <= state.slide_index) return;
    if (!this.endSung(state, this.song.starts[state.slide_index + 1])) return;
    this.expect = { id: state.song_id, index: target, until: now + WAIT_FOR_MOVE };
    void this.host.liveCommand("goto", { song_id: state.song_id, slide_index: target });
  }

  /** Called whenever the live screen changes, by us or by the operator. */
  noteState(state: LiveState | null) {
    if (!this.following) return;
    const shown = state as Shown | null;
    const place = this.placeOf(shown);
    if (place === this.seen) return this.showStatus();
    this.seen = place;
    this.consumed = this.words.length; // words heard so far belong to earlier slides
    if (shown && this.byTime()) {
      const ours = this.expect && this.expect.id === shown.song_id && this.expect.index === shown.slide_index;
      this.expect = null;
      if (!this.song || this.song.id !== shown.song_id) {
        if (this.teaching) void this.finishTeaching();
        this.song = null;
        if (shown.song_id && this.loading !== shown.song_id) void this.loadSong(shown);
      } else if (this.teaching) {
        this.tap(shown.slide_index);
      } else if (!ours && shown.current) {
        this.anchorTo(shown.slide_index, { learn: true }); // the operator knows best
      }
    }
    this.showStatus();
  }

  // ---- teaching a song its timing

  private tap(index: number) {
    const last = this.taps.at(-1)?.index ?? 0;
    if (index <= last || !this.song?.slides[index]) return;
    this.taps.push({ index, time: this.activeMs / 1000, text: this.song.slides[index].lines[0] });
  }

  private async finishTeaching() {
    const id = this.song?.id;
    const got = this.taps;
    this.teaching = false;
    this.taps = [];
    if (!id) return;
    if (got.length < 2) {
      this.host.toast("Not saved: press Next as each new slide starts.", true);
      return this.showStatus();
    }
    const body = { taps: got.map(({ time, text }) => ({ time, text })) };
    const timing = await this.host.attempt(() => api<Timing>("POST", `/songs/${id}/timing/taught`, body));
    if (timing && this.song?.id === id) {
      this.setSong(id, timing);
      this.host.toast("Saved. Auto will now move this song at your times.");
    }
    this.showStatus();
  }

  toggleTeaching = () => {
    if (!this.song) return this.host.toast("Put the song on screen and start Auto first.", true);
    if (this.teaching) return void this.finishTeaching();
    if (this.live()?.slide_index !== 0) return this.host.toast("Go to the first slide, then press Teach it as the music starts.", true);
    this.teaching = true;
    this.taps = [];
    this.activeMs = 0;
    this.paused = false;
    this.host.toast("Sing the song and press Next as each new slide starts. Press Save it at the end.");
    this.showStatus();
  };

  // ---- Timing panel

  changeDelay = (step: number) => {
    const song = this.song;
    if (!song) return;
    const was = this.position();
    song.delay = Math.max(-30, Math.min(30, Math.round((song.delay + step * STEP) * 10) / 10));
    this.rebuild();
    this.setClock(was);
    this.saveAdjust();
    this.showStatus();
  };

  changePerLine = (step: number) => {
    const song = this.song;
    if (!song) return;
    const was = this.position();
    const from = song.perLine || Math.round(this.estimatedPerLine() * 2) / 2;
    song.perLine = Math.max(1, Math.min(30, Math.round((from + step * STEP) * 10) / 10));
    this.rebuild();
    this.setClock(was);
    this.saveAdjust();
    this.showStatus();
  };

  perLineAuto = () => {
    const song = this.song;
    if (!song) return;
    const was = this.position();
    song.perLine = 0;
    this.rebuild();
    this.setClock(was);
    this.saveAdjust();
    this.showStatus();
  };

  resetTiming = async () => {
    if (!this.song) return;
    const id = this.song.id;
    await this.host.attempt(() => api("DELETE", `/songs/${id}/timing`));
    this.host.toast("This song's timing was reset.");
    this.song = null;
    const live = this.live();
    if (live?.song_id === id) void this.loadSong(live);
  };

  songId = () => this.song?.id ?? null;

  // ---- the buttons beside the countdown

  /** Move the song `seconds` on (or back): "the slides are late" or "too early". */
  nudge = (seconds: number) => {
    if (!this.song) return;
    this.setClock(Math.max(0, this.position() + seconds)); // the clock now says the song is there
    this.showStatus();
  };
  back = () => this.nudge(-NUDGE);
  forward = () => this.nudge(NUDGE);

  togglePause = () => {
    if (!this.song) return;
    if (this.paused) {
      this.paused = false;
      this.anchorAt = Date.now();
      this.truth = null;
    } else {
      this.anchorPos = this.position();
      this.paused = true;
    }
    this.showStatus();
  };

  /** "This slide's first line is being sung right now." */
  syncHere = () => {
    const live = this.live();
    if (!this.song || !live?.current) return;
    this.paused = false;
    this.anchorTo(live.slide_index, { learn: true });
    this.showStatus();
  };

  // ---- the words

  private onWords(text: string) {
    this.words = wordsOf(text);
    if (this.words.length < this.consumed) this.consumed = 0;
    if (this.words.length) this.lastWordAt = Date.now();
    const state = this.live();
    this.showStatus();
    if (this.teaching || !state || !this.movable(state) || this.paused || Date.now() - this.movedAt < SPACING) return;
    if (!shouldAdvance(state, this.words, this.consumed)) return;
    this.movedAt = Date.now();
    this.consumed = this.words.length;
    if (this.byTime() && this.song) {
      // Heard sung: the next slide is starting, and the clock should say so.
      this.expect = { id: state.song_id, index: state.slide_index + 1, until: Date.now() + WAIT_FOR_MOVE };
      this.anchorTo(state.slide_index + 1);
    }
    void this.host.liveCommand("next");
  }

  private startMicrophone() {
    const engines = this.engines!;
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    const speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    const online = engines.browser_ok && navigator.onLine && Boolean(speech);
    const engine = online || !engines.whisper_installed ? "browser" : "whisper";
    this.stop = listen({
      engine,
      fallback: engines.whisper_installed,
      clip: false,
      transcribe: async (wav) => (await api<{ text: string }>("POST", "/listen/transcribe", wav)).text,
      onWords: (text) => this.onWords(text),
      onUnclear: () => {},
      mic: engines.mic,
      onMic: () => {},
      onLevel: (value) => {
        if (Math.abs(value - this.level) > 0.05) {
          this.level = value;
          this.showStatus();
        }
      },
      onQuiet: (silent) => {
        if (silent && !this.warned) {
          this.warned = true;
          this.host.toast("No sound reaches the microphone. Choose it in Online > Listen.", true);
        }
      },
      onProblem: (message) => this.host.toast(message, true),
      onStopping: () => {},
      onStop: () => {
        this.stop = null;
        // A long service: the microphone session ends, so start another.
        if (this.following && this.byWords()) setTimeout(() => void this.startMicrophoneSession(), 300);
      },
      duration: DURATION,
    });
  }

  private async startMicrophoneSession() {
    this.engines ??= (await this.host.attempt(() => api<Engines>("GET", "/listen/engines"))) ?? null;
    if (this.following && this.byWords() && this.engines) this.startMicrophone();
  }

  // ---- starting and stopping

  private async begin() {
    const settings = await this.host.attempt(() => api<{ follow_mode?: string; follow_seconds?: number }>("GET", "/settings"));
    this.mode = settings?.follow_mode ?? "time";
    this.usualPerLine = Number(settings?.follow_seconds) || 0;
    if (!this.following) return;
    this.words = [];
    this.consumed = 0;
    this.startedAt = Date.now();
    this.seen = this.placeOf(this.live());
    this.showStatus();
    const live = this.live();
    if (this.byTime() && live?.song_id) void this.loadSong(live);
    if (this.byWords()) await this.startMicrophoneSession();
  }

  stopFollowing = () => {
    if (!this.following) return;
    if (this.teaching) void this.finishTeaching();
    this.following = false;
    this.stop?.();
    this.stop = null;
    window.clearInterval(this.ticker);
    this.song = null;
    this.publishStatus("", true);
    this.showStatus();
  };

  toggleFollowing = async () => {
    if (this.following) {
      this.stopFollowing();
      this.host.toast("Automatic slides stopped.");
      return;
    }
    this.host.stopListening(); // one microphone: the Online tab's Listen lets go
    this.following = true;
    this.warned = false;
    this.paused = this.frozen = this.teaching = false;
    this.expect = this.truth = this.song = this.loading = null;
    this.taps = [];
    this.activeMs = 0;
    this.lastWordAt = this.lastTick = 0;
    window.clearInterval(this.ticker);
    this.ticker = window.setInterval(() => {
      this.tick();
      this.showStatus();
    }, TICK);
    this.host.toast("Slides will move by themselves. Fix one by hand and it follows you.");
    await this.begin();
  };

  /** A button pressed on a phone. */
  remote(action: string) {
    if (action === "auto") void this.toggleFollowing();
    else if (!this.following) return;
    else if (action === "auto_pause") this.togglePause();
    else if (action === "auto_back") this.nudge(-NUDGE);
    else if (action === "auto_forward") this.nudge(NUDGE);
    else if (action === "auto_sync") this.syncHere();
  }

  dispose() {
    this.stopFollowing();
    window.clearTimeout(this.saveTimer);
  }

  // ---- what the screen shows while following

  /** What the laptop tells the phones about the automatic slides. */
  private publishStatus(text: string, force = false) {
    const body = { on: this.following, paused: this.paused, text };
    const key = JSON.stringify(body);
    if (key === this.sentStatus || (!force && Date.now() - this.sentAt < 1000)) return;
    this.sentStatus = key;
    this.sentAt = Date.now();
    api("PUT", "/follow", body).catch(() => {});
  }

  private showStatus() {
    const song = this.song;
    let label = "";
    if (this.following) {
      const state = this.live();
      const waited = Date.now() - Math.max(this.lastWordAt, this.startedAt);
      const parts: string[] = [];
      if (!state?.current) parts.push("Put a song on screen to follow it.");
      else if (!state.next && !this.teaching) parts.push("Last slide.");
      else if (!this.movable(state) && !this.teaching) parts.push("Paused: the screen is not showing the words.");
      else {
        if (this.byTime()) {
          if (this.teaching) parts.push(`Teaching: press Next as each slide starts (${this.taps.length} so far)`);
          else if (this.paused) parts.push("Paused");
          else if (!song) parts.push("Getting the timing…");
          else {
            const left = (song.starts[state.slide_index + 1] - LEAD - this.position()) / song.rate;
            const late = left < 0 && this.byWords() && this.words.length;
            if (late) parts.push("waiting for the line to be sung");
            else if (Number.isFinite(left)) parts.push(`Next in ${Math.max(0, Math.ceil(left))}s`);
            parts.push(({ LRCLIB: "synced timing", taught: "your timing" } as Record<string, string>)[song.source ?? ""] ?? "estimated timing");
          }
        }
        if (this.byWords()) {
          if (this.words.length) {
            const sung = Math.round(100 * progress(state, this.words, this.consumed));
            parts.push(`heard “${this.words.slice(-SHOWN_WORDS).join(" ")}” · ${sung}%`);
          } else if (waited > NO_WORDS_AFTER) parts.push("no words heard (earphones hide the song)");
          else parts.push("listening…");
        }
      }
      this.text = parts.join(" · ");
      this.publishStatus(this.text);
      label = this.teaching ? "Teaching" : this.byTime() ? "Auto slides" : "Following the singing";
    } else {
      this.text = "";
    }
    const synced = Boolean(song?.source);
    const sign = (song?.delay ?? 0) < 0 ? "−" : "+";
    const next: FollowView = {
      following: this.following,
      paused: this.paused,
      teaching: this.teaching,
      text: this.text,
      level: this.level,
      showLevel: this.byWords(),
      label,
      delay: `${sign}${Math.abs(song?.delay ?? 0).toFixed(1)}s`,
      perLine: song?.perLine ? `${song.perLine.toFixed(1)}s` : `auto (about ${this.estimatedPerLine().toFixed(1)}s)`,
      perLineLocked: synced,
      note:
        ({
          LRCLIB: "Timing from the recording. If slides come too early, press + to hold them back.",
          taught: "Your own timing, taught by you. + and − move every slide later or earlier.",
        } as Record<string, string>)[song?.source ?? ""] ?? "Estimated from the words. Set the time for each line, or press Teach it.",
      teachLabel: this.teaching ? "Save it" : "Teach it",
      song: song?.id ?? null,
    };
    const old = this.snapshot;
    if (JSON.stringify(old) === JSON.stringify(next)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
