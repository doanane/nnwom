import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { useImporting } from "./importing";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { SlideView } from "../slide/SlideView";
import type { ThemeRow } from "./types";

const SAMPLE = ["Yɛda wo ase, Awurade", "Great is Your faithfulness"];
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
  };
}

/** The theme editor: how the words and the background look. `theme` is null for a new one. */
export function ThemeEditor({ open, theme, kind, onClose }: { open: boolean; theme: ThemeRow | null; kind?: string; onClose: () => void }) {
  const op = useOp();
  const { toast } = useToast();
  const importing = useImporting();
  const [form, setForm] = useState<Form>(() => fromTheme(undefined, ""));
  const [error, setError] = useState("");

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
      lines: SAMPLE,
      footer: form.show_footer ? "Song title · Author" : "",
      settings: op.settings ?? {},
    };
  }, [form, op.mediaItems, op.settings]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { name, ...data } = form;
    const body = { name: name.trim(), data: { ...data, media_id: data.media_id || null } };
    try {
      const type = data.background_type;
      if (type !== "color" && !op.mediaItems.some((m) => m.id === data.media_id && m.kind === type)) {
        throw new Error(`Choose a ${type === "image" ? "picture" : "video"} first.`);
      }
      if (theme) await api("PUT", `/themes/${theme.id}`, body);
      else await api("POST", "/themes", body);
      onClose();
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
      <form id="theme-form" onSubmit={save}>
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
            <div id="theme-sample" className="monitor">
              <SlideView content={content} video="play" className="h-full w-full" />
            </div>
          </div>
        </div>
        <p id="theme-error" className="error" role="alert">{error}</p>
        <div className="bar">
          <span className="spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary">Save theme</button>
        </div>
      </form>
    </Dialog>
  );
}
