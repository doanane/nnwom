import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useImporting } from "./importing";
import { useDialogs } from "./dialogState";
import { testKey, useProviders } from "./providers";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { useUpdates } from "./Updates";

type Values = {
  lines_per_slide: number;
  font_min: number;
  same_size: boolean;
  highlight_words: boolean;
  highlight_color: string;
  auto_save_online: boolean;
  auto_save_schedule: boolean;
  remote_pin: string;
  three_as_e: boolean;
  logo_media: string;
  church_name: string;
  listen_engine: string;
  whisper_language: string;
  follow_mode: string;
  follow_seconds: number;
  audd_token: string;
  ai_provider: string;
  ai_key: string;
  ai_model: string;
  check_updates: boolean;
  scripture_listen: boolean;
  scripture_confirm: boolean;
};

type Gospel = {
  listed: number;
  saved: number;
  missed: number;
  running: boolean;
  done: number;
  total: number;
  added: number;
  step?: string;
  message?: string;
};

type SpeechModel = { installed: boolean; can_download: boolean; megabytes: number; running: boolean; done: number; total: number; error: string };

const KEYS: (keyof Values)[] = [
  "lines_per_slide", "font_min", "same_size", "highlight_words", "highlight_color", "auto_save_online", "auto_save_schedule", "remote_pin", "three_as_e",
  "logo_media", "church_name", "listen_engine", "whisper_language", "follow_mode", "follow_seconds", "audd_token",
  "ai_provider", "ai_key", "ai_model", "check_updates", "scripture_listen", "scripture_confirm",
];

