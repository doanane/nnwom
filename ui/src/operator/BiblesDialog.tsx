import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useDialogs } from "./dialogState";
import { Icon } from "./icons";

type Version = { id: string; short: string; name: string; language: string; builtin: boolean };
type Available = { file: string; name: string; language: string; installed: boolean };

const failed = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

/** The Bibles on this laptop, more to download, and a way to add the church's own file. */
export function BiblesDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "bibles";
  const picker = useRef<HTMLInputElement>(null);
  const [mine, setMine] = useState<Version[]>([]);
  const [online, setOnline] = useState<Available[] | null>(null);
  const [language, setLanguage] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const look = useCallback(async () => {
    setMine((await api<{ versions: Version[] }>("GET", "/bible")).versions);
    try {
      setOnline(await api<Available[]>("GET", "/bible/available"));
    } catch (failure) {
      setOnline([]);
      setError(failed(failure));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    setOnline(null);
    void look().catch((failure) => setError(failed(failure)));
  }, [open, look]);

  const changed = async () => {
    dialogs.bumpBibles();
    setMine((await api<{ versions: Version[] }>("GET", "/bible")).versions);
    setOnline(await api<Available[]>("GET", "/bible/available").catch(() => online));
  };

  const run = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setError("");
    try {
      await work();
      await changed();
    } catch (failure) {
      setError(failed(failure));
    } finally {
      setBusy(null);
    }
  };

  const languages = [...new Set((online ?? []).map((b) => b.language))];
  const wanted = (online ?? []).filter(
    (b) => (!language || b.language === language) && b.name.toLowerCase().includes(text.trim().toLowerCase()),
  );

  return (
    <Dialog id="bibles" open={open} onClose={dialogs.close}>
      <h2>Bibles</h2>
      <section>
        <h3>On this laptop</h3>
        <ul className="bible-list">
          {mine.map((v) => (
            <li key={v.id}>
              <span className="short">{v.short}</span>
              <span className="name">{v.name}</span>
              {!v.builtin && (
                <button type="button" className="compact" disabled={busy !== null}
                  onClick={() => confirm(`Remove ${v.name}?`) && void run(v.id, () => api("DELETE", `/bible/versions/${v.id}`))}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <button type="button" disabled={busy !== null} onClick={() => picker.current?.click()}>
          <Icon name="import" />Import a Bible file…
        </button>
        <input
          ref={picker}
          type="file"
          accept=".xml,.json,.txt"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void run("import", () => api("PUT", `/bible/import?name=${encodeURIComponent(file.name)}`, file));
          }}
        />
      </section>
      <section>
        <h3>Download</h3>
        <div className="bar">
          <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">All languages</option>
            {languages.map((l) => <option key={l}>{l}</option>)}
          </select>
          <input type="search" placeholder="Search" aria-label="Search the list" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <ul className="bible-list available">
          {online === null && <li className="note">Looking…</li>}
          {online !== null && !wanted.length && <li className="note">{online.length ? "Nothing matches." : "The list could not be loaded."}</li>}
          {wanted.map((b) => (
            <li key={b.file}>
              <span className="short">{b.language}</span>
              <span className="name">{b.name}</span>
              {b.installed ? (
                <span className="done">Installed</span>
              ) : (
                <button type="button" className="compact" disabled={busy !== null}
                  onClick={() => void run(b.file, () => api("POST", "/bible/install", { file: b.file }))}>
                  {busy === b.file ? "Downloading…" : "Download"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <p className="error" role="alert">{error}</p>
      <div className="bar">
        <span className="spacer" />
        <button type="button" onClick={dialogs.close}>Close</button>
      </div>
    </Dialog>
  );
}
