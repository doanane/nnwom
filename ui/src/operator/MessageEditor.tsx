import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { dragBox, HANDLES, type Guides } from "./boxEdit";
import { Dialog } from "./Dialog";
import { Icon } from "./icons";
import { useOp } from "./store";
import { Thumb } from "./Thumb";
import { useToast } from "./Toast";
import { ShapeNode } from "../slide/shapes";
import { SlideView } from "../slide/SlideView";
import type { Decor, Shape, ShapeKind, TextBox, Theme } from "../slide/types";
import type { MediaItem } from "./types";

const SHAPES: [ShapeKind, string, number, number][] = [
  ["rectangle", "Box", 30, 20],
  ["rounded", "Rounded box", 30, 20],
  ["ellipse", "Circle", 14, 25],
  ["triangle", "Triangle", 14, 25],
  ["diamond", "Diamond", 14, 25],
  ["line", "Line", 30, 1],
  ["arrow", "Arrow", 22, 14],
  ["cross", "Cross", 8, 18],
  ["star", "Star", 12, 21],
  ["heart", "Heart", 12, 21],
];
const PER_SLIDE = 5; // messages show up to five lines on a slide
const MAIN = "main"; // the slide's own words, which can be moved like a box
const USUAL_BOX = { x: 5, y: 6, w: 90, h: 88 };

type Background = { type: "color" | "image" | "video"; color?: string; color2?: string; dim?: number; media_id?: string | null; url?: string | null };
type Design = {
  text_color?: string;
  text_size?: number;
  align?: "left" | "center" | "right";
  position?: string;
  background?: Background;
  text_box?: { x: number; y: number; w: number; h: number };
  shapes: (Shape & { id: string })[];
  texts: (TextBox & { id: string })[];
};
type MSlide = { label: string; lines: string[]; design: Design };
type Message = { id: string; title: string; theme?: Theme; slides: MSlide[] };

function prepare(data: Message): Message {
  for (const item of data.slides) {
    item.design ??= { shapes: [], texts: [] };
    item.design.shapes ??= [];
    item.design.shapes.forEach((shape, n) => (shape.id ??= `s${n}`));
    item.design.texts ??= [];
    item.design.texts.forEach((text, n) => (text.id ??= `t${n}`));
    item.design.text_color ??= "#ffffff";
  }
  return data;
}

/** The look sent to the screen: pictures and videos get their address. */
function decorOf(look: Design, media: MediaItem[]): Decor {
  const back = look.background && { ...look.background };
  if (back) {
    const item = media.find((m) => m.id === back.media_id);
    back.url = item && item.kind === back.type ? item.url : null;
    if (back.type !== "color" && !back.url) back.type = "color";
  }
  return { ...look, ...(back ? { background: back } : {}) } as unknown as Decor;
}

type Typing = { id: string; left: number; top: number; width: number; height: number; value: string };

