import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useDialogs } from "./dialogState";
import { today, useOp } from "./store";
import { useToast } from "./Toast";

function secondsUntil(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  const target = new Date();
  target.setHours(hours, minutes, 0, 0);
  return Math.round((target.getTime() - Date.now()) / 1000);
}

/** Count down to the start of the service. */
export function CountdownDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "countdown";
  const op = useOp();
  const [label, setLabel] = useState("Service starts in");
  const [minutes, setMinutes] = useState(5);
  const [time, setTime] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setError("");
      setTime("");
    }
  }, [open]);

  const start = (event: FormEvent) => {
    event.preventDefault();
    const seconds = time ? secondsUntil(time) : minutes * 60;
    if (!(seconds > 0)) {
      setError(time ? "That time has already passed today." : "Enter how many minutes.");
      return;
    }
    void op.liveCommand("countdown", { seconds, label: label.trim() });
    dialogs.close();
  };

  return (
    <Dialog id="countdown" className="narrow" open={open} onClose={dialogs.close}>
      <form id="countdown-form" onSubmit={start}>
        <h2>Countdown</h2>
        <div className="grid">
          <label htmlFor="cd-label">Words above the clock</label>
          <input id="cd-label" type="text" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} />
          <label htmlFor="cd-minutes">Minutes</label>
          <input id="cd-minutes" type="number" min={1} max={1440} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          <label htmlFor="cd-time">or until the time</label>
          <input id="cd-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <p id="countdown-error" className="error" role="alert">{error}</p>
        <div className="bar">
          <button
            id="cd-stop"
            type="button"
            disabled={!op.live?.countdown_end}
            onClick={() => {
              void op.liveCommand("countdown", { value: false });
              dialogs.close();
            }}
          >
            Stop countdown
          </button>
          <span className="spacer" />
          <button type="button" onClick={dialogs.close}>Close</button>
          <button type="submit" className="primary">Start</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Scan with a phone on the same Wi-Fi to use it as a remote. */
