import { useEffect, useMemo, useRef } from "react";
import { SlideView } from "../slide/SlideView";
import type { Content } from "../slide/types";
import { Icon } from "./icons";
import { EmptyState, SlideRows } from "./SlideRows";
import { useDropZone } from "./dnd";
import { useDropActions } from "./dropActions";
import { LiveType } from "./LiveType";
import { useOp } from "./store";
import { useViewSize, ViewSizeButton } from "./viewSize";
import { PanelMax, useLayout } from "./Workspace";

function Tool({ icon, title, onClick, label }: { icon: string; title: string; onClick: (event: React.MouseEvent<HTMLButtonElement>) => void; label?: string }) {
  return (
    <button type="button" className={label ? "" : "compact"} title={title} aria-label={title} onClick={onClick}>
      <Icon name={icon} />
      {label && <span className="label">{label}</span>}
    </button>
  );
}

/** Lines per slide, text size, look and theme for this song, and the buttons for a picture. */
function PreviewTools({ onEdit }: { onEdit: (songId: string) => void }) {
  const op = useOp();
  const { song, media, themes } = op;

  if (media) {
    return (
      <div id="preview-tools">
        <div className="tool-line">
          <Tool icon="queue" title="Add to schedule" label="Schedule" onClick={() => void op.schedule([{ media_id: media.id }])} />
        </div>
      </div>
    );
  }
  if (!song) return <div id="preview-tools" />;

  const look = (changes: Record<string, unknown>) => op.styleSong({ look: { ...(song.look ?? {}), ...changes } });
  const textSize = song.text_size ?? song.theme.text_size;
  const resize = (step: number) => op.styleSong({ text_size: Math.max(20, Math.min(300, textSize + step)) });
  const usual = themes.find((t) => t.is_default);
  const reset = (title: string, changes: Record<string, unknown>, hidden: boolean) => (
    <button type="button" className="compact" title={title} aria-label={title} hidden={hidden} onClick={() => op.styleSong(changes)}>
      <Icon name="undo" />
    </button>
  );

  return (
    <div id="preview-tools">
      <div className="tool-line" id="tool-lines">
        <span>Lines</span>
        <div className="segmented">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={n === song.lines_used ? "chosen" : ""}
              title={`${n} lines on each slide`}
              onClick={() => op.styleSong({ lines_per_slide: n })}
            >
              {n}
            </button>
          ))}
        </div>
        {reset("Use the usual number of lines", { lines_per_slide: null }, !song.lines_per_slide)}
      </div>
      <div className="tool-line" id="tool-size">
        <span>Size</span>
        <div className="segmented">
          <Tool icon="minus" title="Smaller text" onClick={() => resize(-10)} />
          <b id="size-value">{textSize}</b>
          <Tool icon="plus" title="Larger text" onClick={() => resize(10)} />
        </div>
        {reset("Use the theme's size", { text_size: null }, !song.text_size)}
      </div>
      <div className="tool-line" id="tool-look">
        <span>Text</span>
        <label className="swatch" title="Text colour">
          <input type="color" aria-label="Text colour" value={song.theme.text_color ?? "#ffffff"} onChange={(event) => look({ text_color: event.target.value })} />
        </label>
        <div className="segmented">
          <button type="button" title="Bold" className={song.theme.bold ? "chosen" : ""} onClick={() => look({ bold: !song.theme.bold })}><b>B</b></button>
          <button type="button" title="Italic" className={song.theme.italic ? "chosen" : ""} onClick={() => look({ italic: !song.theme.italic })}><i>I</i></button>
        </div>
        <div className="segmented" id="look-align">
          {([["left", "Align left"], ["center", "Centre"], ["right", "Align right"]] as const).map(([value, title]) => (
            <button key={value} type="button" title={title} className={(song.theme.align ?? "center") === value ? "chosen" : ""} onClick={() => look({ align: value })}>☰</button>
          ))}
        </div>
        {reset("Use the theme's look", { look: null }, !Object.keys(song.look ?? {}).length)}
      </div>
      <div className="tool-line">
        <span>Theme</span>
        <select
          id="tool-theme"
          aria-label="Theme for this song"
          value={song.theme_id ?? ""}
          onChange={(event) => {
            event.target.blur();
            op.styleSong({ theme_id: event.target.value || null });
          }}
        >
          <option value="">{`Default (${usual?.name ?? "…"})`}</option>
          {themes.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>
      <div className="tool-line">
        <Tool icon="edit" title="Edit the words" label="Edit" onClick={() => onEdit(song.id)} />
        <Tool icon="queue" title="Add to schedule" label="Schedule" onClick={() => void op.schedule([{ song_id: song.id }])} />
      </div>
    </div>
  );
}

