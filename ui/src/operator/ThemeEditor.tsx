import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useImporting } from "./importing";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { SlideView } from "../slide/SlideView";
import type { ThemeRow } from "./types";

const SAMPLES: Record<string, string[]> = {
  song: ["Yɛda wo ase, Awurade", "Great is Your faithfulness"],
  scripture: ["In the beginning God created the heaven and the earth. And the earth was without form, and void; and darkness was upon the face of the deep.", "Genesis 1:1-2 (KJV)"],
  presentation: ["Welcome", "Sunday Service"],
};
type Box = { x: number; y: number; w: number; h: number };
const USUAL: Box = { x: 5, y: 6, w: 90, h: 88 };
const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const LEAST = 8; // the smallest the box may be, in percent
const FONTS = ["Noto Sans", "Arial", "Calibri", "Georgia", "Times New Roman", "Trebuchet MS", "Verdana", "Impact"];

type Form = {
  name: string;
  font: string;
  text_size: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  shadow: boolean;
  text_color: string;
  outline: number;
  align: string;
  position: string;
  background_type: string;
  background_color: string;
  background_color2: string;
  media_id: string;
  dim: number;
  transition: string;
  show_footer: boolean;
  kind: string;
  text_box: Box | null;
};

function fromTheme(theme: ThemeRow | undefined, name: string, kind = "song"): Form {
  const t = (theme ?? {}) as Record<string, unknown>;
  return {
    name,
    font: (t.font as string) ?? "Noto Sans",
    text_size: (t.text_size as number) ?? 100,
    bold: Boolean(t.bold),
    italic: Boolean(t.italic),
    uppercase: Boolean(t.uppercase),
    shadow: t.shadow !== false,
    text_color: (t.text_color as string) ?? "#ffffff",
    outline: (t.outline as number) ?? 0,
    align: (t.align as string) ?? "center",
    position: (t.position as string) ?? "middle",
    background_type: (t.background_type as string) ?? "color",
    background_color: (t.background_color as string) ?? "#000000",
    background_color2: (t.background_color2 as string) ?? "#000000",
    media_id: (t.media_id as string) ?? "",
    dim: (t.dim as number) ?? 0,
    transition: (t.transition as string) ?? "fade",
    show_footer: Boolean(t.show_footer),
    kind: (t.kind as string) ?? kind,
    text_box: (t.text_box as Box | null) ?? null,
  };
}

