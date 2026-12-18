import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { api } from "./api";
import { Finder, type FinderView } from "./finder";
import { Follower, type FollowView } from "./follow";
import { useOp } from "./store";
import { SyncSong } from "./SyncSong";
import { useToast } from "./Toast";
import { useUi } from "./uiState";

type Audio = {
  finder: Finder;
  follower: Follower;
  finderInput: RefObject<HTMLInputElement | null>;
  /** Open the Online tab and search for `text`. */
  openFinder: (text?: string) => void;
  closeFinder: () => void;
  openSync: (songId: string) => void;
  addRecording: (songId: string) => void;
};

const Context = createContext<Audio | null>(null);
export const useAudio = () => useContext(Context)!;
export const useFinder = (): FinderView => {
  const { finder } = useAudio();
  return useSyncExternalStore(finder.subscribe, finder.getSnapshot);
};
export const useFollow = (): FollowView => {
  const { follower } = useAudio();
  return useSyncExternalStore(follower.subscribe, follower.getSnapshot);
};

/** The microphone work: searching by listening, and automatic slides. They share one microphone. */
export function AudioProvider({ children }: { children: ReactNode }) {
  const op = useOp();
  const { toast, attempt } = useToast();
  const ui = useUi();
  const [syncing, setSyncing] = useState<string | null>(null);
  const finderInput = useRef<HTMLInputElement>(null);
  const latest = useRef({ op, toast, attempt, ui });
  latest.current = { op, toast, attempt, ui };

  const { finder, follower } = useMemo(() => {
    const now = () => latest.current;
    const follower: Follower = new Follower({
      getLive: () => now().op.live,
      highlightOn: () => Boolean(now().op.settings?.highlight_words),
      liveCommand: (action, extra) => now().op.liveCommand(action, extra),
      toast: (m, b) => now().toast(m, b),
      attempt: (a) => now().attempt(a),
      stopListening: () => finder.stop(),
      mode: () => "time",
    });
    const finder: Finder = new Finder({
      toast: (m, b) => now().toast(m, b),
      attempt: (a) => now().attempt(a),
      autoSave: () => Boolean(now().op.settings?.auto_save_online),
      showSong: (song, index) => now().op.showSong(song, index),
      schedule: (id) => now().op.schedule([{ song_id: id }]),
      bumpLibrary: () => now().op.bumpLibrary(),
      stopFollowing: () => follower.stopFollowing(),
      openTab: () => now().ui.setTab("online"),
      focusInput: () => finderInput.current?.focus(),
      blurInput: () => finderInput.current?.blur(),
    });
    return { finder, follower };
  }, []);

  useEffect(() => () => {
    finder.dispose();
    follower.dispose();
  }, [finder, follower]);

  // Automatic slides watch the screen; a button pressed on a phone reaches them here.
  useEffect(() => follower.noteState(op.live), [op.live, follower]);
  const lastRemote = useRef(0);
  useEffect(() => {
    if (op.autoRemote && op.autoRemote.n !== lastRemote.current) {
      lastRemote.current = op.autoRemote.n;
      follower.remote(op.autoRemote.action);
    }
  }, [op.autoRemote, follower]);

  const value = useMemo<Audio>(
    () => ({
      finder,
      follower,
      finderInput,
      openFinder: (text = "") => {
        latest.current.ui.setTab("online");
        setTimeout(() => {
          const input = finderInput.current;
          if (!input) return;
          if (text) input.value = text;
          input.focus();
          input.select();
          if (text) void finder.searchTyped(text);
        }, 50);
      },
      closeFinder: () => {
        finder.stop();
        finderInput.current?.blur();
        latest.current.ui.setTab("songs");
      },
      openSync: (songId) => setSyncing(songId),
      addRecording: (songId) => {
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = "audio/*,video/mp4";
        picker.addEventListener("change", async () => {
          const file = picker.files?.[0];
          if (!file) return;
          const { learnRecording } = await import("./SyncSong");
          await learnRecording(songId, file, (m, b) => latest.current.toast(m, b));
        });
        picker.click();
      },
    }),
    [finder, follower],
  );

  void api;
  return (
    <Context.Provider value={value}>
      {children}
      <SyncSong songId={syncing} onClose={() => setSyncing(null)} />
    </Context.Provider>
  );
}