/** The Preview panel: what is being prepared. Nothing here is on the projector until it is sent to Live. */
export function Preview({ onEdit }: { onEdit: (songId: string) => void }) {
  const op = useOp();
  const { song, media, selected } = op;
  const size = useViewSize("preview");
  const folded = useLayout().isFolded("preview");
  const list = useRef<HTMLDivElement>(null);
  const drops = useDropActions();
  const zone = useDropZone({
    item: ["Preview", drops.previewItem],
    song: ["Preview", drops.previewSong],
    media: ["Preview", drops.previewMediaId],
    theme: ["Use this theme", drops.theme],
    online: ["Preview", drops.previewOnline],
    files: ["Add and preview", (files) => void drops.files(files)],
  });
  const monitorZone = useDropZone({ media: ["Background", drops.background], theme: ["Use theme", drops.theme] });

  // A new song starts at the top.
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [song?.id, media?.id]);

  const content = useMemo<Content>(() => {
    const settings = op.settings ?? {};
    if (media) {
      return { theme: op.live?.theme, lines: [], media: { ...media, paused: true, muted: true, loop: false, at: 0 }, settings };
    }
    const slide = song?.slides[selected];
    const footer =
      slide && selected === 0 && song?.theme.show_footer
        ? [song.title, song.artist, song.credit].filter(Boolean).join(" · ")
        : "";
    return {
      theme: song?.theme ?? op.live?.theme,
      lines: slide?.lines ?? [],
      decor: slide?.decor,
      footer,
      textSize: song?.text_size,
      settings,
    };
  }, [media, song, selected, op.settings, op.live?.theme]);

  return (
    <section id="preview-panel" className={`panel ${zone.className}${folded ? " folded" : ""}`} aria-label="Preview" data-drop={zone["data-drop"]} onDragOver={zone.onDragOver} onDragLeave={zone.onDragLeave} onDrop={zone.onDrop}>
      <header>
        <span className="panel-name">Preview</span>
        <strong id="preview-title">{media?.name ?? song?.title ?? ""}</strong>
        <PanelMax which="preview" />
        <ViewSizeButton which="preview" />
      </header>
      <LiveType />
      <div id="preview" ref={list} className={`slides view-${size}`}>
        {media ? (
          <div className="media-card">
            {media.kind === "video" ? (
              <video src={media.url} controls preload="metadata" muted />
            ) : (
              <img src={media.url} alt="" draggable={false} />
            )}
          </div>
        ) : !song ? (
          <EmptyState icon="music" words="Choose or drag a song" />
        ) : (
          <>
            {song.temporary && (
              <div className="bar unsaved">
                Not saved yet
                <span className="spacer" />
                <button type="button" className="primary" onClick={() => void op.saveSong(song.id)}>
                  <Icon name="save" />
                  Save
                </button>
              </div>
            )}
            {song.unknown_order.length > 0 && <p className="warning">{`Order has unknown codes: ${song.unknown_order.join(", ")}`}</p>}
            {song.slides.length ? (
              <SlideRows
                slides={song.slides}
                title="Double-click to show"
                selected={selected}
                onClick={op.setSelected}
                onDoubleClick={(index) => op.goLive(index)}
              />
            ) : (
              <EmptyState icon="music" words="This song has no lyrics" />
            )}
          </>
        )}
      </div>
      <div className="output">
        <div className="output-head">Preview Output</div>
        <div className="monitor-row">
          <div id="preview-monitor" className={`monitor ${monitorZone.className}`} data-drop={monitorZone["data-drop"]} onDragOver={monitorZone.onDragOver} onDragLeave={monitorZone.onDragLeave} onDrop={monitorZone.onDrop}>
            <SlideView content={content} video="still" className="h-full w-full" />
          </div>
          <PreviewTools onEdit={onEdit} />
        </div>
      </div>
    </section>
  );
}
