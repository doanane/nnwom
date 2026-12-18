import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { toWav } from "./listenEngine";
import { useAudio } from "./audio";
import { useToast } from "./Toast";

const SKIP = 3; // seconds the arrow keys move the recording by

type Row = { index: number; text: string; time: number | null };
type Timing = { slides: { lines: string[]; in_order: boolean }[]; starts?: (number | null)[] | null };

const clock = (time: number | null) => (time == null ? "–" : `${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, "0")}`);

/** Give Listen this song's recording, so a few seconds of it name the song. */
export async function learnRecording(id: string, file: Blob, toast: (message: string, bad?: boolean) => void) {
  toast("Learning the recording…");
  try {
    const wav = await toWav(file, 11_025);
    await api("POST", `/songs/${id}/recording`, wav);
    toast("Done. Listen will now name this song from its recording.");
  } catch (error) {
    toast((error as Error).message || "The recording could not be learned.", true);
  }
}

/**
 * Time a song against a recording, as the lyrics of Spotify are timed: play the
 * recording and press Space at the moment each slide's first words are sung.
 * The times are kept as the song's own ("taught") timing, so Auto follows them.
 */
export function SyncSong({ songId, onClose }: { songId: string | null; onClose: () => void }) {
  const { toast, attempt } = useToast();
  const audio = useAudio();
  const [rows, setRows] = useState<Row[]>([]);
  const [at, setAt] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [learn, setLearn] = useState(true);
  const [known, setKnown] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const open = songId !== null;

  useEffect(() => {
    if (!songId) return;
    let cancelled = false;
    void (async () => {
      const [timing, recording] = await Promise.all([
        attempt(() => api<Timing>("GET", `/songs/${songId}/timing`)),
        attempt(() => api<{ indexed?: boolean }>("GET", `/songs/${songId}/recording`)),
      ]);
      if (cancelled) return;
      if (!timing) return onClose();
      const list = timing.slides
        .map((slide, index) => ({ index, text: slide.lines[0] ?? "", time: timing.starts?.[index] ?? null, sung: slide.in_order }))
        .filter((row) => row.sung && row.text)
        .map(({ index, text, time }) => ({ index, text, time }));
      if (list.length < 2) {
        toast("This song needs at least two slides.", true);
        return onClose();
      }
      setLearn(true);
      setKnown(recording?.indexed ? "Listen already knows this song's recording. Choosing a recording again replaces it." : "");
      setRows(list);
      setAt(list.every((r) => r.time != null) ? 0 : Math.max(0, list.findIndex((r) => r.time == null)));
      setFile(null);
      setUrl(null);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId]);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  const mark = () => {
    const a = player.current;
    if (!a?.src) return toast("Choose the recording first.", true);
    if (!rows[at]) return;
    const time = Math.round(a.currentTime * 10) / 10;
    setRows(rows.map((r, i) => (i === at ? { ...r, time } : r)));
    setAt(Math.min(at + 1, rows.length - 1));
  };

  const undo = () => {
    const last = rows.reduce((found, r, i) => (r.time != null ? i : found), -1);
    if (last < 0) return;
    setRows(rows.map((r, i) => (i === last ? { ...r, time: null } : r)));
    setAt(last);
    const a = player.current;
    if (a?.src && last > 0) a.currentTime = Math.max(0, (rows[last - 1].time ?? 0) - 1);
  };

  const marked = rows.filter((r) => r.time != null).length;

  const save = async () => {
    const taps = rows
      .filter((r) => r.time != null)
      .sort((a, b) => a.time! - b.time!)
      .map((r) => ({ time: r.time, text: r.text }));
    const timing = await attempt(() => api<Timing>("POST", `/songs/${songId}/timing/taught`, { taps }));
    if (!timing) return;
    const id = songId!;
    onClose();
    audio.follower.timingChanged(id, timing as never);
    toast("Saved. Auto will now move this song at these times.");
    if (file && learn) await learnRecording(id, file, toast);
  };

  const close = () => {
    player.current?.pause();
    onClose();
  };

  return (
    <Dialog
      id="sync-song"
      className="sync"
      open={open}
      onClose={close}
    >
      <div
        onKeyDown={(event) => {
          if ((event.target as HTMLElement).closest("button, input")) return;
          const a = player.current;
          if (event.key === " ") {
            event.preventDefault();
            mark();
          } else if (event.key === "Backspace") {
            event.preventDefault();
            undo();
          } else if (event.key === "ArrowLeft" && a) a.currentTime = Math.max(0, a.currentTime - SKIP);
          else if (event.key === "ArrowRight" && a) a.currentTime += SKIP;
        }}
      >
        <h2>Sync with a recording</h2>
        <div className="sync-top">
          <button id="sync-pick" type="button" onClick={() => picker.current?.click()}>Choose recording…</button>
          <span id="sync-pick-name" className="help">{file?.name ?? "No recording chosen"}</span>
          <input
            id="sync-file"
            ref={picker}
            type="file"
            accept="audio/*,video/mp4"
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (!chosen) return;
              setFile(chosen);
              setUrl(URL.createObjectURL(chosen));
            }}
          />
        </div>
        <audio id="sync-audio" ref={player} controls tabIndex={-1} src={url ?? undefined} onFocus={(e) => e.currentTarget.blur()} onClick={(e) => e.currentTarget.blur()} />
        <label className="check"><input id="sync-learn" type="checkbox" checked={learn} onChange={(e) => setLearn(e.target.checked)} /> Also let Listen name this song from the recording</label>
        <p id="sync-known" className="help">{known}</p>
        <p className="help">Play it, and press <kbd>Space</kbd> as each slide&apos;s first words are sung. <kbd>Backspace</kbd> undoes the last one. <kbd>&larr;</kbd> <kbd>&rarr;</kbd> skip 3 seconds.</p>
        <ol id="sync-rows">
          {rows.map((row, number) => (
            <li
              key={row.index}
              className={number === at ? "chosen" : ""}
              ref={(el) => {
                if (number === at) el?.scrollIntoView({ block: "nearest" });
              }}
              onClick={() => {
                setAt(number);
                if (row.time != null && player.current) player.current.currentTime = Math.max(0, row.time - 1);
              }}
            >
              <span className="number">{number + 1}</span>
              <span className="words">{row.text}</span>
              <span className="time">{clock(row.time)}</span>
            </li>
          ))}
        </ol>
        <div className="bar">
          <span id="sync-count" className="help">{`${marked} of ${rows.length} slides timed`}</span>
          <span className="spacer" />
          <button id="sync-undo" type="button" onClick={undo}>Undo</button>
          <button id="sync-mark" type="button" onClick={mark}>Mark (Space)</button>
          <button type="button" onClick={close}>Cancel</button>
          <button id="sync-save" type="button" className="primary" disabled={marked < 2} onClick={() => void save()}>Save</button>
        </div>
      </div>
    </Dialog>
  );
}