export function RemoteDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "remote";
  const { toast, attempt } = useToast();
  const [urls, setUrls] = useState<string[]>([]);
  const [chosen, setChosen] = useState(0);
  const [pin, setPin] = useState("");
  const [newPin, setNewPin] = useState("");

  useEffect(() => {
    if (!open) return;
    setNewPin("");
    setChosen(0);
    void attempt(async () => {
      const [network, settings] = await Promise.all([
        api<{ remote_urls: string[] }>("GET", "/network"),
        api<{ remote_pin: string }>("GET", "/settings"),
      ]);
      setUrls(network.remote_urls);
      setPin(settings.remote_pin);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const savePin = (event: FormEvent) => {
    event.preventDefault();
    void attempt(async () => {
      const settings = await api<{ remote_pin: string }>("PATCH", "/settings", { remote_pin: newPin });
      setPin(settings.remote_pin);
      setNewPin("");
      toast("PIN changed.");
    });
  };

  return (
    <Dialog id="remote" className="narrow" open={open} onClose={dialogs.close}>
      <h2>Phone remote</h2>
      <p>Same Wi-Fi as this laptop, then scan.</p>
      {urls.length > 0 && <img id="remote-qr" alt="QR code for the phone remote" src={`/api/qr.svg?address=${chosen}`} />}
      <ul id="remote-urls">
        {urls.length === 0 ? (
          <li>This laptop is not on a network. Connect it to Wi-Fi first.</li>
        ) : (
          <>
            <li><strong>{urls[chosen]}</strong></li>
            {urls.length > 1 && (
              <li>
                If the phone cannot connect, try another address:{" "}
                {urls.map((url, index) => (
                  <button key={url} type="button" className={index === chosen ? "selected" : ""} onClick={() => setChosen(index)}>
                    {new URL(url).hostname}
                  </button>
                ))}
              </li>
            )}
          </>
        )}
      </ul>
      <p>PIN: <strong id="remote-pin">{pin}</strong></p>
      <form id="pin-form" className="bar" onSubmit={savePin}>
        <label htmlFor="new-pin">Change PIN</label>
        <input id="new-pin" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="4 digits" required value={newPin} onChange={(e) => setNewPin(e.target.value)} />
        <button type="submit">Save PIN</button>
      </form>
      <div className="bar">
        <span className="spacer" />
        <button type="button" onClick={dialogs.close}>Close</button>
      </div>
    </Dialog>
  );
}

const EVENTS: Record<string, string> = {
  went_live: "Went live",
  slide_change: "Slide change",
  black: "Black",
  clear: "Clear",
  logo: "Logo",
  countdown: "Countdown",
};

type Entry = { timestamp: string; title?: string; song_id?: string; event: string; source: string };

/** What was shown during a service, with a spreadsheet download. */
export function LogDialog() {
  const dialogs = useDialogs();
  const open = dialogs.current === "log";
  const { attempt } = useToast();
  const [day, setDay] = useState(today());
  const [all, setAll] = useState(false);
  const [rows, setRows] = useState<string[][]>([]);

  useEffect(() => {
    if (!open) return;
    void attempt(async () => {
      const entries = await api<Entry[]>("GET", `/log?day=${day || today()}`);
      setRows(
        entries
          .filter((e) => all || e.event === "went_live")
          .map((e) => [new Date(e.timestamp).toLocaleTimeString(), e.title ?? (e.song_id ? "(deleted song)" : ""), EVENTS[e.event] ?? e.event, e.source]),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, day, all]);

  useEffect(() => {
    if (open) setDay(today());
  }, [open]);

  const download = () => {
    const cell = (value: string) => {
      // Stop a spreadsheet from running a song title as a formula.
      const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const table = [["Time", "Song", "Event", "From"], ...rows];
    const csv = "﻿" + table.map((row) => row.map(cell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `service-log-${day}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <Dialog id="log" open={open} onClose={dialogs.close}>
      <h2>Service log</h2>
      <div className="bar">
        <label>Date <input id="log-date" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label><input id="log-all" type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show every change</label>
        <span className="spacer" />
        <button id="log-download" type="button" onClick={download}>Download (CSV)</button>
        <button type="button" onClick={dialogs.close}>Close</button>
      </div>
      <table>
        <thead>
          <tr><th>Time</th><th>Song</th><th>Event</th><th>From</th></tr>
        </thead>
        <tbody id="log-rows">
          {rows.length ? rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>) : <tr><td colSpan={4}>Nothing was shown on this day.</td></tr>}
        </tbody>
      </table>
    </Dialog>
  );
}

/** Short help and the keys. */
export function HelpDialog() {
  const dialogs = useDialogs();
  return (
    <Dialog id="help" open={dialogs.current === "help"} onClose={dialogs.close}>
      <h2>Help</h2>
      <p><button id="tour-again" type="button" className="primary" onClick={() => dialogs.open("tour")}>Quick tour</button></p>
      <dl>
        <dt>Schedule</dt>
        <dd>Songs, pictures and videos for one service, in order. Double-click to show. The arrow opens a song&apos;s slides.</dd>
        <dt>Preview</dt>
        <dd>Get it ready here. <strong>Go Live</strong> shows it.</dd>
        <dt>Live</dt>
        <dd>What the congregation sees. Click a slide to jump to it.</dd>
        <dt>Drag and drop</dt>
        <dd>Drag a song, picture, video or file to Schedule, Preview or Live. Drop a picture, video or theme on the small Preview screen to change how a song looks.</dd>
        <dt>Preview panel</dt>
        <dd>Switch it off in the <strong>View</strong> menu to give Live more room.</dd>
        <dt>Logo, Black, Clear</dt>
        <dd>Show the logo, black the screen, or hide the words. Press again to return.</dd>
      </dl>
      <h3>Keys</h3>
      <dl className="keys">
        <dt><kbd>Ctrl K</kbd></dt><dd>Search songs</dd>
        <dt><kbd>Enter</kbd></dt><dd>Go Live</dd>
        <dt><kbd>Space</kbd> <kbd>PageDown</kbd></dt><dd>Next slide; play or pause a video</dd>
        <dt><kbd>PageUp</kbd></dt><dd>Previous slide</dd>
        <dt><kbd>1</kbd> to <kbd>9</kbd>, <kbd>C</kbd></dt><dd>Jump to a section, or the chorus</dd>
        <dt><kbd>G</kbd> <kbd>B</kbd> <kbd>X</kbd></dt><dd>Logo, Black, Clear</dd>
        <dt><kbd>F</kbd> <kbd>M</kbd> <kbd>L</kbd></dt><dd>Search online, Listen, Live type</dd>
        <dt><kbd>A</kbd></dt><dd>Automatic slides: the next slide comes by itself</dd>
        <dt><kbd>Alt E</kbd> <kbd>Alt O</kbd></dt><dd>Type ɛ and ɔ (with Shift: Ɛ and Ɔ)</dd>
      </dl>
      <div className="bar">
        <span className="spacer" />
        <button type="button" onClick={dialogs.close}>Close</button>
      </div>
    </Dialog>
  );
}
