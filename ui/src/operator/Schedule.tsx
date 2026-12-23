import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { api } from "./api";
import { dragProps, useDropZone } from "./dnd";
import { Icon, kindIcon } from "./icons";
import { useMediaActions } from "./mediaActions";
import { useMenu, type MenuItem } from "./Menu";
import { EmptyState } from "./SlideRows";
import { useSongDetails } from "./songCache";
import { Thumb } from "./Thumb";
import { useToast } from "./Toast";
import { today, useOp } from "./store";
import { useVerses, type VerseRef } from "./verse";
import { setViewSize, SIZES, useViewSize, ViewSizeButton } from "./viewSize";
import { PanelMax, useLayout } from "./Workspace";
import type { SetlistItem } from "./types";

const KINDS: Record<string, string> = { song: "Song", image: "Picture", video: "Video" };
const kindName = (item: SetlistItem) =>
  item.status === "draft" ? "Draft song" : item.song_kind === "message" ? "Presentation" : KINDS[item.kind];

const asMedia = (item: SetlistItem) => ({
  id: item.media_id!,
  kind: item.kind as "image" | "video",
  name: item.title,
  url: item.url!,
});

/** The small picture of a schedule row, with its kind in the corner. */
function Shot({ item }: { item: SetlistItem }) {
  const op = useOp();
  const song = useSongDetails(item.song_id, op.songsVersion);
  return (
    <div className="shot">
      {item.kind === "image" && <img src={item.url} alt="" draggable={false} />}
      {item.kind === "video" && (
        <Thumb theme={{ background_type: "video", media: { url: item.url! } }} settings={op.settings} />
      )}
      {item.song_id && song && (
        <Thumb theme={song.theme} lines={song.slides[0]?.lines} decor={song.slides[0]?.decor} settings={op.settings} />
      )}
      <span className="kind">
        <Icon name={kindIcon(item.kind)} />
      </span>
    </div>
  );
}

