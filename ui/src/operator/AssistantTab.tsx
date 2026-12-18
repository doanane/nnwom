import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./api";
import { useDialogs } from "./dialogState";
import { testKey, useProviders } from "./providers";
import { useOp } from "./store";
import { useToast } from "./Toast";
import type { Song } from "./types";

const MODE_KEY = "nnwom-assistant-mode";
const HISTORY = 6;

type Mode = { id: string; label: string; hint: string };
type Status = { modes: Mode[]; provider: string; ready: boolean; providers: { id: string; label: string }[] };
type Found = { title: string; artist?: string; lyrics?: string; source?: string; song_id?: string };
type Turn = { role: string; content: string };

// "Find a song" is not the AI: an AI cannot know the real words of a song, and invents
// them. It searches the same lyrics sites as the Online tab and gives the real song.
const FIND: Mode = { id: "find", label: "Find a song", hint: "Song and singer, e.g. Mo by Piesie Esther" };
const WANTS_LYRICS = /\blyrics?\b|\bwords of (this|the) song\b/i;

/** Slides are separated by a blank line. */
export function slidesOf(text: string) {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length);
}

/** "can i get the lyrics of this song faith by kweku smoke" → "faith by kweku smoke". */
export function songQuery(text: string) {
  return (
    text
      .replace(/\b(can|could) (i|you) (please )?(get|have|find|see)\b/gi, " ")
      .replace(/\b(i|we) (want|need|would like)\b/gi, " ")
      .replace(/\b(please|look around|search|online|the website|website|for me|lyrics?|words)\b/gi, " ")
      .replace(/\b(of|for|to) (this|the|a) (song|hymn)\b/gi, " ")
      .replace(/\b(this|the) song\b/gi, " ")
      .replace(/\s+by\s+/gi, " ") // the lyrics search wants "title singer", not "title by singer"
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(the|a) /i, "") || text.trim()
  );
}

const firstLines = (lyrics?: string) =>
  (lyrics || "").split("\n").map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l)).slice(0, 3);

type Card =
  | { id: number; question: string; state: "waiting" }
  | { id: number; question: string; state: "bad"; message: string }
  | { id: number; question: string; state: "answer"; text: string; done: boolean; seconds: number | null }
  | { id: number; question: string; state: "songs"; found: Found[]; seconds: number }
  | { id: number; question: string; state: "none" };

