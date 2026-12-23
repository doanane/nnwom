import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { LetterButtons } from "./letters";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { SlideView } from "../slide/SlideView";
import type { Box, Theme } from "../slide/types";
import type { Song } from "./types";

const NEW_SONG = "Title: \nArtist: \nLanguage: twi\n\n[Verse 1]\n";
const FONTS = ["Noto Sans", "Arial", "Calibri", "Georgia", "Times New Roman", "Trebuchet MS", "Verdana", "Impact", "Tahoma"];
const SECTION = /^\s*\[[^\]]*\]\s*$/;
const HEADER = /^\s*(title|artist|language|credit|order)\s*:/i;
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const MIN_PERCENT = 8;

type Look = Partial<Theme>;
type Opened = Song & { text: string };

/** The slides that the words make, worked out as they are typed. */
function slidesOf(text: string, per: number) {
  const sections: string[][] = [];
  let current: string[] | null = null;
  let started = false;
  for (const raw of text.split(/\r?\n/)) {
    if (SECTION.test(raw)) {
      current = [];
      sections.push(current);
      started = true;
    } else if (!started && (HEADER.test(raw) || !raw.trim())) {
      continue; // the title block at the top
    } else if (raw.trim()) {
      if (!current) {
        current = [];
        sections.push(current);
      }
      started = true;
      current.push(raw.trim());
    }
  }
  const slides: string[][] = [];
  for (const section of sections) for (let i = 0; i < section.length; i += per) slides.push(section.slice(i, i + per));
  return slides;
}

const headerOf = (text: string, key: string) => text.match(new RegExp(`^${key}:[ \\t]*(.*)$`, "im"))?.[1].trim() ?? "";

function withHeader(text: string, key: string, value: string) {
  const line = new RegExp(`^${key}:.*(\\r?\\n)?`, "im");
  if (line.test(text)) return text.replace(line, value ? `${key}: ${value}\n` : "");
  if (!value) return text;
  // Under the title if there is one, otherwise at the very top.
  const title = text.match(/^Title:.*(\r?\n|$)/im);
  const at = title ? (title.index ?? 0) + title[0].length : 0;
  const gap = title && !title[1] ? "\n" : "";
  return `${text.slice(0, at)}${gap}${key}: ${value}\n${text.slice(at)}`;
}