/** Pages of Settings. Icons sit on coloured tiles, and the pages are in groups, like ProPresenter's list. */
const SECTIONS = [
  { id: "general", group: 0, label: "General", tone: "grey", words: "church name search schedule save automatically", icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" },
  { id: "updates", group: 0, label: "Updates", tone: "grey", words: "version new release notify", icon: "M12 17V7M7.5 11.5 12 7l4.5 4.5M5 20h14" },
  { id: "slides", group: 1, label: "Slides", tone: "red", words: "lines text size screen colour word", icon: "M3 5h18v11H3zM8 20h8M12 16v4" },
  { id: "listening", group: 1, label: "Listening", tone: "orange", words: "microphone whisper speech audio audd scripture bible verse spoken said", icon: "M5 10v4M8.5 7v10M12 4v16M15.5 8v8M19 10.5v3" },
  { id: "auto", group: 1, label: "Automatic slides", tone: "blue", words: "follow time singing", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5l5 3.5-5 3.5z" },
  { id: "network", group: 1, label: "Network", tone: "indigo", words: "phone remote pin obs address stream", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" },
  { id: "media", group: 2, label: "Media", tone: "teal", words: "logo picture", icon: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01" },
  { id: "library", group: 2, label: "Song library", tone: "green", words: "gospel lyrics download import songs", icon: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" },
  { id: "ai", group: 2, label: "Integrations", tone: "purple", words: "ai assistant key gemini openai anthropic", icon: "M8 15a4 4 0 1 1 3.9-4.9H21v3h-2v2h-3v-2h-4.1A4 4 0 0 1 8 15zM7 11h.01" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

/** Settings, laid out like desktop worship software: sections on the left, one page of settings on the right, Save always in view. */
export function SettingsDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "settings";
  const op = useOp();
  const updates = useUpdates();
  const { toast, attempt } = useToast();
  const providers = useProviders();
  const [values, setValues] = useState<Values | null>(null);
  const [error, setError] = useState("");
  const [section, setSection] = useState<SectionId>("general");
  const [keyResult, setKeyResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [gospel, setGospel] = useState<Gospel | null>(null);
  const [checked, setChecked] = useState("");
  const [find, setFind] = useState("");
  const [speech, setSpeech] = useState<SpeechModel | null>(null);
  const speechTimer = useRef<number | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    setError("");
    setKeyResult(null);
    setChecked("");
    setFind("");
    setSection(SECTIONS.some((s) => s.id === dialogs.page) ? (dialogs.page as SectionId) : "general");
    void attempt(async () => {
      const [settings] = await Promise.all([api<Values>("GET", "/settings"), op.loadMedia()]);
      setValues(settings);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The gospel library downloads in the background; check on it while the box is open.
  const watch = () => {
    window.clearTimeout(timer.current);
    const look = async () => {
      try {
        const g = await api<Gospel>("GET", "/gospel/status");
        setGospel(g);
        if (g.running) timer.current = window.setTimeout(look, 1500);
      } catch {
        setGospel(null);
      }
    };
    void look();
  };
  useEffect(() => {
    if (!open) return;
    watch();
    return () => window.clearTimeout(timer.current);
  }, [open]);

  // The offline speech model is fetched the first time it is wanted; follow the download while Settings is open.
  const watchSpeech = () => {
    window.clearTimeout(speechTimer.current);
    const look = async () => {
      try {
        const m = await api<SpeechModel>("GET", "/listen/model");
        setSpeech(m);
        if (m.running) speechTimer.current = window.setTimeout(look, 1000);
      } catch {
        setSpeech(null);
      }
    };
    void look();
  };
  useEffect(() => {
    if (!open) return;
    watchSpeech();
    return () => window.clearTimeout(speechTimer.current);
  }, [open]);

  const downloadSpeech = async () => {
    await attempt(() => api("POST", "/listen/model/download"));
    window.setTimeout(watchSpeech, 300);
  };

  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((now) => (now ? { ...now, [key]: value } : now));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!values) return;
    try {
      // Only what this window shows: the server also sends other things (the logo address...) that it refuses back.
      const shown = Object.fromEntries(KEYS.map((key) => [key, values[key]]));
      await api("PATCH", "/settings", {
        ...shown,
        lines_per_slide: Number(values.lines_per_slide),
        font_min: Number(values.font_min),
        follow_seconds: Number(values.follow_seconds),
        audd_token: values.audd_token.trim(),
        ai_key: values.ai_key.trim(),
        ai_model: values.ai_model.trim(),
        church_name: values.church_name.trim(),
      });
      dialogs.close();
      toast("Settings saved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  const toggleGospel = async () => {
    await attempt(() => api("POST", gospel?.running ? "/gospel/stop" : "/gospel/download"));
    window.setTimeout(watch, 400);
  };

  const lookForUpdate = async () => {
    setChecked("Looking…");
    const found = await updates.check(true);
    if (!found) setChecked("Could not reach the internet to check.");
    else if (found.error) setChecked(found.error);
    else if (!found.newer) setChecked(`Nnwom ${found.current} is the newest version.`);
    else {
      setChecked(`Nnwom ${found.latest} is available.`);
      dialogs.close();
    }
  };

  // Searching shows every setting whose name or help matches, from all the pages.
  const needle = find.trim().toLowerCase();
  const shownSections = SECTIONS;
  const importing = useImporting();
  const logoInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const logo = op.mediaItems.find((m) => m.id === values?.logo_media);

  /** Pick a picture from the laptop's own folders. It is kept in Nnwom's library so it is there next time. */
  const chooseLogo = async (files: FileList | null) => {
    const [item] = await importing.uploadMedia([...(files ?? [])].filter((f) => f.type.startsWith("image/")));
    if (item) set("logo_media", item.id);
    else if (files?.length) toast("Choose a picture (PNG, JPG, GIF or WebP).", true);
  };

  const percent = gospel && gospel.total ? Math.min(100, Math.round((gospel.done / gospel.total) * 100)) : 0;

  return (
    <Dialog id="settings" className="settings-window" open={open} onClose={dialogs.close}>
      <form id="settings-form" onSubmit={save}>
        <h2>
          <span>Settings</span>
          <button type="button" className="win-close" aria-label="Close settings" onClick={dialogs.close}>
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
          </button>
        </h2>
        <div className="win-body">
          <nav className="side" aria-label="Settings sections">
            <input id="settings-search" type="search" className="side-search" placeholder="Search settings" aria-label="Search the settings" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
            {shownSections.map((item, at) => (
              <button
                key={item.id}
                type="button"
                className={`${section === item.id ? "on" : ""}${at > 0 && shownSections[at - 1].group !== item.group ? " gap" : ""}`}
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => {
                  setFind("");
                  setSection(item.id);
                }}
              >
                <span className={`set-tile ${item.tone}`}>
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d={item.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
                {item.label}
              </button>
            ))}
            {!shownSections.length && <p className="help">Nothing found.</p>}
          </nav>
          <div className={`pane${needle ? " searching" : ""}`} key={needle ? "find" : section}>
            {!needle && <h3 className="pane-title">{SECTIONS.find((s) => s.id === section)!.label}</h3>}
            {needle && <h3 className="pane-title">Search results</h3>}
            <FindContext.Provider value={needle}>
            {!values && <p className="help">Loading…</p>}
            {values && (needle || section === "general") && (
              <div className="sec">
                <h3 className="sec-title">General</h3>
              <>
                <Group title="Church">
                  <Row label="Church name" hint="Shown on the logo screen when there is no logo picture." htmlFor="set-church">
                    <input id="set-church" type="text" maxLength={100} value={values.church_name ?? ""} onChange={(e) => set("church_name", e.target.value)} />
                  </Row>
                  <Row label="Logo" hint="Shown by the Logo button.">
                    <span className="logo-pick">
                      <button type="button" id="set-logo-box" className="logo-box" title="Choose a picture" onClick={() => logoInput.current?.click()}>
                        {logo ? <img src={logo.url} alt="Logo" /> : <span>Choose…</span>}
                      </button>
                      {logo && <button type="button" id="set-logo-clear" onClick={() => set("logo_media", "")}>Remove</button>}
                      <input ref={logoInput} id="set-logo-file" type="file" accept="image/*" hidden onChange={(e) => { void chooseLogo(e.target.files); e.target.value = ""; }} />
                    </span>
                  </Row>
                </Group>
                <Group title="Schedule">
                  <Row label="Save the schedule automatically" hint="Saved a moment after each change. Off: only when you press Save." htmlFor="set-autosave-schedule">
                    <Switch id="set-autosave-schedule" checked={values.auto_save_schedule} onChange={(v) => set("auto_save_schedule", v)} />
                  </Row>
                </Group>
                <Group title="Search">
                  <Row label="Search reads 3 as ɛ" hint="So “y3da” finds “yɛda”." htmlFor="set-three">
                    <Switch id="set-three" checked={values.three_as_e} onChange={(v) => set("three_as_e", v)} />
                  </Row>
                  <Row label="Keep songs found online" hint="When one is double-clicked, it is saved to the library." htmlFor="set-autosave">
                    <Switch id="set-autosave" checked={values.auto_save_online} onChange={(v) => set("auto_save_online", v)} />
                  </Row>
                </Group>
              </>
              </div>
            )}
            {values && (needle || section === "network") && (
              <div className="sec">
                <h3 className="sec-title">Network</h3>
              <>
                <Group title="Phone remote">
                  <Row label="PIN" hint="Four digits, asked by the phone remote." htmlFor="set-pin">
                    <input id="set-pin" type="text" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={values.remote_pin ?? ""} onChange={(e) => set("remote_pin", e.target.value.replace(/\D/g, ""))} />
                  </Row>
                  <Row label="Remote and stage screens">
                    <button type="button" onClick={() => dialogs.open("remote")}>Show the address</button>
                  </Row>
                </Group>
                <Group title="Streaming">
                  <Row label="OBS address" hint="Add it in OBS as a browser source for a transparent overlay.">
                    <span className="copy">
                      <code id="obs-url">{`${location.origin}/display?mode=overlay&transparent=1`}</code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(`${location.origin}/display?mode=overlay&transparent=1`);
                          toast("Address copied.");
                        }}
                      >
                        Copy
                      </button>
                    </span>
                  </Row>
                </Group>
              </>
              </div>
            )}
            {values && (needle || section === "media") && (
              <div className="sec">
                <h3 className="sec-title">Media</h3>
              <Group title="Pictures and videos">
                <Row label="Library" hint={`${op.mediaItems.length} in Nnwom.`}>
                  <button type="button" id="set-import-media" onClick={() => importInput.current?.click()}>Import from this laptop…</button>
                  <input ref={importInput} id="set-import-file" type="file" accept="image/*,video/mp4,video/webm" multiple hidden onChange={(e) => { void importing.uploadMedia([...(e.target.files ?? [])]); e.target.value = ""; }} />
                </Row>
              </Group>
              </div>
            )}
            {values && (needle || section === "slides") && (
              <div className="sec">
                <h3 className="sec-title">Slides</h3>
              <Group title="Lyrics on screen">
                <Row label="Lines per slide" htmlFor="set-lines">
                  <select id="set-lines" value={values.lines_per_slide} onChange={(e) => set("lines_per_slide", Number(e.target.value))}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </Row>
                <Row label="Smallest text size" hint="Long lines shrink, but never below this." htmlFor="set-min">
                  <input id="set-min" type="number" min={12} max={200} required value={values.font_min} onChange={(e) => set("font_min", Number(e.target.value))} />
                </Row>
                <Row label="Same text size on every slide" htmlFor="set-same">
                  <Switch id="set-same" checked={values.same_size} onChange={(v) => set("same_size", v)} />
                </Row>
                <Row label="Colour the word being sung" hint="Works on Auto." htmlFor="set-highlight">
                  <span className="inline">
                    <input id="set-highlight-color" type="color" aria-label="Colour of the word being sung" value={values.highlight_color} onChange={(e) => set("highlight_color", e.target.value)} />
                    <Switch id="set-highlight" checked={values.highlight_words} onChange={(v) => set("highlight_words", v)} />
                  </span>
                </Row>
              </Group>
              </div>
            )}
            {values && (needle || section === "listening") && (
              <div className="sec">
                <h3 className="sec-title">Listening</h3>
              <>
                <Group title="Offline speech">
                  <div className="row wide" hidden={Boolean(needle) && !"offline speech model whisper download".includes(needle)}>
                    <div className="row-text">
                      <span id="speech-status" className="row-label">
                        {!speech
                          ? "Offline speech model"
                          : speech.installed
                            ? "Ready on this laptop"
                            : speech.running
                              ? speech.total
                                ? `Downloading: ${Math.round(speech.done / 1e6)} of ${Math.round(speech.total / 1e6)} MB`
                                : "Starting the download…"
                              : `Not downloaded yet (about ${speech.megabytes} MB)`}
                      </span>
                      {speech?.running && speech.total > 0 && (
                        <span className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((speech.done / speech.total) * 100)}>
                          <span style={{ width: `${Math.min(100, Math.round((speech.done / speech.total) * 100))}%` }} />
                        </span>
                      )}
                      {speech?.error && !speech.running && <p className="row-hint bad-text">{speech.error}</p>}
                      <p className="row-hint">
                        Listen and Automatic slides then work with no internet. Until then Nnwom uses Edge speech, which needs internet.
                      </p>
                    </div>
                    <div className="row-control">
                      {speech && !speech.installed && speech.can_download && (
                        <button id="speech-button" type="button" disabled={speech.running} onClick={() => void downloadSpeech()}>
                          {speech.running ? "Downloading…" : speech.error ? "Try again" : "Download"}
                        </button>
                      )}
                    </div>
                  </div>
                </Group>
                <Group title="Scripture">
                  <Row label="Show a Bible place when it is said" hint="Say Exodus chapter 5 verse 2 and it goes on the screen at once, in the Bible chosen in the Bible tab." htmlFor="set-scripture-listen">
                    <Switch id="set-scripture-listen" checked={values.scripture_listen} onChange={(v) => set("scripture_listen", v)} />
                  </Row>
                  <Row label="Ask before showing it" hint="What is heard waits in a small box until you press Show. Turn off to show a named place at once." htmlFor="set-scripture-confirm">
                    <Switch id="set-scripture-confirm" checked={values.scripture_confirm} onChange={(v) => set("scripture_confirm", v)} />
                  </Row>
                </Group>
                <Group title="Turning singing into words">
                  <Row label="Speech engine" htmlFor="set-engine">
                    <select id="set-engine" value={values.listen_engine} onChange={(e) => set("listen_engine", e.target.value)}>
                      <option value="auto">Automatic (Whisper if installed)</option>
                      <option value="whisper">Whisper, on this laptop (free)</option>
                      <option value="browser">Chrome speech (free, needs internet)</option>
                    </select>
                  </Row>
                  <Row label="Whisper language" htmlFor="set-language">
                    <select id="set-language" value={values.whisper_language} onChange={(e) => set("whisper_language", e.target.value)}>
                      <option value="en">English</option>
                      <option value="auto">Let it guess</option>
                    </select>
                  </Row>
                </Group>
              </>
              </div>
            )}
            {values && (needle || section === "auto") && (
              <div className="sec">
                <h3 className="sec-title">Automatic slides</h3>
              <Group title="Moving the slides">
                <Row label="Move slides by" htmlFor="set-follow-mode">
                  <select id="set-follow-mode" value={values.follow_mode} onChange={(e) => set("follow_mode", e.target.value)}>
                    <option value="time">Time (lines and words)</option>
                    <option value="words">The singing (microphone)</option>
                    <option value="both">Time and the singing (waits until a line is sung)</option>
                  </select>
                </Row>
                <Row label="Time for each line" hint="Used when no timing was found for a song." htmlFor="set-follow">
                  <select id="set-follow" value={values.follow_seconds} onChange={(e) => set("follow_seconds", Number(e.target.value))}>
                    <option value={0}>Automatic (by words)</option>
                    {[2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} seconds</option>)}
                  </select>
                </Row>
              </Group>
              </div>
            )}
            {values && (needle || section === "ai") && (
              <div className="sec">
                <h3 className="sec-title">Integrations</h3>
              <>
              <Group title="AI Assistant">
                <Row label="AI service" htmlFor="set-ai-provider">
                  <select id="set-ai-provider" value={providers.some((p) => p.id === values.ai_provider) ? values.ai_provider : "gemini"} onChange={(e) => set("ai_provider", e.target.value)}>
                    {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </Row>
                <Row label="AI key" hint="Kept on this laptop only." htmlFor="set-ai-key">
                  <input id="set-ai-key" type="password" maxLength={400} autoComplete="off" spellCheck={false} value={values.ai_key ?? ""} onChange={(e) => set("ai_key", e.target.value)} />
                </Row>
                <Row label="AI model" hint="Empty is fine." htmlFor="set-ai-model">
                  <input id="set-ai-model" type="text" maxLength={80} autoComplete="off" spellCheck={false} value={values.ai_model ?? ""} onChange={(e) => set("ai_model", e.target.value)} />
                </Row>
                <Row label="Check the key">
                  <span className="inline">
                    <button
                      id="set-ai-test"
                      type="button"
                      onClick={async () => {
                        setKeyResult({ ok: true, message: "Testing…" });
                        setKeyResult(await testKey(values.ai_provider, values.ai_key.trim(), values.ai_model.trim()));
                      }}
                    >
                      Test the key
                    </button>
                    <span id="set-ai-result" role="status" className={keyResult ? (keyResult.ok ? "ok" : "bad") : ""}>{keyResult?.message}</span>
                  </span>
                </Row>
              </Group>
                <Group title="Song recognition (AudD)">
                  <Row label="AudD token" hint="Paid and optional. Used only when you press Ask AudD." htmlFor="set-audd">
                    <input id="set-audd" type="text" maxLength={100} autoComplete="off" spellCheck={false} value={values.audd_token ?? ""} onChange={(e) => set("audd_token", e.target.value)} />
                  </Row>
                </Group>
              </>
              </div>
            )}
            {values && (needle || section === "library") && (
              <div className="sec">
                <h3 className="sec-title">Song library</h3>
              <Group title="Gospel songs on this laptop">
                <div className="row wide" hidden={Boolean(needle) && !"gospel songs lyrics download library catalog".includes(needle)}>
                  <div className="row-text">
                    <span id="gospel-status" className="row-label">
                      {gospel
                        ? gospel.running
                          ? gospel.total
                            ? `${gospel.step || "Getting songs"}: ${gospel.done} of ${gospel.total} · ${gospel.added} added`
                            : "Looking for songs to add…"
                          : gospel.listed
                            ? `${gospel.saved} of ${gospel.listed} catalog songs saved`
                            : "Gospel list not found"
                        : "Gospel songs saved"}
                    </span>
                    {gospel?.running && gospel.total > 0 && (
                      <span className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                        <span style={{ width: `${percent}%` }} />
                      </span>
                    )}
                    {gospel && !gospel.running && (gospel.message || gospel.missed > 0) && (
                      <p className="row-hint">
                        {gospel.message}
                        {gospel.message && gospel.missed > 0 ? " " : ""}
                        {gospel.missed > 0 ? `${gospel.missed} songs have no lyrics online yet.` : ""}
                      </p>
                    )}
                    <p className="row-hint">
                      Saves lyrics here, so search by a line and Listen work without internet. Needs internet and a few minutes. Use it only if your church is licensed to show these songs.
                    </p>
                  </div>
                  <div className="row-control">
                    <button id="gospel-button" type="button" disabled={!gospel?.listed} onClick={() => void toggleGospel()}>
                      {gospel?.running ? "Stop" : "Download lyrics"}
                    </button>
                  </div>
                </div>
              </Group>
              </div>
            )}
            {values && (needle || section === "updates") && (
              <div className="sec">
                <h3 className="sec-title">Updates</h3>
              <>
                <Group title="Nnwom">
                  <Row label="Installed version" hint={checked || undefined}>
                    <span id="app-version">{updates.offer?.current ?? "…"}</span>
                  </Row>
                  <Row label="Check for updates">
                    <button type="button" id="check-update" onClick={() => void lookForUpdate()}>Check now</button>
                  </Row>
                </Group>
                <Group title="Update options">
                  <Row label="Notify when updates are available" hint="Needs internet. Nothing about your church is sent." htmlFor="set-updates">
                    <Switch id="set-updates" checked={values.check_updates} onChange={(v) => set("check_updates", v)} />
                  </Row>
                </Group>
                <Group title="Available updates">
                  <Row label="Latest release">
                    <span className="inline">
                      <span id="latest-version">{updates.offer?.latest || "Not checked yet"}</span>
                      {updates.offer?.newer && <button type="button" className="primary" onClick={() => void lookForUpdate()}>Update now</button>}
                    </span>
                  </Row>
                </Group>
              </>
              </div>
            )}
            </FindContext.Provider>
          </div>
        </div>
        <footer className="win-foot">
          <p id="settings-error" className="error" role="alert">{error}</p>
          <span className="spacer" />
          <button type="button" onClick={dialogs.close}>Cancel</button>
          <button type="submit" className="primary">Save</button>
        </footer>
      </form>
    </Dialog>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="group">
      <h4>{title}</h4>
      <div className="rows">{children}</div>
    </section>
  );
}

const FindContext = createContext("");

function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  const needle = useContext(FindContext);
  return (
    <div className="row" hidden={Boolean(needle) && !`${label} ${hint ?? ""}`.toLowerCase().includes(needle)}>
      <div className="row-text">
        {htmlFor ? <label className="row-label" htmlFor={htmlFor}>{label}</label> : <span className="row-label">{label}</span>}
        {hint && <p className="row-hint">{hint}</p>}
      </div>
      <div className="row-control">{children}</div>
    </div>
  );
}

function Switch({ id, checked, onChange }: { id: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <input id={id} type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />;
}