/** The theme editor: how the words and the background look. `theme` is null for a new one. */
export function ThemeEditor({ open, theme, kind, onClose }: { open: boolean; theme: ThemeRow | null; kind?: string; onClose: () => void }) {
  const op = useOp();
  const [apply, setApply] = useState(true);
  const { toast } = useToast();
  const importing = useImporting();
  const [form, setForm] = useState<Form>(() => fromTheme(undefined, ""));
  const [error, setError] = useState("");
  const canvas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    void op.loadMedia();
    const base = theme ?? op.themes.find((t) => t.is_default);
    setForm({ ...fromTheme(base, theme?.name ?? "", kind), kind: theme?.kind ?? kind ?? "song" });
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, theme]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((now) => ({ ...now, [key]: value }));

  const content = useMemo(() => {
    const item = op.mediaItems.find((m) => m.id === form.media_id);
    const usable = item && item.kind === form.background_type;
    return {
      theme: {
        ...form,
        transition: "none",
        text_size: Math.max(20, Math.min(form.text_size || 100, 300)),
        background_type: (usable ? form.background_type : "color") as "color" | "image" | "video",
        media: usable ? item : null,
        position: form.position as "top" | "center" | "bottom",
        align: form.align as "left" | "center" | "right",
      },
      lines: SAMPLES[form.kind] ?? SAMPLES.song,
      footer: form.show_footer ? "Song title · Author" : "",
      settings: op.settings ?? {},
    };
  }, [form, op.mediaItems, op.settings]);

  const box = form.text_box ?? USUAL;

  /** Drag the box to move the words, or a handle to make it larger or smaller. */
  const drag = (event: PointerEvent, mode: string) => {
    event.preventDefault();
    event.stopPropagation();
    const holder = (event.currentTarget as HTMLElement).closest(".ed-box") as HTMLElement;
    holder.setPointerCapture(event.pointerId);
    const area = canvas.current!.getBoundingClientRect();
    const start = box;
    const [fromX, fromY] = [event.clientX, event.clientY];
    const move = (e: globalThis.PointerEvent) => {
      const dx = ((e.clientX - fromX) / area.width) * 100;
      const dy = ((e.clientY - fromY) / area.height) * 100;
      let { x, y, w, h } = start;
      if (mode === "move") {
        x = Math.max(0, Math.min(100 - w, x + dx));
        y = Math.max(0, Math.min(100 - h, y + dy));
      } else {
        if (mode.includes("e")) w = Math.min(100 - x, w + dx);
        if (mode.includes("s")) h = Math.min(100 - y, h + dy);
        if (mode.includes("w")) {
          const nx = Math.max(0, Math.min(x + w - LEAST, x + dx));
          w += x - nx;
          x = nx;
        }
        if (mode.includes("n")) {
          const ny = Math.max(0, Math.min(y + h - LEAST, y + dy));
          h += y - ny;
          y = ny;
        }
        w = Math.max(LEAST, w);
        h = Math.max(LEAST, h);
      }
      const round = (n: number) => Math.round(n * 10) / 10;
      setForm((now) => ({ ...now, text_box: { x: round(x), y: round(y), w: round(w), h: round(h) } }));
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

  const made = useRef<string | null>(null); // the id of a new theme once Apply has saved it

  /** Saves the theme; with `leave`, closes the editor too (OK), otherwise it stays open (Apply). */
  const save = async (leave: boolean) => {
    const { name, ...data } = form;
    const body = { name: name.trim(), data: { ...data, media_id: data.media_id || null } };
    try {
      const type = data.background_type;
      if (type !== "color" && !op.mediaItems.some((m) => m.id === data.media_id && m.kind === type)) {
        throw new Error(`Choose a ${type === "image" ? "picture" : "video"} first.`);
      }
      const id = theme?.id ?? made.current;
      if (id) await api("PUT", `/themes/${id}`, body);
      else made.current = (await api<{ id: string }>("POST", "/themes", body)).id;
      if (theme && apply) {
        await op.loadThemes();
        await op.loadSetlists();
        op.bumpSongs();
      }
      setError("");
      if (leave) onClose();
      toast("Theme saved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  const upload = () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/*,video/mp4,video/webm";
    picker.addEventListener("change", async () => {
      const [item] = await importing.uploadMedia([...(picker.files ?? [])]);
      if (!item) return;
      setForm((now) => ({ ...now, media_id: item.id, background_type: item.kind }));
    });
    picker.click();
  };

  return (
    <Dialog id="theme-editor" open={open} onClose={onClose}>
      <form id="theme-form" onSubmit={(event) => { event.preventDefault(); void save(true); }}>
        <h2 id="theme-heading">{theme ? "Edit theme" : "New theme"}</h2>
        <div className="theme-layout">
          <div className="grid">
            <label htmlFor="th-name">Name</label>
            <input id="th-name" type="text" maxLength={60} required value={form.name} onChange={(e) => set("name", e.target.value)} />
            <label htmlFor="th-kind">Used for</label>
            <select id="th-kind" value={form.kind} onChange={(e) => set("kind", e.target.value)}>
              <option value="song">Songs</option>
              <option value="scripture">Scripture</option>
              <option value="presentation">Presentations</option>
            </select>
            <label htmlFor="th-font">Font</label>
            <select id="th-font" value={form.font} onChange={(e) => set("font", e.target.value)}>
              {FONTS.map((f) => <option key={f}>{f}</option>)}
            </select>
            <label htmlFor="th-size">Text size</label>
            <input id="th-size" type="number" min={20} max={300} required value={form.text_size} onChange={(e) => set("text_size", Number(e.target.value))} />
            <span>Style</span>
            <div className="bar">
              <label><input type="checkbox" checked={form.bold} onChange={(e) => set("bold", e.target.checked)} /> Bold</label>
              <label><input type="checkbox" checked={form.italic} onChange={(e) => set("italic", e.target.checked)} /> Italic</label>
              <label><input type="checkbox" checked={form.uppercase} onChange={(e) => set("uppercase", e.target.checked)} /> CAPITALS</label>
              <label><input type="checkbox" checked={form.shadow} onChange={(e) => set("shadow", e.target.checked)} /> Shadow</label>
            </div>
            <label htmlFor="th-color">Text colour</label>
            <input id="th-color" type="color" value={form.text_color} onChange={(e) => set("text_color", e.target.value)} />
            <label htmlFor="th-outline">Outline</label>
            <input id="th-outline" type="range" min={0} max={8} value={form.outline} onChange={(e) => set("outline", Number(e.target.value))} />
            <label htmlFor="th-align">Alignment</label>
            <div className="bar">
              <select id="th-align" value={form.align} onChange={(e) => set("align", e.target.value)}>
                <option value="left">Left</option>
                <option value="center">Centre</option>
                <option value="right">Right</option>
              </select>
              <select aria-label="Position" value={form.position} onChange={(e) => set("position", e.target.value)}>
                <option value="top">Top</option>
                <option value="middle">Middle</option>
                <option value="bottom">Bottom</option>
              </select>
            </div>
            <label htmlFor="th-bg">Background</label>
            <select id="th-bg" value={form.background_type} onChange={(e) => set("background_type", e.target.value)}>
              <option value="color">Colour</option>
              <option value="image">Picture</option>
              <option value="video">Video</option>
            </select>
            <span>Colours</span>
            <div className="bar">
              <input type="color" title="Top colour" value={form.background_color} onChange={(e) => set("background_color", e.target.value)} />
              <input type="color" title="Bottom colour" value={form.background_color2} onChange={(e) => set("background_color2", e.target.value)} />
              <span className="help">top and bottom</span>
            </div>
            <label htmlFor="th-media">Picture / video</label>
            <div className="bar">
              <select
                id="th-media"
                value={op.mediaItems.some((m) => m.id === form.media_id) ? form.media_id : ""}
                onChange={(e) => {
                  // Choosing a picture or video also switches the background to it.
                  const item = op.mediaItems.find((m) => m.id === e.target.value);
                  setForm((now) => ({ ...now, media_id: e.target.value, background_type: item?.kind ?? "color" }));
                }}
              >
                <option value="">None</option>
                {op.mediaItems.map((m) => (
                  <option key={m.id} value={m.id}>{`${m.kind === "video" ? "Video" : "Picture"}: ${m.name}`}</option>
                ))}
              </select>
              <button id="th-upload" type="button" onClick={upload}>Choose file…</button>
            </div>
            <label htmlFor="th-dim">Darken background</label>
            <input id="th-dim" type="range" min={0} max={90} value={form.dim} onChange={(e) => set("dim", Number(e.target.value))} />
            <label htmlFor="th-transition">Slide change</label>
            <select id="th-transition" value={form.transition} onChange={(e) => set("transition", e.target.value)}>
              <option value="fade">Fade</option>
              <option value="none">Cut</option>
            </select>
            <span>Title and author</span>
            <label><input type="checkbox" checked={form.show_footer} onChange={(e) => set("show_footer", e.target.checked)} /> Show on the first slide</label>
          </div>
          <div>
            <div id="theme-sample" className="monitor" ref={canvas}>
              <SlideView content={content} video="play" className="h-full w-full" />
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
            <p className="help">Drag the box to move the words. Drag its corners to change its size.</p>
            <button type="button" disabled={!form.text_box} onClick={() => set("text_box", null)}>Put the words back in the usual place</button>
          </div>
        </div>
        <p id="theme-error" className="error" role="alert">{error}</p>
        <div className="bar">
          {theme && (
            <label>
              <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} /> Apply changes to items in schedule
            </label>
          )}
          <span className="spacer" />
          <button type="button" onClick={() => void save(false)}>Apply</button>
          <button type="submit" className="primary">OK</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
