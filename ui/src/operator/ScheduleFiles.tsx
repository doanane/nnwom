import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useOp } from "./store";
import { useToast } from "./Toast";

type Answer = "yes" | "no" | "cancel";
type SavedFile = { file: string; name: string; service_date: string; items: number };
type Opened = { setlist: { id: string; name: string }; skipped: string[] };

type Api = {
  /** Save the schedule to a file. False if cancelled or it failed. */
  saveSchedule: (options?: { saveAs?: boolean }) => Promise<boolean>;
  /** Ask about unsaved changes. True when it is fine to go on. */
  guardSchedule: () => Promise<boolean>;
  exitApp: () => Promise<void>;
  openScheduleDialog: () => Promise<void>;
};

const Context = createContext<Api | null>(null);
export const useScheduleFiles = () => useContext(Context)!;

type FileHandle = { name: string; createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }> };
type Picker = {
  showSaveFilePicker?: (options: unknown) => Promise<FileHandle>;
  showOpenFilePicker?: (options: unknown) => Promise<{ getFile: () => Promise<File> }[]>;
};
const TYPES = [{ description: "Nnwom schedule", accept: { "application/json": [".nnwom"] } }];

/**
 * Saving the schedule to a file, opening one again, and the question asked when the
 * schedule has changes that were not saved: on Exit, on the window's close button,
 * and before another schedule replaces it.
 */