function SubSlides({ item }: { item: SetlistItem }) {
  const op = useOp();
  const song = useSongDetails(item.song_id, op.songsVersion);
  if (!song) return null;
  return (
    <li className="sub-slides">
      <ol>
        {song.slides.map((slide) => {
          const isLive = !op.live?.media && op.live?.song_id === song.id && op.live.slide_index === slide.index;
          return (
            <li key={slide.index}>
              <button
                type="button"
                className={`sub-slide${isLive ? " live" : ""}`}
                onClick={() => void op.previewSong(song.id, slide.index)}
                onDoubleClick={() => {
                  void op.previewSong(song.id, slide.index);
                  void op.liveCommand("goto", { song_id: song.id, slide_index: slide.index });
                }}
              >
                <div className="shot">
                  <Thumb theme={song.theme} lines={slide.lines} decor={slide.decor} settings={op.settings} />
                </div>
                <span className="first">{slide.lines[0] ?? ""}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </li>
  );
}

/** The Schedule: the songs, pictures and videos for one service, in order. */
export function Schedule({ onNew, onOpenEditor, onOpenMessageEditor }: {
  onNew: () => Promise<boolean>;
  onOpenEditor: (songId: string) => void;
  onOpenMessageEditor: (songId: string) => void;
}) {
  const op = useOp();
  const { openMenu } = useMenu();
  const { attempt, toast } = useToast();
  const media = useMediaActions();
  const verses = useVerses();
  const { setlist } = op;
  const [opened, setOpened] = useState<Set<string>>(new Set());
  // With this on, dragging something over the schedule opens every song so it can be dropped between its slides.
  const [autoOpen, setAutoOpen] = useState(() => localStorage.getItem("nnwom-schedule-autoexpand") === "1");
  const openedForDrag = useRef(false);
  const [marked, setMarked] = useState<{ id: string; at: "before" | "after" | "on" } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const size = useViewSize("schedule");
  const folded = useLayout().isFolded("schedule");

  const open = useCallback(
    (item: SetlistItem) => {
      if (item.kind === "song") void op.previewSong(item.song_id!);
      else op.previewMedia(asMedia(item));
    },
    [op],
  );
  const show = useCallback(
    (item: SetlistItem) => {
      if (item.kind === "song") {
        void op.previewSong(item.song_id!, 0);
        void op.liveCommand("goto", { song_id: item.song_id, slide_index: 0 });
      } else {
        op.previewMedia(asMedia(item));
        void op.liveCommand("media", { media_id: item.media_id });
      }
    },
    [op],
  );

  const rename = (item: SetlistItem, key: "title" | "note", question: string, usual?: string) => {
    const answer = prompt(question, usual ?? "");
    if (answer === null) return;
    void op.changeSetlist("PATCH", `/setlist-items/${item.id}`, { [key]: answer });
  };

  const openTab = (name: string) => window.dispatchEvent(new CustomEvent("nnwom-tab", { detail: name }));

  const moveBy = (item: SetlistItem, step: number) => {
    const ids = setlist!.items.map((i) => i.id);
    const from = ids.indexOf(item.id);
    const to = from + step;
    if (to < 0 || to >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(to, 0, item.id);
    void op.changeSetlist("PUT", `/setlists/${setlist!.id}/order`, { item_ids: ids });
  };

  const menuFor = (item: SetlistItem): MenuItem[] => {
    const all = setlist!.items;
    const at = all.findIndex((i) => i.id === item.id);
    const songs = all.filter((i) => i.song_id);
    return [
      {
        label: "Add Item",
        icon: "plus",
        action: () => {},
        children: [
          { label: "Song…", action: () => openTab("songs") },
          { label: "Picture or Video…", action: () => openTab("media") },
          { label: "Bible Passage…", action: () => openTab("bible") },
          { label: "Presentation…", action: () => openTab("messages") },
        ],
      },
      { separator: true },
      { label: "Show on screen", icon: "send", action: () => show(item) },
      { label: "Show in Preview", icon: "screen", action: () => open(item) },
      { separator: true },
      {
        label: item.song_kind === "message" ? "Edit Presentation…" : "Edit Item…",
        icon: "edit",
        disabled: !item.song_id,
        action: () => (item.song_kind === "message" ? onOpenMessageEditor(item.song_id!) : onOpenEditor(item.song_id!)),
      },
      { label: "Edit Title…", action: () => rename(item, "title", "Title shown in this schedule:", item.title) },
      { label: "Edit Note…", action: () => rename(item, "note", "Note for this place in the schedule:", item.note) },
      { separator: true },
      { label: "Duplicate Item", action: () => void op.schedule([item.song_id ? { song_id: item.song_id } : { media_id: item.media_id! }], at + 1) },
      { separator: true },
      { label: "Move Item Up", icon: "up", disabled: at <= 0, action: () => moveBy(item, -1) },
      { label: "Move Item Down", icon: "down", disabled: at >= all.length - 1, action: () => moveBy(item, 1) },
      { separator: true },
      {
        label: item.sung ? "Mark as not done" : "Mark as done",
        icon: "check",
        action: () => void op.changeSetlist("PATCH", `/setlist-items/${item.id}`, { sung: !item.sung }),
      },
      { label: "Remove from Schedule", icon: "trash", action: () => void op.changeSetlist("DELETE", `/setlist-items/${item.id}`) },
      { separator: true },
      { label: "Expand All Items", disabled: !songs.length, action: () => setOpened(new Set(songs.map((i) => i.id))) },
      { label: "Collapse All Items", disabled: !opened.size, action: () => setOpened(new Set()) },
      {
        label: "Auto-Expand Items When Dragging",
        checked: autoOpen,
        action: () => {
          localStorage.setItem("nnwom-schedule-autoexpand", autoOpen ? "0" : "1");
          setAutoOpen(!autoOpen);
        },
      },
      { separator: true },
      {
        label: "Check Schedule for changes",
        action: () => void op.loadSetlists().then(() => toast("The schedule is up to date.")),
      },
      { label: "Refresh Thumbnails", action: op.bumpSongs },
      {
        label: "View",
        action: () => {},
        children: SIZES.map(([name, label]) => ({ label, checked: size === name, action: () => setViewSize("schedule", name) })),
      },
    ];
  };

  // ---- dropping onto the schedule

  /** The row under the pointer, and whether the drop goes after it. */
  const place = (event: DragEvent) => {
    const target = event.target as Element;
    // Over a song's slides counts as just after the song.
    const slides = target.closest?.("#setlist-items .sub-slides");
    if (slides) return { row: slides.previousElementSibling as HTMLElement | null, after: true };
    const row = target.closest?.<HTMLElement>("#setlist-items .item") ?? null;
    if (!row) return { row: null, after: false };
    const box = row.getBoundingClientRect();
    return { row, after: event.clientY > box.top + box.height / 2 };
  };

  /** Where in the list a drop would go; null means at the end. */
  const indexAt = (event: DragEvent) => {
    const { row, after } = place(event);
    if (!row || !setlist) return null;
    const at = setlist.items.findIndex((item) => item.id === row.dataset.id);
    return at + (after ? 1 : 0);
  };

  /** The song row the pointer is in the middle of, where a dropped picture becomes its background. */
  const songUnder = (event: DragEvent) => {
    const row = (event.target as Element).closest?.<HTMLElement>("#setlist-items .item");
    if (!row || !setlist) return null;
    const box = row.getBoundingClientRect();
    const middle = event.clientY > box.top + box.height * 0.25 && event.clientY < box.bottom - box.height * 0.25;
    const item = setlist.items.find((i) => i.id === row.dataset.id);
    return middle && item?.kind === "song" ? item : null;
  };

  const move = (itemId: string, index: number | null) => {
    if (!setlist) return;
    const ids = setlist.items.map((item) => item.id);
    const from = ids.indexOf(itemId);
    if (from < 0) return;
    let to = index ?? ids.length;
    if (from < to) to -= 1; // the list is shorter once the row is taken out
    if (to === from) return;
    ids.splice(from, 1);
    ids.splice(to, 0, itemId);
    void op.changeSetlist("PUT", `/setlists/${setlist.id}/order`, { item_ids: ids });
  };

  const zone = useDropZone(
    {
      item: ["Move here", (id, event) => move(id, indexAt(event))],
      song: ["Add to schedule", (id, event) => void op.schedule([{ song_id: id }], indexAt(event))],
      verse: ["Add to schedule", (ref, event) => void verses.schedule(JSON.parse(ref) as VerseRef, indexAt(event))],
      media: [
        "Add to schedule",
        (id, event) => {
          // Dropped in the middle of a song: the picture or video becomes that song's background.
          const song = songUnder(event);
          const found = media.find(id);
          if (song && found) void Promise.resolve(media.setBackground(found, song.song_id!)).then(() => op.bumpSongs());
          else void op.schedule([{ media_id: id }], indexAt(event));
        },
      ],
    },
    {
      over: (event, kind) => {
        if (autoOpen && !openedForDrag.current && setlist) {
          openedForDrag.current = true;
          setOpened(new Set(setlist.items.filter((i) => i.song_id).map((i) => i.id)));
        }
        const { row, after } = place(event);
        if (kind === "media" && songUnder(event)) setMarked({ id: row!.dataset.id!, at: "on" });
        else setMarked(row ? { id: row.dataset.id!, at: after ? "after" : "before" } : null);
      },
      leave: () => {
        openedForDrag.current = false;
        setMarked(null);
      },
    },
  );

  const sorted = setlist?.items ?? [];
  const names = useMemo(
    () => op.setlists.map((s) => ({ ...s, label: `${s.service_date === today() ? "Today" : s.service_date} · ${s.name}` })),
    [op.setlists],
  );

  useEffect(() => {
    // Slides of a song that left the schedule are no longer open.
    setOpened((now) => new Set([...now].filter((id) => setlist?.items.some((i) => i.id === id))));
  }, [setlist]);

  return (
    <section id="schedule" className={`panel ${zone.className}${folded ? " folded" : ""}`} aria-label="Schedule" data-drop={zone["data-drop"]}
      onDragOver={zone.onDragOver} onDragLeave={zone.onDragLeave} onDrop={zone.onDrop}>
      <header>
        <span className="panel-name">Schedule</span>
        <span className="spacer" />
        <ViewSizeButton which="schedule" />
        <button id="setlist-new" type="button" className="compact" title="New schedule" aria-label="New schedule"
          onClick={async () => {
            if (!(await onNew())) return;
            const name = prompt("Name of the new schedule for today:", "Church service");
            if (!name?.trim()) return;
            op.dirty.current = false;
            void attempt(() => op.createSetlist(name.trim()));
          }}>
          <Icon name="plus" />
        </button>
        <button id="setlist-delete" type="button" className="compact" title="Delete this schedule" aria-label="Delete this schedule"
          disabled={!setlist}
          onClick={() => {
            if (!setlist || !confirm(`Delete the schedule “${setlist.name}”?`)) return;
            void attempt(async () => {
              await api("DELETE", `/setlists/${setlist.id}`);
              op.clearSetlist();
              await op.loadSetlists();
            });
          }}>
          <Icon name="trash" />
        </button>
        <PanelMax which="schedule" />
      </header>
      <div className="schedule-bar">
        <select
          id="setlist-select"
          aria-label="Schedule for"
          value={setlist?.id ?? ""}
          onChange={async (event) => {
            const id = event.target.value;
            event.target.blur();
            if (!(await onNew())) return;
            op.dirty.current = false;
            if (id) void op.changeSetlist("GET", `/setlists/${id}`);
            else op.clearSetlist();
          }}
        >
          <option value="">{setlist ? "None" : "Today"}</option>
          {names.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </div>
      <ol id="setlist-items" ref={list} className={`view-${size}`}>
        {sorted.length === 0 && <EmptyState icon="queue" words="Drag songs or media here" tag="li" />}
        {sorted.flatMap((item) => {
          const media = op.live?.media;
          const isLive = media ? item.media_id === media.id : Boolean(item.song_id) && item.song_id === op.live?.song_id;
          const isShown = item.media_id ? item.media_id === op.media?.id : Boolean(item.song_id) && item.song_id === op.song?.id;
          const classes = [
            "item",
            item.sung ? "sung" : "",
            isLive ? "live" : "",
            isShown ? "shown" : "",
            marked?.id === item.id ? `drop-${marked.at}` : "",
          ];
          const carried = item.song_id ? { song: item.song_id } : { media: item.media_id! };
          const isOpen = opened.has(item.id);
          const still = (event: { stopPropagation: () => void }) => event.stopPropagation();
          const rows = [
            <li
              key={item.id}
              className={classes.filter(Boolean).join(" ")}
              data-id={item.id}
              data-song={item.song_id ?? undefined}
              data-media={item.media_id ?? undefined}
              onClick={() => open(item)}
              onDoubleClick={() => show(item)}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu(event.clientX, event.clientY, menuFor(item));
              }}
              {...dragProps({ item: item.id, ...carried }, item.title)}
            >
              {item.song_id ? (
                <button
                  type="button"
                  className="twisty"
                  title={isOpen ? "Hide the slides" : "Show the slides"}
                  aria-label={`${isOpen ? "Hide the slides" : "Show the slides"} of ${item.title}`}
                  aria-expanded={isOpen}
                  onClick={(event) => {
                    still(event);
                    setOpened((now) => {
                      const next = new Set(now);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    });
                  }}
                  onDoubleClick={still}
                >
                  <Icon name={isOpen ? "down" : "next"} />
                </button>
              ) : (
                <span className="twisty" />
              )}
              <Shot item={item} />
              <div className="about">
                <span className="name" title={item.title}>{item.title}</span>
                <span className="note" title={item.note ?? ""}>
                  {item.note ? `${kindName(item)} · ${item.note}` : kindName(item)}
                </span>
              </div>
              <button
                type="button"
                className="remove"
                title="Remove"
                aria-label={`Remove ${item.title}`}
                onClick={(event) => {
                  still(event);
                  void op.changeSetlist("DELETE", `/setlist-items/${item.id}`);
                }}
                onDoubleClick={still}
              >
                <Icon name="close" />
              </button>
              <input
                type="checkbox"
                title="Done"
                checked={item.sung}
                onClick={still}
                onDoubleClick={still}
                onChange={(event) => void op.changeSetlist("PATCH", `/setlist-items/${item.id}`, { sung: event.target.checked })}
              />
            </li>,
          ];
          if (item.song_id && isOpen) rows.push(<SubSlides key={`${item.id}-slides`} item={item} />);
          return rows;
        })}
      </ol>
    </section>
  );
}
