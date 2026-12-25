import { useEffect, useRef, useState } from "react";
import { dragProps, useDropZone } from "./dnd";
import { Icon, kindIcon } from "./icons";
import { useImporting } from "./importing";
import { useMediaActions } from "./mediaActions";
import { useMenu } from "./Menu";
import { EmptyState } from "./SlideRows";
import { useOp } from "./store";
import type { MediaItem } from "./types";

const KINDS = [
  ["", "All", "swatches"],
  ["video", "Videos", "film"],
  ["image", "Images", "image"],
] as const;

type Sort = { by: "title" | "file"; desc: boolean } | null;

const extension = (item: MediaItem) => item.url.split("?")[0].match(/\.[A-Za-z0-9]+$/)?.[0] ?? "";
const fileName = (item: MediaItem) => `${item.name}${extension(item)}`;

/** The Media tab: pictures and videos for the screen, backgrounds and the logo. */
export function MediaTab() {
  const op = useOp();
  const actions = useMediaActions();
  const importing = useImporting();
  const { openMenu, openMenuAt } = useMenu();
  const [kind, setKind] = useState<string>("");
  const [busy, setBusy] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>(() => {
    try {
      return JSON.parse(localStorage.getItem("nnwom-media-sort") ?? "null") as Sort;
    } catch {
      return null;
    }
  });
  const sortBy = (by: "title" | "file") => {
    const next: Sort = sort?.by === by ? { by, desc: !sort.desc } : { by, desc: false };
    setSort(next);
    localStorage.setItem("nnwom-media-sort", JSON.stringify(next));
  };
  const search = useRef<HTMLInputElement>(null);

  // The Find shortcut (Ctrl+K) lands here when the Media tab is open.
  useEffect(() => {
    op.focusSearch.current = () => {
      search.current?.focus();
      search.current?.select();
    };
  }, [op.focusSearch]);

  const upload = async (files: File[]) => {
    setBusy(`Adding ${files.length} ${files.length === 1 ? "file" : "files"}…`);
    await importing.uploadMedia(files);
    setBusy("");
  };
  const zone = useDropZone({ files: ["Add media", (files) => void upload(files)] });
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = op.mediaItems.filter(
    (item) => (!kind || item.kind === kind) && words.every((word) => item.name.toLowerCase().includes(word)),
  );
  const shown = sort
    ? [...found].sort((a, b) => {
        const [x, y] = sort.by === "title" ? [a.name, b.name] : [fileName(a), fileName(b)];
        return (sort.desc ? -1 : 1) * x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
      })
    : found;

  return (
    <div id="tab-media" className="tab">
      <aside className="tree" id="media-kinds">
        <div className="searchbox">
          <span id="media-search-icon" aria-hidden><Icon name="search" /></span>
          <input
            id="media-search"
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setQuery("")}
            placeholder="Search media"
            title="Search pictures and videos by name (Ctrl+K)"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <h3>Media</h3>
        {KINDS.map(([value, label, icon]) => (
          <button key={value} type="button" className={kind === value ? "active" : ""} onClick={() => setKind(value)}>
            <Icon name={icon} />{label}
          </button>
        ))}
      </aside>
      <div className="content">
        <div id="media-head" role="row">
          {([["title", "Title"], ["file", "File Name"]] as const).map(([by, label]) => (
            <button
              key={by}
              type="button"
              role="columnheader"
              aria-sort={sort?.by === by ? (sort.desc ? "descending" : "ascending") : "none"}
              title={`Sort by ${label.toLowerCase()}, A to Z or Z to A`}
              onClick={() => sortBy(by)}
            >
              <span>{label}</span>
              {sort?.by === by && <i className={`caret ${sort.desc ? "down" : "up"}`} aria-hidden />}
            </button>
          ))}
        </div>
        <div id="media-grid" className={`gallery ${zone.className}`} data-drop={zone["data-drop"]} onDragOver={zone.onDragOver} onDragLeave={zone.onDragLeave} onDrop={zone.onDrop}>
          {!shown.length && <EmptyState icon="image" words={query.trim() ? "No match" : "Drop pictures or videos here"} />}
          {shown.map((item) => (
            <div
              key={item.id}
              className={op.media?.id === item.id ? "tile media chosen" : "tile media"}
              data-id={item.id}
              title={item.name}
              onClick={() => op.previewMedia(item)}
              onDoubleClick={() => actions.showNow(item)}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu(event.clientX, event.clientY, actions.menu(item));
              }}
              {...dragProps({ media: item.id }, item.name)}
            >
              <div className="picture">
                {item.kind === "video" ? (
                  <video src={`${item.url}#t=0.5`} preload="metadata" muted />
                ) : (
                  <img src={item.url} alt="" draggable={false} />
                )}
              </div>
              <div className="caption">
                <Icon name={kindIcon(item.kind)} />
                <span className="name">{item.name}</span>
                <button
                  type="button"
                  className="more"
                  data-menu=""
                  title="Options"
                  aria-label={`Options for ${item.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    openMenuAt(event.currentTarget, actions.menu(item));
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                >
                  <Icon name="more" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="library-footer">
          <button id="media-add" type="button" className="compact" title="Add pictures (JPG, PNG, WebP, GIF) or videos (MP4, WebM)" aria-label="Add media"
            onClick={() => document.getElementById("media-file")?.click()}>
            <Icon name="plus" />
          </button>
          <span id="media-status" role="status">{busy || `${shown.length} ${shown.length === 1 ? "item" : "items"}`}</span>
        </div>
        <input
          id="media-file"
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            void upload(files);
          }}
        />
      </div>
    </div>
  );
}