export function ScheduleFilesProvider({ children }: { children: ReactNode }) {
  const op = useOp();
  const { toast, attempt } = useToast();
  const [asking, setAsking] = useState<((answer: Answer) => void) | null>(null);
  const [files, setFiles] = useState<SavedFile[] | null>(null);
  const [closed, setClosed] = useState(false);
  const handles = useRef(new Map<string, FileHandle>()); // schedule id -> the file chosen with Save As
  const leaving = useRef(false); // Nnwom is closing, so the browser need not ask again
  const stayAsked = useRef(false);

  const setlistId = () => op.setlist?.id ?? null;
  // "Save the schedule automatically" in Settings. Read through a ref so the window's close events see the latest.
  const autoOn = useRef(true);
  autoOn.current = op.settings?.auto_save_schedule !== false;
  const markSaved = () => {
    op.dirty.current = false;
  };

  const askSave = useCallback(() => new Promise<Answer>((resolve) => setAsking(() => resolve)), []);
  const answer = (value: Answer) => {
    asking?.(value);
    setAsking(null);
  };

  const saveSchedule = useCallback(
    async ({ saveAs = false } = {}) => {
      const id = op.setlist?.id;
      if (!id) {
        toast("There is no schedule to save.", true);
        return false;
      }
      const picker = window as unknown as Picker;
      let handle: FileHandle | null | undefined = saveAs ? null : handles.current.get(id);
      if (!handle && picker.showSaveFilePicker) {
        try {
          const name = (await api<{ name: string }>("GET", `/setlists/${id}`)).name;
          handle = await picker.showSaveFilePicker({ suggestedName: `${name}.nnwom`, types: TYPES });
          handles.current.set(id, handle);
        } catch (error) {
          if ((error as Error).name === "AbortError") return false; // Cancel
          handle = null; // no picker here: the copy in Nnwom's folder is the save
        }
      }
      const saved = await attempt(() => api<{ path: string }>("POST", `/setlists/${id}/save`));
      if (!saved) return false;
      if (handle) {
        try {
          const data = await api("GET", `/setlists/${id}/export`);
          const file = await handle.createWritable();
          await file.write(JSON.stringify(data, null, 2));
          await file.close();
        } catch (error) {
          toast(`Could not write ${handle.name}: ${(error as Error).message}`, true);
          return false;
        }
      }
      op.dirty.current = false;
      toast(handle ? `Saved ${handle.name}. A copy is in ${saved.path}` : `Schedule saved: ${saved.path}`);
      return true;
    },
    [op.setlist?.id, op.dirty, toast, attempt],
  );

  /** Copy the schedule to Nnwom's folder by itself. The server writes nothing when the switch is off. */
  const autoSave = useCallback(async (id: string) => {
    const result = await api<{ saved: boolean }>("POST", `/setlists/${id}/save?auto=true`).catch(() => null);
    return result?.saved === true;
  }, []);

  const guardSchedule = useCallback(async () => {
    if (!op.dirty.current) return true;
    // With automatic saving on there is nothing to ask: it is saved now.
    if (autoOn.current && op.setlist?.id && (await autoSave(op.setlist.id))) {
      op.dirty.current = false;
      return true;
    }
    const reply = await askSave();
    if (reply === "cancel") return false;
    if (reply === "yes" && !(await saveSchedule())) return false;
    op.dirty.current = false; // "No": the changes are left behind
    return true;
  }, [op.dirty, op.setlist?.id, askSave, saveSchedule, autoSave]);

  const closeApp = useCallback(async () => {
    leaving.current = true;
    await fetch("/api/system/quit", { method: "POST" }).catch(() => {});
    window.close();
    setClosed(true);
  }, []);

  const exitApp = useCallback(async () => {
    if (await guardSchedule()) await closeApp();
  }, [guardSchedule, closeApp]);

  const finishOpen = useCallback(
    async (opened: Opened) => {
      await op.changeSetlist("GET", `/setlists/${opened.setlist.id}`);
      await op.loadSetlists();
      op.dirty.current = false;
      const missing = opened.skipped.length;
      toast(missing ? `Opened. These were not found: ${opened.skipped.join(", ")}.` : `Opened “${opened.setlist.name}”.`, missing > 0);
    },
    [op, toast],
  );

  const openFile = async (file: string) => {
    setFiles(null);
    if (!(await guardSchedule())) return;
    const opened = await attempt(() => api<Opened>("POST", "/schedule-files/open", { file }));
    if (opened) await finishOpen(opened);
  };

  const openScheduleDialog = useCallback(async () => {
    const list = await attempt(() => api<SavedFile[]>("GET", "/schedule-files"));
    if (list) setFiles(list);
  }, [attempt]);

  /** Open a schedule file chosen anywhere on the laptop. */
  const browse = async () => {
    const picker = window as unknown as Picker;
    if (!picker.showOpenFilePicker) return;
    let chosen;
    try {
      [chosen] = await picker.showOpenFilePicker({ types: [{ description: "Nnwom schedule", accept: { "application/json": [".nnwom", ".json"] } }] });
    } catch {
      return; // Cancel
    }
    setFiles(null);
    if (!(await guardSchedule())) return;
    const data = JSON.parse(await (await chosen.getFile()).text().catch(() => "null"));
    const opened = await attempt(() => api<Opened>("POST", "/schedule-files/import", { data }));
    if (opened) await finishOpen(opened);
  };

  // Nnwom was started by double-clicking a .nnwom or .nnwomsongs file.
  useEffect(() => {
    const path = new URLSearchParams(location.search).get("open");
    if (!path) return;
    history.replaceState(null, "", location.pathname);
    void (async () => {
      if (/\.nnwomsongs$/i.test(path)) {
        const result = await attempt(() => api<{ added: unknown[] }>("POST", "/songs/pack/open-path", { path }));
        if (result) {
          toast(`Added ${result.added.length} ${result.added.length === 1 ? "song" : "songs"}.`);
          op.bumpLibrary();
        }
        return;
      }
      const opened = await attempt(() => api<Opened>("POST", "/schedule-files/open-path", { path }));
      if (opened) await finishOpen(opened);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatic saving: a moment after the schedule changes, and never when it is switched off.
  useEffect(() => {
    const id = op.setlist?.id;
    if (!id || !op.dirty.current || !autoOn.current) return;
    const timer = window.setTimeout(async () => {
      if (autoOn.current && (await autoSave(id)) && op.setlist?.id === id) op.dirty.current = false;
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op.setlist, op.settings?.auto_save_schedule]);

  // The window was closed with the close button: keep a copy in Nnwom's folder so nothing is lost.
  useEffect(() => {
    const keepCopy = () => {
      const id = setlistId();
      if (!leaving.current && id && op.dirty.current) navigator.sendBeacon(`/api/setlists/${id}/save?auto=true`);
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current || !op.dirty.current || autoOn.current) return; // automatic saving keeps a copy on its own
      // The browser asks "Leave site?" itself. If the answer is to stay, ours follows.
      event.preventDefault();
      event.returnValue = "";
      setTimeout(async () => {
        if (leaving.current || stayAsked.current || !op.dirty.current) return;
        stayAsked.current = true;
        const reply = await askSave();
        stayAsked.current = false;
        if (reply === "cancel") return;
        if (reply === "yes" && !(await saveSchedule())) return;
        await closeApp();
      }, 500);
    };
    const keys = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        const inEditor = (event.target as HTMLElement | null)?.closest?.("dialog[open]");
        if (inEditor) return; // the editors save themselves
        event.preventDefault();
        void saveSchedule();
      }
    };
    window.addEventListener("pagehide", keepCopy);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pagehide", keepCopy);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", keys);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveSchedule, askSave, closeApp, op.setlist?.id]);

  const value = useMemo(() => ({ saveSchedule, guardSchedule, exitApp, openScheduleDialog }), [saveSchedule, guardSchedule, exitApp, openScheduleDialog]);
  void markSaved;

  return (
    <Context.Provider value={value}>
      {children}
      <Dialog id="save-schedule" className="narrow ask" open={asking !== null} onClose={() => answer("cancel")}>
        <h2>Confirm</h2>
        <p>The current Schedule is not saved. Would you like to save it now?</p>
        <p className="help">It is saved as a file in Nnwom&apos;s data folder, and can be opened again with File &gt; Open schedule.</p>
        <div className="bar">
          <span className="spacer" />
          <button id="save-yes" type="button" className="primary" autoFocus onClick={() => answer("yes")}>Yes</button>
          <button id="save-no" type="button" onClick={() => answer("no")}>No</button>
          <button id="save-cancel" type="button" onClick={() => answer("cancel")}>Cancel</button>
        </div>
      </Dialog>
      <Dialog id="open-schedule" className="narrow" open={files !== null} onClose={() => setFiles(null)}>
        <h2>Open schedule</h2>
        <ul id="open-schedule-list" className="file-list">
          {files?.length ? (
            files.map((file) => (
              <li key={file.file}>
                <button type="button" onClick={() => void openFile(file.file)}>
                  <strong>{file.name}</strong>
                  <span>{`${file.service_date} · ${file.items} items`}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="empty">No saved schedules yet. Use File &gt; Save schedule.</li>
          )}
        </ul>
        <div className="bar">
          <span className="spacer" />
          <button id="open-browse" type="button" onClick={() => void browse()}>Browse…</button>
          <button type="button" onClick={() => setFiles(null)}>Close</button>
        </div>
      </Dialog>
      {closed && <div className="closed">Nnwom has closed. You can close this window.</div>}
    </Context.Provider>
  );
}