/** The AI Assistant: ask for slide-ready words, or find a real song. */
export function AssistantTab() {
  const op = useOp();
  const { toast, attempt } = useToast();
  const dialogs = useDialogs();
  const providers = useProviders();
  const [status, setStatus] = useState<Status | null>(null);
  const [mode, setMode] = useState(() => localStorage.getItem(MODE_KEY) || "find");
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [presentations, setPresentations] = useState<{ id: string; title: string }[]>([]);
  const [keyProvider, setKeyProvider] = useState("gemini");
  const [key, setKey] = useState("");
  const [keyResult, setKeyResult] = useState<{ ok: boolean; message: string } | null>(null);
  const turns = useRef<Turn[]>([]);
  const thread = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  const refresh = useCallback(async () => {
    const s = await attempt(() => api<Status>("GET", "/assistant/status"));
    if (!s) return;
    setStatus(s);
    setKeyProvider(s.provider || "gemini");
    setMode((m) => (m !== "find" && !s.modes.some((x) => x.id === m) ? "ask" : m));
  }, [attempt]);

  useEffect(() => {
    void refresh();
    void attempt(() => api<{ id: string; title: string }[]>("GET", "/messages")).then((list) => setPresentations(list ?? []));
  }, [refresh, attempt, dialogs.settingsVersion]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [cards]);

  const modes = status ? [FIND, ...status.modes] : [FIND];
  const chosen = modes.find((m) => m.id === mode);
  const ready = status?.ready ?? false;
  const providerName = (status?.providers ?? providers).find((p) => p.id === status?.provider)?.label;

  const update = (id: number, change: (card: Card) => Card) => setCards((all) => all.map((c) => (c.id === id ? change(c) : c)));

  async function findSong(question: string, id: number) {
    const started = performance.now();
    try {
      const answer = await api<{ results: Found[] }>("POST", "/online/search", { text: songQuery(question), source: "all" });
      const found = answer.results.filter((r) => r.lyrics || r.song_id).slice(0, 5);
      update(id, (c) => (found.length ? { id, question: c.question, state: "songs", found, seconds: (performance.now() - started) / 1000 } : { id, question: c.question, state: "none" }));
    } catch (error) {
      update(id, (c) => ({ id, question: c.question, state: "bad", message: error instanceof Error ? error.message : "Could not search." }));
    }
  }

  async function ask(text: string) {
    const id = nextId.current++;
    setCards((all) => [...all, { id, question: text, state: "waiting" }]);
    setBusy(true);
    try {
      if (mode === "find" || (["ask", "songs"].includes(mode) && WANTS_LYRICS.test(text))) {
        await findSong(text, id);
        return;
      }
      const started = performance.now();
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, prompt: text, history: turns.current.slice(-HISTORY) }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(typeof data?.detail === "string" ? data.detail : "The assistant could not answer.");
      }
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let got = "";
      let seconds: number | null = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        seconds ??= (performance.now() - started) / 1000;
        got += decoder.decode(value, { stream: true });
        const shown = got;
        const took = seconds;
        update(id, () => ({ id, question: text, state: "answer", text: shown, done: false, seconds: took }));
      }
      got = got.trim();
      turns.current = [...turns.current, { role: "user", content: text }, { role: "assistant", content: got }].slice(-HISTORY);
      const list = await attempt(() => api<{ id: string; title: string }[]>("GET", "/messages"));
      setPresentations(list ?? []);
      update(id, () => ({ id, question: text, state: "answer", text: got, done: true, seconds }));
    } catch (error) {
      update(id, () => ({ id, question: text, state: "bad", message: error instanceof Error ? error.message : "The assistant could not answer." }));
    } finally {
      setBusy(false);
    }
  }

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const text = prompt.trim();
    if (!text || busy) return;
    setPrompt("");
    void ask(text);
  };

  const useSong = async (result: Found, how: "show" | "schedule") => {
    const keep = how === "schedule" || Boolean(op.settings?.auto_save_online);
    let song: Song | undefined;
    if (result.song_id) {
      song = await attempt(() => api<Song>("GET", `/songs/${result.song_id}`));
    } else {
      const { title, artist, lyrics, source } = result;
      song = await attempt(() => api<Song>("POST", "/online/use", { title, artist, lyrics, source, show: how === "show", save: keep }));
    }
    if (!song) return;
    if (how === "show" && result.song_id) await op.liveCommand("goto", { song_id: song.id, slide_index: 0 });
    if (how === "schedule") await op.schedule([{ song_id: song.id }]);
    void op.previewSong(song.id, how === "show" ? null : 0);
    if (keep) op.bumpLibrary();
    toast(how === "show" ? `Showing “${song.title}”.` : `Added “${song.title}” to the schedule.`);
  };

  const insert = async (text: string, into: string) => {
    const slides = slidesOf(text);
    if (!slides.length) return;
    const made = await attempt(() => api<{ id: string; title: string }>("POST", "/assistant/insert", { slides, into: into || null }));
    if (!made) return;
    await op.schedule([{ song_id: made.id }]);
    void op.previewSong(made.id, 0);
    toast(`Added to the schedule: “${made.title}”. Double-click it to show it.`);
  };

  const saveKey = async () => {
    const trimmed = key.trim();
    if (!trimmed) return setKeyResult({ ok: false, message: "Paste the key first." });
    setKeyResult({ ok: true, message: "Testing the key…" });
    const checked = await testKey(keyProvider, trimmed, "");
    if (!checked.ok) return setKeyResult(checked);
    const saved = await attempt(() => api("PATCH", "/settings", { ai_provider: keyProvider, ai_key: trimmed, ai_model: "" }));
    if (!saved) return;
    setKey("");
    setKeyResult(null);
    toast("The key works and is saved.");
    void refresh();
  };

  return (
    <div id="tab-assistant" className="tab">
      <aside className="tree">
        <h3>AI Assistant</h3>
        <div id="ai-modes">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              className={m.id === mode ? "active" : ""}
              title={m.hint}
              onClick={() => {
                setMode(m.id);
                localStorage.setItem(MODE_KEY, m.id);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button id="ai-change-key" type="button" className="ai-key-button" onClick={() => dialogs.open("settings")}>
          {ready ? `AI key · ${providerName ?? ""}` : "AI key…"}
        </button>
      </aside>
      <div className="content ai">
        <div id="ai-setup" hidden={ready || !status}>
          <p>Choose the AI service and paste its key once. Everyone on this laptop can then use the assistant without signing in.</p>
          <div className="ai-row">
            <select id="ai-provider" aria-label="AI service" value={keyProvider} onChange={(e) => setKeyProvider(e.target.value)}>
              {(status?.providers ?? providers).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <input id="ai-key" type="password" placeholder="Paste the key" autoComplete="off" spellCheck={false} maxLength={400} value={key} onChange={(e) => setKey(e.target.value)} />
            <button id="ai-key-save" type="button" className="primary" onClick={() => void saveKey()}>Save</button>
          </div>
          <p id="ai-key-result" role="status" className={keyResult ? (keyResult.ok ? "ok" : "bad") : ""}>{keyResult?.message}</p>
        </div>
        <div id="ai-thread" ref={thread} aria-live="polite" hidden={!ready && Boolean(status)}>
          {cards.map((card) => (
            <div key={card.id} style={{ display: "contents" }}>
              <div className="ai-question">{card.question}</div>
              <div className={`ai-answer${card.state === "waiting" ? " waiting" : ""}${card.state === "bad" ? " bad" : ""}`}>
                {card.state === "bad" && <div className="ai-slides"><div className="ai-slide">{card.message}</div></div>}
                {card.state === "none" && <div className="ai-slides"><div className="ai-slide">No real lyrics found for that. Try the title and the singer, or use Import.</div></div>}
                {card.state === "answer" && (
                  <>
                    <div className="ai-slides">
                      {slidesOf(card.text).map((lines, i) => (
                        <div key={i} className="ai-slide">{lines.map((l, j) => <div key={j}>{l}</div>)}</div>
                      ))}
                    </div>
                    {card.done && <AnswerActions text={card.text} seconds={card.seconds} presentations={presentations} onInsert={insert} />}
                  </>
                )}
                {card.state === "songs" && (
                  <>
                    <div className="ai-slides ai-songs">
                      {card.found.map((result, i) => (
                        <div key={i} className="ai-song">
                          <strong>{result.title}</strong>
                          <span className="ai-by">{[result.artist, result.song_id ? "Saved" : result.source].filter(Boolean).join(" · ")}</span>
                          {firstLines(result.lyrics).map((line, j) => <div key={j}>{line}</div>)}
                          <div className="ai-actions">
                            <button type="button" className="primary" onClick={() => void useSong(result, "show")}>Show now</button>
                            <button type="button" onClick={() => void useSong(result, "schedule")}>Add to schedule</button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="ai-actions"><span className="ai-time">{card.seconds.toFixed(1)} s</span></div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <form id="ai-form" className="ai-row" onSubmit={submit} hidden={!ready && Boolean(status)}>
          <textarea
            id="ai-prompt"
            rows={2}
            maxLength={3000}
            placeholder={chosen?.hint || "Ask the assistant…"}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button id="ai-send" type="submit" className="primary" disabled={busy}>Ask</button>
        </form>
      </div>
    </div>
  );
}

function AnswerActions({ text, seconds, presentations, onInsert }: { text: string; seconds: number | null; presentations: { id: string; title: string }[]; onInsert: (text: string, into: string) => void }) {
  const [into, setInto] = useState("");
  const { toast } = useToast();
  return (
    <div className="ai-actions">
      <button type="button" className="primary" onClick={() => onInsert(text, into)}>Insert</button>
      <select title="Where to put it" value={into} onChange={(e) => setInto(e.target.value)}>
        <option value="">New presentation</option>
        {presentations.map((p) => <option key={p.id} value={p.id}>Add to {p.title}</option>)}
      </select>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(text).catch(() => {});
          toast("Copied.");
        }}
      >
        Copy
      </button>
      {seconds != null && <span className="ai-time" title="Time until the first words">{seconds.toFixed(1)} s</span>}
    </div>
  );
}