/** The presentation editor: slides for a sermon, with a background, colours and shapes on each. */
export function MessageEditor({ open, messageId, onClose }: { open: boolean; messageId: string | null; onClose: () => void }) {
  const op = useOp();
  const { toast, attempt } = useToast();
  const [message, setMessage] = useState<Message | null>(null);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [changed, setChanged] = useState(false);
  const [status, setStatus] = useState("");
  const [typing, setTyping] = useState<Typing | null>(null);
  const [saving, setSaving] = useState(false);
  const [guides, setGuides] = useState<Guides | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  // The presentation's own theme (a Bible passage keeps the scripture theme it was made with), else the default one.
  const baseTheme = useMemo(() => message?.theme ?? op.themes.find((t) => t.is_default) ?? ({} as never), [message?.theme, op.themes]);

  useEffect(() => {
    if (!open || !messageId) return;
    let cancelled = false;
    void Promise.all([attempt(() => api<Message>("GET", `/messages/${messageId}`)), attempt(() => api<MediaItem[]>("GET", "/media"))]).then(([loaded, files]) => {
      if (cancelled) return;
      if (!loaded) return onClose();
      setMedia(files ?? []);
      setMessage(prepare(loaded));
      setIndex(0);
      setChosen(null);
      setChanged(false);
      setStatus("");
      setTyping(null);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, messageId]);

  const slide = message?.slides[index];
  const design = slide?.design;

  /** Change a copy of the message, then keep it. */
  const edit = (change: (draft: Message) => void) => {
    setMessage((now) => {
      if (!now) return now;
      const draft = structuredClone(now);
      change(draft);
      return draft;
    });
    setChanged(true);
    setStatus("Not saved");
  };
  const here = (change: (d: Design, s: MSlide) => void) => edit((m) => change(m.slides[index].design, m.slides[index]));

  const shape = design?.shapes.find((s) => s.id === chosen);
  const text = design?.texts.find((t) => t.id === chosen);
  const mainBox = design?.text_box ?? USUAL_BOX;

  const go = (n: number) => {
    if (!message) return;
    setIndex(Math.max(0, Math.min(n, message.slides.length - 1)));
    setChosen(null);
    setTyping(null);
  };

  /** Saves the presentation; with `leave`, closes the editor too (OK), otherwise it stays open (Apply). */
  const save = async (leave = false) => {
    if (saving || !message) return false;
    setSaving(true);
    try {
      const saved = prepare(await api<Message>("PUT", `/messages/${message.id}`, { title: message.title.trim() || "Presentation", slides: message.slides }));
      setMessage(saved);
      setIndex((i) => Math.min(i, saved.slides.length - 1));
      setChanged(false);
      setStatus("Saved");
      op.bumpSongs();
      void op.reloadPreview();
      if (leave) onClose();
      return true;
    } catch (failure) {
      toast(failure instanceof Error ? failure.message : "Could not save.", true);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const tryClose = () => {
    if (changed && !confirm("Close without saving your changes to this presentation?")) return;
    onClose();
  };

  const projectorSlide = (n: number) =>
    message!.slides.slice(0, n).reduce((sum, item) => sum + Math.max(1, Math.ceil(item.lines.length / PER_SLIDE)), 0);

  const exportFile = async () => {
    if (!message || !(await save())) return;
    const data = await attempt(() => api("GET", `/messages/${message.id}/export`));
    if (!data) return;
    const name = message.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "presentation";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    link.download = `${name}.nnwom-message`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  // ---- the boxes on the slide

  const begin = (event: React.PointerEvent, id: string, how: string) => {
    event.preventDefault();
    event.stopPropagation();
    setChosen(id);
    if (!design) return;
    const area = canvas.current!.getBoundingClientRect();
    const item = id === MAIN ? mainBox : (design.shapes.find((s) => s.id === id) ?? design.texts.find((t) => t.id === id));
    if (!item) return;
    const from = { x: item.x, y: item.y, w: item.w, h: item.h };
    const [startX, startY] = [event.clientX, event.clientY];
    const isText = id === MAIN || design.texts.some((t) => t.id === id);
    const grabbed = event.currentTarget as HTMLElement;
    grabbed.setPointerCapture(event.pointerId);
    const move = (at: PointerEvent) => {
      const dx = ((at.clientX - startX) / area.width) * 100;
      const dy = ((at.clientY - startY) / area.height) * 100;
      here((d) => {
        const target = id === MAIN ? (d.text_box ??= { ...USUAL_BOX }) : (d.shapes.find((s) => s.id === id) ?? d.texts.find((t) => t.id === id)!);
        const { box, guides: lines } = dragBox(from, how, dx, dy, { w: 3, h: isText ? 3 : 0.5 }, !at.altKey);
        Object.assign(target, box);
        setGuides(lines);
      });
    };
    const end = () => {
      setGuides(null);
      grabbed.removeEventListener("pointermove", move);
      grabbed.removeEventListener("pointerup", end);
    };
    grabbed.addEventListener("pointermove", move);
    grabbed.addEventListener("pointerup", end);
  };

  const typeIn = (id: string) => {
    if (!design || !slide) return;
    const item = id === MAIN ? mainBox : (design.shapes.find((s) => s.id === id) ?? design.texts.find((t) => t.id === id));
    if (!item) return;
    const area = canvas.current!.getBoundingClientRect();
    const box = canvas.current!.querySelector(`[data-id="${id}"]`)!.getBoundingClientRect();
    setTyping({
      id,
      left: box.left - area.left,
      top: box.top - area.top,
      width: Math.max(box.width, 200),
      height: Math.max(box.height, 70),
      value: id === MAIN ? slide.lines.join("\n") : (design.texts.find((t) => t.id === id)?.text ?? ""),
    });
  };

  const finishTyping = (keep: boolean, value: string) => {
    const now = typing;
    setTyping(null);
    if (!keep || !now) return;
    here((d, s) => {
      if (now.id === MAIN) s.lines = value.split("\n").map((l) => l.trim()).filter(Boolean);
      else {
        const t = d.texts.find((x) => x.id === now.id);
        if (t) t.text = value;
      }
    });
  };

  const addShape = (kind: ShapeKind) => {
    const [, , w, h] = SHAPES.find((s) => s[0] === kind)!;
    const id = `s${Date.now().toString(36)}`;
    here((d) => d.shapes.push({ id, kind, x: 50 - w / 2, y: 50 - h / 2, w, h, fill: "#ffd36b", stroke: "", stroke_width: 0, opacity: 1, rotate: 0 }));
    setChosen(id);
  };

  const addText = () => {
    const id = `t${Date.now().toString(36)}`;
    here((d) => d.texts.push({ id, text: "Double click to edit", x: 20, y: 42, w: 60, h: 16, color: d.text_color ?? "#ffffff", size: 60, align: "center", bold: true, italic: false }));
    setChosen(id);
    setTimeout(() => typeIn(id), 50);
  };

  const deleteChosen = () => {
    if (chosen === MAIN || !chosen) return; // the slide's own words stay; "Put back" resets them
    here((d) => {
      d.shapes = d.shapes.filter((s) => s.id !== chosen);
      d.texts = d.texts.filter((t) => t.id !== chosen);
    });
    setChosen(null);
  };

  const reorder = (step: number) =>
    here((d) => {
      const from = d.shapes.findIndex((s) => s.id === chosen);
      const to = from + step;
      if (from < 0 || to < 0 || to >= d.shapes.length) return;
      const [moved] = d.shapes.splice(from, 1);
      d.shapes.splice(to, 0, moved);
    });

  const newSlide = (copy: boolean) => {
    if (!message || !slide) return;
    edit((m) => {
      const from = m.slides[index];
      const look: Design = JSON.parse(JSON.stringify(from.design ?? { shapes: [], texts: [] }));
      if (!copy) {
        look.shapes = [];
        look.texts = [];
        delete look.text_box;
      }
      m.slides.splice(index + 1, 0, {
        label: copy ? `${from.label} 2` : `Slide ${m.slides.length + 1}`,
        lines: copy ? [...from.lines] : ["Type here"],
        design: look,
      });
    });
    setIndex(index + 1);
    setChosen(null);
  };

  const removeSlide = () => {
    if (!message) return;
    if (message.slides.length === 1) return toast("A presentation needs at least one slide.", true);
    edit((m) => void m.slides.splice(index, 1));
    setIndex(Math.min(index, message.slides.length - 2));
    setChosen(null);
  };

  const moveSlide = (step: number) => {
    if (!message) return;
    const to = index + step;
    if (to < 0 || to >= message.slides.length) return;
    edit((m) => {
      const [item] = m.slides.splice(index, 1);
      m.slides.splice(to, 0, item);
    });
    setIndex(to);
  };

  const setBackground = (values: Partial<Background>) => here((d) => (d.background = { type: "color", color: "#000000", ...d.background, ...values }));

  if (!message || !slide || !design) {
    return <Dialog id="message-editor" open={open} onClose={tryClose}>{open && <div className="me" />}</Dialog>;
  }
  const back = design.background ?? { type: "color" as const, color: "#000000" };
  const items = media.filter((m) => m.kind === back.type);
  const content = { theme: baseTheme, lines: slide.lines, decor: decorOf(design, media), settings: op.settings ?? {} };
  const fieldChange = (key: keyof Design) => (value: unknown) => here((d) => void ((d as unknown as Record<string, unknown>)[key] = value));
  const on = (value: boolean) => (value ? "on" : "");
  const handle = (id: string, item: { x: number; y: number; w: number; h: number }, extra: string) => (
    <div
      key={id}
      className={`handle${extra}${id === chosen ? " on" : ""}`}
      data-id={id}
      title="Drag to move. Double-click to type."
      style={{ left: `${item.x}%`, top: `${item.y}%`, width: `${item.w}%`, height: `${Math.max(item.h, 1.5)}%` }}
      onPointerDown={(e) => begin(e, id, "move")}
      onDoubleClick={() => typeIn(id)}
    >
      {HANDLES.map((name) => (
        <span key={name} className={`grip ${name}`} onPointerDown={(e) => begin(e, id, name)} />
      ))}
    </div>
  );

  return (
    <Dialog id="message-editor" open={open} onClose={tryClose}>
      <div
        className="me"
        onKeyDown={(event) => {
          const target = event.target as HTMLElement;
          const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
          if (event.ctrlKey && event.key.toLowerCase() === "s") {
            event.preventDefault();
            void save();
          } else if (!inField && chosen && ["Delete", "Backspace"].includes(event.key)) {
            event.preventDefault();
            deleteChosen();
          }
        }}
      >
        <header className="me-head">
          <input id="me-title" type="text" maxLength={200} aria-label="Title of the presentation" value={message.title} onChange={(e) => edit((m) => void (m.title = e.target.value))} />
          <span className="spacer" />
          <span id="me-status" role="status">{status}</span>
          <button
            id="me-live"
            type="button"
            title="Save and show this slide on the projector"
            onClick={async () => {
              if (await save()) void op.liveCommand("goto", { song_id: message.id, slide_index: projectorSlide(index) });
            }}
          >
            Show live
          </button>
          <button id="me-apply" type="button" disabled={!changed} title="Save and keep editing (Ctrl+S). If the presentation is on screen it updates." onClick={() => void save()}>Apply</button>
          <button id="me-ok" type="button" className="primary" title="Save and close" onClick={() => void save(true)}>OK</button>
          <button id="me-close" type="button" onClick={tryClose}>Cancel</button>
        </header>
        <aside className="me-slides">
          <ol id="me-list">
            {message.slides.map((item, n) => (
              <li key={n} className={n === index ? "on" : ""}>
                <button type="button" title={item.label} onClick={() => go(n)}>
                  <span className="number">{n + 1}</span>
                  <span className="pic"><Thumb theme={baseTheme} lines={item.lines} decor={decorOf(item.design, media)} settings={op.settings} /></span>
                  <span className="label">{item.label}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="me-bar">
            <button id="me-add" type="button" className="compact" title="Add a slide like this one" onClick={() => newSlide(false)}>Add</button>
            <button id="me-dup" type="button" className="compact" onClick={() => newSlide(true)}>Copy</button>
            <button id="me-up" type="button" className="compact" aria-label="Move up" onClick={() => moveSlide(-1)}><Icon name="up" /></button>
            <button id="me-down" type="button" className="compact" aria-label="Move down" onClick={() => moveSlide(1)}><Icon name="down" /></button>
            <button id="me-del" type="button" className="compact" aria-label="Delete slide" onClick={removeSlide}><Icon name="trash" /></button>
          </div>
        </aside>
        <div className="me-stage">
          <div id="me-canvas" className="me-canvas" ref={canvas} onPointerDown={() => setChosen(null)}>
            <div id="me-view"><SlideView content={content} video="still" className="h-full w-full" /></div>
            <div id="me-handles">
              {handle(MAIN, mainBox, " main")}
              {design.shapes.map((s) => handle(s.id, s, " shape"))}
              {design.texts.map((t) => handle(t.id, t, " text"))}
            </div>
            {guides?.v.map((at) => <i key={`v${at}`} className="ed-guide v" style={{ left: `${at}%` }} />)}
            {guides?.h.map((at) => <i key={`h${at}`} className="ed-guide h" style={{ top: `${at}%` }} />)}
            {typing && (
              <textarea
                className="me-inline"
                spellCheck
                autoFocus
                defaultValue={typing.value}
                style={{ left: typing.left, top: typing.top, width: typing.width, height: typing.height }}
                onPointerDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onFocus={(e) => e.currentTarget.select()}
                onBlur={(e) => finishTyping(true, e.currentTarget.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Escape") finishTyping(false, "");
                  else if (e.key === "Enter" && e.ctrlKey) finishTyping(true, e.currentTarget.value);
                }}
              />
            )}
          </div>
          <p className="help">Drag anything to move it. Drag any edge or corner to resize. Yellow lines show the middle and the edges; hold Alt to move freely. Double-click a text to type in it.</p>
        </div>
        <div className="me-side">
          <section>
            <h3>Slide</h3>
            <label className="stack">Name <input id="me-label" type="text" maxLength={60} value={slide.label} onChange={(e) => here((_, s) => void (s.label = e.target.value))} /></label>
            <label className="stack">Words
              <textarea id="me-lines" rows={5} spellCheck value={slide.lines.join("\n")} onChange={(e) => here((_, s) => void (s.lines = e.target.value.split("\n").map((l) => l.trim()).filter(Boolean)))} />
            </label>
            <div className="me-row">
              <label>Colour <input id="me-text-color" type="color" value={design.text_color ?? "#ffffff"} onChange={(e) => fieldChange("text_color")(e.target.value)} /></label>
              <label>Size <input id="me-text-size" type="range" min={40} max={220} step={5} value={design.text_size ?? 100} onChange={(e) => fieldChange("text_size")(Number(e.target.value))} /></label>
            </div>
            <div className="me-row" id="me-align">
              {(["left", "center", "right"] as const).map((a) => (
                <button key={a} type="button" className={on((design.align ?? "center") === a)} onClick={() => fieldChange("align")(a)}>{a === "center" ? "Centre" : a[0].toUpperCase() + a.slice(1)}</button>
              ))}
            </div>
            <div className="me-row" id="me-position">
              {([["top", "Top"], ["center", "Middle"], ["bottom", "Bottom"]] as const).map(([p, label]) => (
                <button key={p} type="button" className={on((design.position ?? "center") === p)} onClick={() => fieldChange("position")(p)}>{label}</button>
              ))}
            </div>
          </section>
          <section>
            <h3>Background</h3>
            <div className="me-row">
              <select id="me-bg-type" aria-label="Background kind" value={back.type} onChange={(e) => setBackground({ type: e.target.value as Background["type"] })}>
                <option value="color">Colour</option>
                <option value="image">Picture</option>
                <option value="video">Video</option>
              </select>
              <input id="me-bg-color" type="color" aria-label="Colour" value={back.color ?? "#000000"} onChange={(e) => setBackground({ color: e.target.value })} />
              <input id="me-bg-color2" type="color" aria-label="Second colour" title="Second colour (a soft gradient)" value={back.color2 ?? back.color ?? "#000000"} onChange={(e) => setBackground({ color2: e.target.value })} />
            </div>
            <div id="me-media" className="me-media" hidden={back.type === "color"}>
              {items.length ? (
                items.map((item) => (
                  <button key={item.id} type="button" className={item.id === back.media_id ? "pick on" : "pick"} title={item.name} onClick={() => setBackground({ media_id: item.id })}>
                    {item.kind === "image" ? <img src={item.url} alt={item.name} draggable={false} /> : <video src={`${item.url}#t=0.5`} muted preload="metadata" />}
                  </button>
                ))
              ) : (
                <p className="help">Add pictures or videos in the Media tab first.</p>
              )}
            </div>
            <label className="stack" id="me-dim-row" hidden={back.type === "color"}>Darken the picture <input id="me-bg-dim" type="range" min={0} max={90} step={5} value={back.dim ?? 30} onChange={(e) => setBackground({ dim: Number(e.target.value) })} /></label>
            <button
              id="me-bg-all"
              type="button"
              className="compact"
              onClick={() => {
                if (!design.background) return;
                const copy = design.background;
                edit((m) => m.slides.forEach((s) => void (s.design.background = { ...copy })));
                toast("Every slide has this background now.");
              }}
            >
              Use this background on every slide
            </button>
          </section>
          <section>
            <h3>Text and shapes</h3>
            <div className="me-row">
              <button id="me-add-text" type="button" className="compact" title="Add a box of words you can place anywhere" onClick={addText}>Add text box</button>
            </div>
            <div id="me-main-tools" className="me-row" hidden={chosen !== MAIN}>
              <span className="help">The slide&apos;s own words. Drag to place them.</span>
              <button id="me-main-reset" type="button" className="compact" onClick={() => here((d) => void delete d.text_box)}>Put back in the middle</button>
            </div>
            <div id="me-text-tools" className="me-row" hidden={!text}>
              <label>Colour <input id="me-tx-color" type="color" value={text?.color ?? "#ffffff"} onChange={(e) => here((d) => void (d.texts.find((t) => t.id === chosen)!.color = e.target.value))} /></label>
              <label>Size <input id="me-tx-size" type="range" min={20} max={240} step={5} value={text?.size ?? 60} onChange={(e) => here((d) => void (d.texts.find((t) => t.id === chosen)!.size = Number(e.target.value)))} /></label>
              <button id="me-tx-bold" type="button" className={`compact ${on(text?.bold !== false)}`} aria-label="Bold" onClick={() => here((d) => { const t = d.texts.find((x) => x.id === chosen)!; t.bold = t.bold === false; })}><b>B</b></button>
              <button id="me-tx-italic" type="button" className={`compact ${on(Boolean(text?.italic))}`} aria-label="Italic" onClick={() => here((d) => { const t = d.texts.find((x) => x.id === chosen)!; t.italic = !t.italic; })}><i>I</i></button>
              <span id="me-tx-align" className="me-row">
                {(["left", "center", "right"] as const).map((a) => (
                  <button key={a} type="button" className={`compact ${on(text?.align === a)}`} onClick={() => here((d) => void (d.texts.find((t) => t.id === chosen)!.align = a))}>{a === "center" ? "Centre" : a[0].toUpperCase() + a.slice(1)}</button>
                ))}
              </span>
              <button id="me-tx-del" type="button" className="compact" onClick={deleteChosen}>Delete text</button>
            </div>
            <div id="me-shapes" className="me-shapes">
              {SHAPES.map(([kind, name]) => (
                <button key={kind} type="button" className="shape" title={name} aria-label={name} onClick={() => addShape(kind)}>
                  <svg viewBox="0 0 100 100">
                    <ShapeNode shape={{ kind, x: 8, y: kind === "line" ? 50 : 8, w: 84, h: kind === "line" ? 0 : 84, fill: "#cfd6e4", stroke: "", stroke_width: 0, opacity: 1, rotate: 0 }} />
                  </svg>
                </button>
              ))}
            </div>
            <div id="me-shape-tools" className="me-row" hidden={!shape}>
              <label>Fill <input id="me-sh-fill" type="color" value={shape?.fill || "#ffffff"} onChange={(e) => here((d) => void (d.shapes.find((s) => s.id === chosen)!.fill = e.target.value))} /></label>
              <label>Outline <input id="me-sh-stroke" type="color" value={shape?.stroke || "#ffffff"} onChange={(e) => here((d) => void (d.shapes.find((s) => s.id === chosen)!.stroke = e.target.value))} /></label>
              <label>Width <input id="me-sh-width" type="range" min={0} max={20} step={1} value={shape?.stroke_width ?? 0} onChange={(e) => here((d) => void (d.shapes.find((s) => s.id === chosen)!.stroke_width = Number(e.target.value)))} /></label>
              <label>See-through <input id="me-sh-opacity" type="range" min={10} max={100} step={5} value={Math.round((shape?.opacity ?? 1) * 100)} onChange={(e) => here((d) => void (d.shapes.find((s) => s.id === chosen)!.opacity = Number(e.target.value) / 100))} /></label>
              <label>Turn <input id="me-sh-rotate" type="range" min={-180} max={180} step={5} value={shape?.rotate ?? 0} onChange={(e) => here((d) => void (d.shapes.find((s) => s.id === chosen)!.rotate = Number(e.target.value)))} /></label>
              <button id="me-sh-front" type="button" className="compact" onClick={() => reorder(1)}>Bring forward</button>
              <button id="me-sh-back" type="button" className="compact" onClick={() => reorder(-1)}>Send back</button>
              <button id="me-sh-del" type="button" className="compact" onClick={deleteChosen}>Delete shape</button>
            </div>
          </section>
          <section>
            <button id="me-export" type="button" className="compact" onClick={() => void exportFile()}>Save as a file</button>
          </section>
        </div>
      </div>
    </Dialog>
  );
}