/** The song editor: the words as plain text, a live picture of the slide, how the words look. `songId` null is a new song. */
export function SongEditor({ open, songId, onClose }: { open: boolean; songId: string | null; onClose: () => void }) {
  const op = useOp();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [status, setStatus] = useState("approved");
  const [look, setLook] = useState<Look>({});
  const [themeId, setThemeId] = useState<string | null>(null);
  const [lines, setLines] = useState<number | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [slideAt, setSlideAt] = useState(0);
  const [inspector, setInspector] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const original = useRef({ text: "", style: "" });
  const made = useRef<string | null>(null); // the id of a new song once Apply has saved it
  const area = useRef<HTMLTextAreaElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const styleNow = (l = look, t = themeId, n = lines, s = size) => JSON.stringify({ look: l, themeId: t, lines: n, size: s });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setSlideAt(0);
    const begin = (song: Opened | null) => {
      const words = song?.text ?? NEW_SONG;
      const l = { ...(song?.look ?? {}) };
      setText(words);
      setStatus(song?.status ?? "approved");
      setLook(l);
      setThemeId(song?.theme_id ?? null);
      setLines(song?.lines_per_slide ?? null);
      setSize(song?.text_size ?? null);
      original.current = { text: words, style: styleNow(l, song?.theme_id ?? null, song?.lines_per_slide ?? null, song?.text_size ?? null) };
      requestAnimationFrame(() => {
        const field = area.current;
        if (!field) return;
        field.focus();
        const cursor = song ? 0 : "Title: ".length;
        field.setSelectionRange(cursor, cursor);
        field.scrollTop = 0;
      });
    };
    if (songId) {
      api<Opened>("GET", `/songs/${songId}`)
        .then((song) => !cancelled && begin(song))
        .catch((failure) => !cancelled && setError(failure instanceof Error ? failure.message : "Could not open the song."));
    } else begin(null);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, songId]);

  const theme = useMemo(() => {
    const base = op.themes.find((t) => t.id === themeId) ?? op.themes.find((t) => t.is_default);
    return { ...(base ?? {}), ...look } as Theme;
  }, [op.themes, themeId, look]);

  const per = lines ?? op.settings?.lines_per_slide ?? 2;
  const slides = useMemo(() => slidesOf(text, per), [text, per]);
  const at = Math.max(0, Math.min(slideAt, slides.length - 1));
  const box: Box = { x: 5, y: 6, w: 90, h: 88, ...(theme.text_box ?? {}) };

  const content = useMemo(
    () => ({
      theme: { ...theme, transition: "none" },
      lines: slides[at] ?? ["Type the words on the left"],
      textSize: size ?? undefined,
      settings: op.settings ?? {},
    }),
    [theme, slides, at, size, op.settings],
  );

  const change = (changes: Look) => setLook((now) => ({ ...now, ...changes }));
  const dirty = text !== original.current.text || styleNow() !== original.current.style;
  const tryClose = () => {
    if (!dirty || confirm("Throw away your changes to this song?")) onClose();
  };

  const drag = (event: React.PointerEvent, mode: string) => {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    const holder = target.closest(".ed-box") as HTMLElement;
    holder.setPointerCapture(event.pointerId);
    const area = canvas.current!.getBoundingClientRect();
    const start = box;
    const [fromX, fromY] = [event.clientX, event.clientY];
    const move = (e: PointerEvent) => {
      const dx = ((e.clientX - fromX) / area.width) * 100;
      const dy = ((e.clientY - fromY) / area.height) * 100;
      let { x, y, w, h } = start;
      if (mode === "move") {
        x += dx;
        y += dy;
      } else {
        if (mode.includes("e")) w += dx;
        if (mode.includes("s")) h += dy;
        if (mode.includes("w")) {
          x += dx;
          w -= dx;
        }
        if (mode.includes("n")) {
          y += dy;
          h -= dy;
        }
        if (w < MIN_PERCENT) {
          if (mode.includes("w")) x -= MIN_PERCENT - w;
          w = MIN_PERCENT;
        }
        if (h < MIN_PERCENT) {
          if (mode.includes("n")) y -= MIN_PERCENT - h;
          h = MIN_PERCENT;
        }
      }
      const round = (n: number) => Math.round(n * 10) / 10;
      change({ text_box: { x: round(x), y: round(y), w: round(w), h: round(h) } });
    };
    const stop = () => {
      holder.removeEventListener("pointermove", move);
      holder.removeEventListener("pointerup", stop);
      holder.removeEventListener("pointercancel", stop);
    };
    holder.addEventListener("pointermove", move);
    holder.addEventListener("pointerup", stop);
    holder.addEventListener("pointercancel", stop);
  };

  /** Saves the song; with `leave`, closes the editor too (OK), otherwise it stays open (Apply). */
  const save = async (leave = false) => {
    if (saving) return;
    setSaving(true);
    try {
      const body = { text, status };
      const id = songId ?? made.current;
      let song = id ? await api<Song>("PUT", `/songs/${id}`, body) : await api<Song>("POST", "/songs", body);
      made.current = song.id;
      if (styleNow() !== original.current.style) {
        song = await api<Song>("PATCH", `/songs/${song.id}/style`, { look, theme_id: themeId, lines_per_slide: lines, text_size: size });
      }
      original.current = { text, style: styleNow() };
      if (leave) onClose();
      op.showSong(song);
      op.bumpLibrary();
      void op.loadSetlists();
      toast("Song saved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  const bump = (step: number) => setSize(Math.max(20, Math.min(300, (size ?? theme.text_size ?? 100) + step)));
  const on = (value: unknown) => (value ? "chosen" : "");
  const align = theme.align ?? "center";
  const spot = (theme.position as string | undefined) ?? "middle";

  return (
    <Dialog id="editor" open={open} onClose={tryClose}>
      <form
        method="dialog"
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={(event) => {
          if (event.ctrlKey && event.key.toLowerCase() === "s") {
            event.preventDefault();
            void save();
          }
        }}
      >
        <h2 id="editor-heading">{songId ? "Edit song" : "New song"}</h2>
        <div id="ed-toolbar" className="ed-toolbar">
          <select id="ed-font" title="Font" aria-label="Font" value={theme.font ?? "Noto Sans"} onChange={(e) => change({ font: e.target.value })}>
            {FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
          <div className="segmented">
            <button id="ed-smaller" type="button" title="Smaller text" onClick={() => bump(-10)}>A−</button>
            <button id="ed-larger" type="button" title="Larger text" onClick={() => bump(10)}>A+</button>
          </div>
          <label className="swatch" title="Text colour">
            <input id="ed-color" type="color" value={theme.text_color ?? "#ffffff"} onChange={(e) => change({ text_color: e.target.value })} />
          </label>
          <div className="segmented">
            <button id="ed-bold" type="button" title="Bold" className={on(theme.bold)} onClick={() => change({ bold: !theme.bold })}><b>B</b></button>
            <button id="ed-italic" type="button" title="Italic" className={on(theme.italic)} onClick={() => change({ italic: !theme.italic })}><i>I</i></button>
            <button id="ed-caps" type="button" title="CAPITALS" className={on(theme.uppercase)} onClick={() => change({ uppercase: !theme.uppercase })}>Aa</button>
            <button id="ed-shadow" type="button" title="Shadow" className={on(theme.shadow !== false)} onClick={() => change({ shadow: theme.shadow === false })}>S</button>
          </div>
          <div className="segmented" id="ed-align">
            {(["left", "center", "right"] as const).map((a) => (
              <button key={a} type="button" title={a === "center" ? "Centre" : `Align ${a}`} className={on(align === a)} onClick={() => change({ align: a })}>&#9776;</button>
            ))}
          </div>
          <div className="segmented" id="ed-position">
            {([["top", "Top", "↑"], ["middle", "Middle", "↕"], ["bottom", "Bottom", "↓"]] as const).map(([p, label, glyph]) => (
              <button key={p} type="button" title={label} className={on(spot === p)} onClick={() => change({ position: p as Theme["position"] })}>{glyph}</button>
            ))}
          </div>
          <button
            id="ed-reset"
            type="button"
            onClick={() => {
              setLook({}); // also puts the words back in the usual place
              setSize(null);
            }}
          >
            Reset styles
          </button>
          <span className="spacer" />
          <button id="ed-inspector-toggle" type="button" className={on(inspector)} onClick={() => setInspector(!inspector)}>Inspector</button>
        </div>
        <div className="ed-body">
          <div className="ed-words">
            <LetterButtons field={() => area.current} />
            <textarea
              id="editor-text"
              ref={area}
              spellCheck={false}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyUp={(e) => {
                // Show the slide the cursor is on.
                const field = e.currentTarget;
                const index = Math.max(0, slidesOf(field.value.slice(0, field.selectionStart), per).length - 1);
                if (index !== slideAt && index < slides.length) setSlideAt(index);
              }}
            />
          </div>
          <div className="ed-stage">
            <div id="ed-canvas" className="ed-canvas" ref={canvas}>
              <div id="ed-slide" className="ed-slide">
                <SlideView content={content} video="still" className="h-full w-full" />
              </div>
              <div
                className="ed-box"
                title="Drag to move the words"
                style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }}
                onPointerDown={(e) => drag(e, "move")}
              >
                {HANDLES.map((name) => (
                  <span key={name} className={`ed-handle ${name}`} title="Drag to resize" onPointerDown={(e) => drag(e, name)} />
                ))}
              </div>
            </div>
            <div id="ed-slides" className="ed-slides">
              {slides.map((_, i) => (
                <button key={i} type="button" className={i === at ? "chosen" : ""} onClick={() => setSlideAt(i)}>{i + 1}</button>
              ))}
            </div>
          </div>
          <div id="ed-inspector" className="ed-inspector" hidden={!inspector}>
            <h3>Info</h3>
            <div className="grid">
              {([["ed-title", "Title", "Title"], ["ed-author", "Author", "Artist"], ["ed-copyright", "Copyright", "Credit"]] as const).map(([id, label, key]) => (
                <Info key={id} id={id} label={label} value={headerOf(text, key)} onChange={(value) => setText(withHeader(text, key, value))} />
              ))}
            </div>
            <h3>Slide</h3>
            <div className="grid">
              <label htmlFor="ed-theme">Theme</label>
              <select id="ed-theme" value={themeId ?? ""} onChange={(e) => setThemeId(e.target.value || null)}>
                <option value="">Default</option>
                {op.themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <label htmlFor="ed-lines">Lines</label>
              <select id="ed-lines" value={lines ? String(lines) : ""} onChange={(e) => setLines(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Usual</option>
                {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
            <h3>Text</h3>
            <div className="grid">
              <label htmlFor="ed-outline">Outline</label>
              <input id="ed-outline" type="range" min={0} max={8} value={theme.outline ?? 0} onChange={(e) => change({ outline: Number(e.target.value) })} />
              <label htmlFor="ed-size">Size</label>
              <input id="ed-size" type="number" min={20} max={300} value={size ?? theme.text_size ?? 100} onChange={(e) => setSize(Math.max(20, Math.min(300, Number(e.target.value) || 100)))} />
            </div>
          </div>
        </div>
        <p className="help">
          <code>Title:</code> <code>Artist:</code> <code>Order: V1 C V2 C</code>
          &nbsp; <code>[Verse 1]</code> <code>[Chorus]</code> <code>[Bridge]</code>
        </p>
        <p id="editor-error" className="error" role="alert">{error}</p>
        <div className="bar">
          <label>
            Status
            <select id="editor-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="approved">Approved</option>
              <option value="draft">Draft</option>
            </select>
          </label>
          <span className="spacer" />
          <button id="editor-apply" type="button" disabled={!dirty} title="Save and keep editing (Ctrl+S)" onClick={() => void save()}>Apply</button>
          <button id="editor-save" type="button" className="primary" onClick={() => void save(true)}>OK</button>
          <button id="editor-cancel" type="button" onClick={tryClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

/** A title box that does not fight the cursor while its own text is being typed. */
function Info({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={typing ?? value}
        onFocus={() => setTyping(value)}
        onBlur={() => setTyping(null)}
        onChange={(e) => {
          setTyping(e.target.value);
          onChange(e.target.value.trim());
        }}
      />
    </>
  );
}
