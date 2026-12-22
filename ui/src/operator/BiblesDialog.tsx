import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useDialogs } from "./dialogState";
import { Icon } from "./icons";

type Version = {
  id: string; short: string; name: string; full: string; language: string; builtin: boolean;
  copyright: string; site: string; file: string; books: number; verses: number; old: boolean; new: boolean;
};
type Listed = { file: string; name: string; language: string; short: string; size: number; installed: boolean; id: string | null };
type Details = { full_name?: string; copyright?: string; site?: string };
type Row = { key: string; short: string; name: string; language: string; installed: Version | null; listed: Listed | null };

const failed = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
const megabytes = (bytes: number) => (bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : "");

/** Bibles on this laptop, and others to read about, install or remove. */
export function BiblesDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "bibles";
  const picker = useRef<HTMLInputElement>(null);
  const [mine, setMine] = useState<Version[]>([]);
  const [online, setOnline] = useState<Listed[] | null>(null);
  const [language, setLanguage] = useState("");
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [more, setMore] = useState<Record<string, Details>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const look = useCallback(async () => {
    setMine((await api<{ versions: Version[] }>("GET", "/bible")).versions);
    try {
      setOnline(await api<Listed[]>("GET", "/bible/available"));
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

  const rows: Row[] = [
    ...mine.map((v) => ({ key: v.id, short: v.short, name: v.name, language: v.language, installed: v, listed: null })),
    ...(online ?? []).filter((b) => !b.installed).map((b) => ({ key: b.file, short: b.short, name: b.name, language: b.language, installed: null, listed: b })),
  ];
  const wanted = rows.filter(
    (r) => (!language || r.language === language) && `${r.short} ${r.name}`.toLowerCase().includes(text.trim().toLowerCase()),
  );
  const languages = [...new Set(rows.map((r) => r.language).filter(Boolean))].sort();
  const row = rows.find((r) => r.key === chosen) ?? null;

  // What a listed Bible says about itself is read when it is chosen.
  useEffect(() => {
    const file = row?.listed?.file;
    if (!file || more[file]) return;
    api<Details>("GET", `/bible/details?file=${encodeURIComponent(file)}`)
      .then((found) => setMore((now) => ({ ...now, [file]: found })))
      .catch(() => setMore((now) => ({ ...now, [file]: {} })));
  }, [row, more]);

  const changed = async () => {
    dialogs.bumpBibles();
    await look();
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

  const fact = (label: string, value: string | number | undefined) =>
    value === undefined || value === "" ? null : (
      <p><strong>{label}:</strong> {value}</p>
    );

  const detail = () => {
    if (!row) return <p className="note">Choose a Bible to read about it.</p>;
    const v = row.installed;
    const l = row.listed;
    const extra = l ? more[l.file] : undefined;
    return (
      <>
        <h3>{v?.full || extra?.full_name || row.name}</h3>
        <p className={v ? "done" : "later"}><strong>Status:</strong> {v ? "Installed" : "Not installed"}</p>
        {fact("Full Bible name", v?.full || extra?.full_name || row.name)}
        {fact("Short name", row.short)}
        {fact("Language", row.language)}
        {fact("Copyright", v?.copyright || extra?.copyright)}
        {fact("Source", v?.site || extra?.site)}
        {v && fact("Books", v.books)}
        {v && fact("Verses", v.verses)}
        {v && fact("Old Testament", v.old ? "Yes" : "No")}
        {v && fact("New Testament", v.new ? "Yes" : "No")}
        {l && fact("File size", megabytes(l.size))}
        {l && !extra && <p className="note">Reading about it…</p>}
        <div className="bar">
          {v ? (
            v.builtin ? (
              <span className="note">Comes with Nnwom.</span>
            ) : (
              <button type="button" disabled={busy !== null}
                onClick={() => confirm(`Remove ${v.name}?`) && void run(v.id, async () => { await api("DELETE", `/bible/versions/${v.id}`); setChosen(null); })}>
                <Icon name="trash" />Remove
              </button>
            )
          ) : (
            <button type="button" className="primary" disabled={busy !== null}
              onClick={() => void run(l!.file, () => api("POST", "/bible/install", { file: l!.file }))}>
              <Icon name="import" />{busy === l!.file ? "Downloading…" : "Install"}
            </button>
          )}
        </div>
      </>
    );
  };

  return (
    <Dialog id="bibles" open={open} onClose={dialogs.close}>
      <h2>Bibles</h2>
      <div className="bibles-body">
        <div className="bibles-left">
          <div className="bar">
            <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">All languages</option>
              {languages.map((l) => <option key={l}>{l}</option>)}
            </select>
            <input type="search" placeholder="Search" aria-label="Search the list" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <ul className="bible-list">
            {wanted.map((r) => (
              <li key={r.key} className={r.key === chosen ? "on" : ""} onClick={() => setChosen(r.key)}>
                <span className="mark">{r.installed ? <Icon name="check" /> : null}</span>
                <span className="short">{r.short}</span>
                <span className="name">{r.name}</span>
              </li>
            ))}
            {online === null && <li className="note">Looking for more…</li>}
            {online !== null && !wanted.length && <li className="note">Nothing matches.</li>}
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
        </div>
        <div className="bibles-right">{detail()}</div>
      </div>
      <p className="error" role="alert">{error}</p>
      <div className="bar">
        <span className="spacer" />
        <button type="button" onClick={dialogs.close}>Close</button>
      </div>
    </Dialog>
  );
}
