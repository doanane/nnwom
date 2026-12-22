import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLiveSocket } from "../lib/socket";
import type { ServerMessage } from "../lib/types";
import { api } from "./api";
import { useToast } from "./Toast";
import type { LiveState, MediaItem, Setlist, SetlistSummary, Settings, Song, ThemeRow } from "./types";

/** Today's date on this laptop, as YYYY-MM-DD. */
export function today() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

type SetlistItemInput = { song_id?: string; media_id?: string };

function useOperatorState() {
  const { toast, attempt } = useToast();
  const [live, setLive] = useState<LiveState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [themes, setThemes] = useState<ThemeRow[]>([]);
  const [highlight, setHighlight] = useState<{ song_id: string; slide_index: number; line: number; word: number } | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);

  // What is being prepared.
  const [song, setSong] = useState<Song | null>(null);
  const [media, setMedia] = useState<MediaItem | null>(null);
  const [selected, setSelected] = useState(0);
  const wanted = useRef<string | null>(null);
  const songRef = useRef<Song | null>(null);
  songRef.current = song;
  const mediaRef = useRef<MediaItem | null>(null);
  mediaRef.current = media;
  const selectedRef = useRef(0);
  selectedRef.current = selected;
  const liveRef = useRef<LiveState | null>(null);
  liveRef.current = live;

  // Songs shown in the schedule come from this cache; bumping the counter redraws them.
  const [songsVersion, setSongsVersion] = useState(0);

  // The song most recently in Preview, for "this song" actions.
  const lastSong = useRef<string | null>(null);
  // Set by the Songs tab, so Ctrl+K and / can reach its search box.
  const focusSearch = useRef<() => void>(() => {});

  // ---- live commands, in the order the keys were pressed
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const liveCommand = useCallback(
    (action: string, extra: object = {}) => {
      queue.current = queue.current.then(() => attempt(() => api("POST", "/live", { action, ...extra })));
      return queue.current;
    },
    [attempt],
  );

  // ---- Preview
  const showSong = useCallback((next: Song | null, slideIndex: number | null = null) => {
    const before = songRef.current;
    const line = before?.slides[selectedRef.current]?.lines[0];
    const changed = before?.id !== next?.id || mediaRef.current !== null;
    let index = selectedRef.current;
    if (slideIndex != null) index = slideIndex;
    else if (changed) {
      index = liveRef.current?.song_id === next?.id ? (liveRef.current?.slide_index ?? 0) : 0;
    } else {
      // Stay on the same words when the slides are divided differently.
      const same = next?.slides.findIndex((s) => s.lines.includes(line ?? "\0")) ?? -1;
      if (same >= 0) index = same;
    }
    index = Math.max(0, Math.min(index, (next?.slides.length ?? 1) - 1));
    wanted.current = next?.id ?? null;
    if (next) lastSong.current = next.id;
    setSong(next);
    setMedia(null);
    setSelected(index);
  }, []);

  const previewSong = useCallback(
    async (songId: string, slideIndex: number | null = null) => {
      wanted.current = songId;
      const loaded = await attempt(() => api<Song>("GET", `/songs/${songId}`));
      if (loaded && wanted.current === songId) showSong(loaded, slideIndex);
    },
    [attempt, showSong],
  );

  const previewMedia = useCallback((item: MediaItem) => {
    wanted.current = null;
    setSong(null);
    setMedia(item);
  }, []);

  const reloadPreview = useCallback(async () => {
    const current = songRef.current;
    if (!current) return;
    try {
      const loaded = await api<Song>("GET", `/songs/${current.id}`);
      if (songRef.current?.id === current.id) showSong(loaded);
    } catch (error) {
      if ((error as { status?: number }).status === 404 && songRef.current?.id === current.id) showSong(null);
    }
  }, [showSong]);

  const goLive = useCallback(
    (index: number = selectedRef.current) => {
      if (mediaRef.current) void liveCommand("media", { media_id: mediaRef.current.id });
      else if (songRef.current?.slides.length) {
        void liveCommand("goto", { song_id: songRef.current.id, slide_index: index });
      }
    },
    [liveCommand],
  );

  const saveSong = useCallback(
    async (songId: string) => {
      await attempt(async () => {
        const saved = await api<Song>("POST", `/songs/${songId}/save`);
        if (songRef.current?.id === songId) showSong(saved);
        toast(`Saved “${saved.title}”.`);
      });
    },
    [attempt, showSong, toast],
  );

  // Style changes are sent one after another, and drawn at once.
  const styleQueue = useRef<Promise<unknown>>(Promise.resolve());
  const stylesWaiting = useRef(0);
  const styleSong = useCallback(
    (changes: Record<string, unknown>) => {
      const current = songRef.current;
      if (!current) return;
      const id = current.id;
      // Show the new choice at once, so a second click counts from it.
      if (typeof changes.text_size === "number") {
        setSong({ ...current, text_size: changes.text_size });
      }
      if ("look" in changes) {
        const look = (changes.look as Song["look"]) ?? {};
        setSong({ ...current, look, theme: { ...current.theme, ...look } });
      }
      stylesWaiting.current += 1;
      styleQueue.current = styleQueue.current.then(async () => {
        const updated = await attempt(() => api<Song>("PATCH", `/songs/${id}/style`, changes));
        stylesWaiting.current -= 1;
        if (updated && !stylesWaiting.current) {
          if (songRef.current?.id === id) showSong(updated);
          setSongsVersion((n) => n + 1);
        }
      });
    },
    [attempt, showSong],
  );

  // ---- pictures and videos
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const itemsRef = useRef<MediaItem[]>([]);
  itemsRef.current = mediaItems;
  const loadMedia = useCallback(async () => {
    const loaded = await attempt(() => api<MediaItem[]>("GET", "/media"));
    if (loaded) setMediaItems(loaded);
    return loaded ?? itemsRef.current;
  }, [attempt]);

  // ---- themes
  const loadThemes = useCallback(async () => {
    const rows = await attempt(() => api<ThemeRow[]>("GET", "/themes"));
    if (rows) setThemes(rows);
  }, [attempt]);

  // ---- the schedule
  const [setlist, setSetlist] = useState<Setlist | null>(null);
  const [setlists, setSetlists] = useState<SetlistSummary[]>([]);
  const setlistRef = useRef<Setlist | null>(null);
  setlistRef.current = setlist;
  const dirty = useRef(false);
  const additions = useRef<Promise<unknown>>(Promise.resolve());

  const loadSetlists = useCallback(async () => {
    setSongsVersion((n) => n + 1);
    await attempt(async () => {
      const all = await api<SetlistSummary[]>("GET", "/setlists");
      const chosen = all.find((s) => s.id === setlistRef.current?.id) ?? all.find((s) => s.service_date === today());
      setSetlists(all);
      setSetlist(chosen ? await api<Setlist>("GET", `/setlists/${chosen.id}`) : null);
    });
  }, [attempt]);

  const createSetlist = useCallback(async (name: string) => {
    const made = await api<Setlist>("POST", "/setlists", { name, service_date: today() });
    setSetlist(made);
    setlistRef.current = made;
    await loadSetlists();
  }, [loadSetlists]);

  /** Add to the schedule, at `index` or at the end. */
  const schedule = useCallback(
    (items: SetlistItemInput[], index: number | null = null) => {
      additions.current = additions.current.then(() =>
        attempt(async () => {
          if (!items.length) return;
          if (!setlistRef.current) await createSetlist("Church service");
          let at = index;
          let latest = setlistRef.current!;
          for (const item of items) {
            const body = at === null ? item : { ...item, index: at++ };
            latest = await api<Setlist>("POST", `/setlists/${latest.id}/items`, body);
          }
          dirty.current = true;
          setSetlist(latest);
          toast(`Added to “${latest.name}”.`);
        }),
      );
      return additions.current;
    },
    [attempt, createSetlist, toast],
  );

  const changeSetlist = useCallback(
    (method: string, path: string, body?: unknown) =>
      attempt(async () => {
        const next = await api<Setlist>(method, path, body);
        if (method !== "GET") dirty.current = true;
        setSetlist(next);
      }),
    [attempt],
  );

  const clearSetlist = useCallback(() => {
    setSetlist(null);
    dirty.current = false;
  }, []);

  // ---- messages from the laptop
  const libraryTimer = useRef<number | undefined>(undefined);
  const wasOffline = useRef(false);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [biblesVersion, setBiblesVersion] = useState(0);
  const biblesTimer = useRef(0);
  const [autoRemote, setAutoRemote] = useState<{ action: string; n: number } | null>(null);

  const online = useLiveSocket((message: ServerMessage) => {
    const m = message as ServerMessage & Record<string, unknown>;
    if (m.type === "state") {
      const state = m as unknown as LiveState;
      const first = liveRef.current === null;
      setLive(state);
      // After a restart, show in Preview what was on screen.
      if (first && state.media) previewMedia(state.media as unknown as MediaItem);
      else if (first && state.song_id && !songRef.current) void previewSong(state.song_id, state.slide_index);
      const shown = songRef.current;
      if (shown && shown.id === state.song_id && state.song_updated_at !== shown.updated_at) void reloadPreview();
    } else if (m.type === "highlight") {
      setHighlight(m as unknown as { song_id: string; slide_index: number; line: number; word: number });
    } else if (m.type === "settings") {
      const next = m as unknown as Settings;
      const resplit = settings && settings.lines_per_slide !== next.lines_per_slide;
      setSettings(next);
      if (resplit) void reloadPreview();
    } else if (m.type === "themes") {
      void loadThemes().then(reloadPreview);
      void loadSetlists(); // its small pictures use the themes
    } else if (m.type === "media") {
      setMediaVersion((n) => n + 1);
      void loadSetlists(); // deleted media leaves the schedule
    } else if (m.type === "songs") {
      // Live typing sends many of these in a row.
      window.clearTimeout(libraryTimer.current);
      libraryTimer.current = window.setTimeout(() => {
        setLibraryVersion((n) => n + 1);
        void loadSetlists();
      }, 400);
    } else if (m.type === "bibles") {
      // Bibles are added one after another when they are found on this computer.
      window.clearTimeout(biblesTimer.current);
      biblesTimer.current = window.setTimeout(() => setBiblesVersion((n) => n + 1), 600);
    } else if (m.type === "remote_auto") {
      setAutoRemote({ action: m.action as string, n: Date.now() });
    }
  }, "operator");

  useEffect(() => {
    if (online && wasOffline.current) {
      setLibraryVersion((n) => n + 1);
      void loadSetlists();
      void loadThemes().then(reloadPreview);
    }
    wasOffline.current = !online;
  }, [online, loadSetlists, loadThemes, reloadPreview]);

  // Warn when the files on disk are newer than the copy that is running.
  useEffect(() => {
    const check = async () => {
      try {
        const response = await fetch("/api/version");
        const copy = response.ok ? ((await response.json()) as { running: string; installed: string }) : null;
        setRestartNeeded(response.status === 404 || Boolean(copy && copy.running !== copy.installed));
      } catch {
        // Not reachable: the connection warning already says so.
      }
    };
    void check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void loadThemes();
    void loadSetlists();
    void loadMedia();
    // Closing the main window closes the projector window with it, without a wait.
    const leaving = () => navigator.sendBeacon("/api/system/leaving");
    addEventListener("pagehide", leaving);
    return () => removeEventListener("pagehide", leaving);
  }, [loadThemes, loadSetlists, loadMedia]);

  // Media changed on another screen.
  useEffect(() => {
    if (mediaVersion) void loadMedia();
  }, [mediaVersion, loadMedia]);

  return {
    online, live, settings, themes, highlight, restartNeeded,
    song, media, selected, setSelected,
    liveCommand, previewSong, previewMedia, showSong, reloadPreview, goLive, saveSong, styleSong,
    setlist, setlists, loadSetlists, createSetlist, schedule, changeSetlist, clearSetlist, dirty,
    songsVersion, bumpSongs: () => setSongsVersion((n) => n + 1),
    mediaVersion, libraryVersion, biblesVersion, autoRemote,
    bumpLibrary: () => setLibraryVersion((n) => n + 1),
    loadThemes, mediaItems, loadMedia, lastSong, focusSearch,
  };
}

export type Operator = ReturnType<typeof useOperatorState>;

const Context = createContext<Operator | null>(null);
export const useOp = () => useContext(Context)!;

export function OperatorProvider({ children }: { children: ReactNode }) {
  const state = useOperatorState();
  const value = useMemo(() => state, [state]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
