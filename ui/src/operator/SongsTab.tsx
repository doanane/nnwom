import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { api } from "./api";
import { dragProps, useDropZone } from "./dnd";
import { Icon } from "./icons";
import { useImporting } from "./importing";
import { useMenu, type MenuItem } from "./Menu";
import { shareSongs } from "./shareSongs";
import { useOp } from "./store";
import { useToast } from "./Toast";
import type { Song } from "./types";

const DEBOUNCE_MS = 80;
const BROWSE_LIMIT = 400;
const FIELDS = [
  ["any", "Any field"],
  ["title", "Title"],
  ["author", "Author"],
  ["copyright", "Copyright"],
  ["words", "Words"],
] as const;
type Field = (typeof FIELDS)[number][0];

type Row = {
  id: string;
  title: string;
  artist?: string;
  credit?: string;
  status?: string;
  in_title?: boolean;
  highlights?: [number, number][];
  section_label?: string;
  line?: string;
  song_id?: string;
};

/** The text that matched, with the matching part highlighted. */
function Highlighted({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const letters = Array.from(text); // the server counts characters this way
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], i) => {
    parts.push(letters.slice(at, start).join(""));
    parts.push(<mark key={i}>{letters.slice(start, end).join("")}</mark>);
    at = end;
  });
  parts.push(letters.slice(at).join(""));
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>);
}

/** The moment the "Added" filter starts from, as the database writes times. */
function sinceTime(choice: string, day: string) {
  let start: Date | null = null;
  if (choice === "today") {
    start = new Date();
    start.setHours(0, 0, 0, 0);
  } else if (choice === "date") {
    start = day ? new Date(`${day}T00:00:00`) : null;
  } else if (choice) {
    start = new Date(Date.now() - Number(choice) * 86_400_000);
  }
  return start ? start.toISOString() : "";
}

/** The Songs tab: search as you type, or browse the whole library. */
export function SongsTab({ onEdit, onNew, onSearchOnline, onSyncSong, onAddRecording }: {
  onEdit: (songId: string) => void;
  onNew: () => void;
  onSearchOnline: (query: string) => void;
  onSyncSong: (songId: string) => void;
  onAddRecording: (songId: string) => void;
}) {
  const op = useOp();
  const { toast, attempt } = useToast();
  const { openMenu, openMenuAt } = useMenu();
  const importing = useImporting();
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState(0);
  const [chosen, setChosen] = useState<Set<string>>(new Set()); // picked with Ctrl or Shift, to share together
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [shownQuery, setShownQuery] = useState<string | null>(null); // the query `rows` answers
  const [field, setField] = useState<Field>("any");
  const [added, setAdded] = useState("");
  const [addedDate, setAddedDate] = useState("");
  const [since, setSince] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const table = useRef<HTMLTableSectionElement>(null);
  const rowsRef = useRef<Row[]>([]);
  rowsRef.current = rows;
  const selectedRef = useRef(0);
  selectedRef.current = selected;

  const refresh = useCallback(
    async (keepSelection = false) => {
      const asked = query.trim();
      const number = ++request.current;
      const start = sinceTime(added, addedDate);
      const recent = start ? `since=${encodeURIComponent(start)}` : "";
      const browse = [draftsOnly && "status=draft", recent].filter(Boolean).join("&");
      const found = await attempt(async () => {
        if (!asked) return api<Row[]>("GET", `/songs${browse ? `?${browse}` : ""}`);
        const hits = await api<Row[]>("GET", `/search?q=${encodeURIComponent(asked)}&field=${field}&limit=${BROWSE_LIMIT}`);
        if (!start) return hits;
        const addedIds = new Set((await api<Row[]>("GET", `/songs?${recent}`)).map((song) => song.id));
        return hits.filter((hit) => addedIds.has(hit.song_id ?? hit.id));
      });
      if (!found || number !== request.current) return; // a newer search is on its way
      const previousId = rowsRef.current[selectedRef.current]?.id;
      let next = found.map((row) => ({ ...row, id: row.song_id ?? row.id }));
      if (asked && draftsOnly) next = next.filter((row) => row.status === "draft");
      const kept = keepSelection ? next.findIndex((row) => row.id === previousId) : -1;
      setRows(next);
      setShownQuery(asked);
      setSince(start);
      setSelected(Math.max(kept, 0));
      setChosen((now) => new Set([...now].filter((id) => next.some((row) => row.id === id))));
    },
    [attempt, query, added, addedDate, draftsOnly, field],
  );

  // Search as you type; other changes search at once.
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (op.libraryVersion) void refresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op.libraryVersion]);

  useEffect(() => {
    op.focusSearch.current = () => {
      search.current?.focus();
      search.current?.select();
    };
  }, [op.focusSearch]);

  useEffect(() => {
    table.current?.querySelectorAll("tr.song")[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected, rows]);

  const move = (index: number) => setSelected(Math.max(0, Math.min(index, rows.length - 1)));

  const choose = async (previewOnly: boolean) => {
    const row = rows[selected];
    if (!row) {
      // Nothing saved matches, so Enter looks on the internet.
      if (query.trim() && !previewOnly) onSearchOnline(query.trim());
      return;
    }
    void op.previewSong(row.id, previewOnly ? null : 0);
    if (!previewOnly) {
      search.current?.blur(); // the slide keys work straight away
      void op.liveCommand("goto", { song_id: row.id, slide_index: 0 });
    }
  };

  const download = (song: Song & { text: string }) => {
    const name = song.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "song";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([song.text], { type: "text/plain" }));
    link.download = `${name}.txt`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const remove = (row: Row) => {
    if (!confirm(`Delete “${row.title}”? This cannot be undone.`)) return;
    void attempt(async () => {
      await api("DELETE", `/songs/${row.id}`);
      if (op.song?.id === row.id) op.showSong(null);
      toast("Song deleted.");
      void refresh();
    });
  };

  const songMenu = (): MenuItem[] => {
    const row = rows[selected];
    const none = !row;
    const withSong = (action: (song: Song & { text: string }) => void) => () =>
      void attempt(async () => action(await api<Song & { text: string }>("GET", `/songs/${row.id}`)));
    return [
      { label: "Show on screen", icon: "send", action: () => void choose(false) },
      { label: "Add to schedule", icon: "queue", action: () => void op.schedule([{ song_id: row.id }]) },
      { label: "Edit", icon: "edit", action: () => onEdit(row.id) },
      { label: "Sync with a recording…", icon: "music", action: () => onSyncSong(row.id) },
      { label: "Teach Listen this recording…", icon: "mic", action: () => onAddRecording(row.id) },
      { label: "Export as text file", icon: "upload", action: withSong(download) },
      { label: "Delete", icon: "trash", action: () => remove(row) },
    ]
      .map((item) => ({ ...item, disabled: none }))
      .concat([
        {
          label: chosen.size > 1 ? `Share ${chosen.size} songs as a file…` : "Share as a song file…",
          icon: "upload",
          disabled: none,
          action: () => share(chosen.size > 1 ? [...chosen] : [row.id]),
        },
        {
          label: "Select all songs",
          icon: "queue",
          disabled: !rows.length,
          action: () => setChosen(new Set(rows.map((r) => r.id))),
        },
      ]);
  };

  const share = (ids: string[]) =>
    void attempt(async () => {
      const count = await shareSongs(ids);
      if (count) toast(`Saved ${count} ${count === 1 ? "song" : "songs"}. Send the file; opening it adds them.`);
    });

  const addMenu = (): MenuItem[] => [
    { label: "New song", icon: "plus", action: onNew },
    { label: "Import files", icon: "import", action: () => document.getElementById("import-file")?.click() },
    { label: "Search online", icon: "globe", action: () => onSearchOnline(query.trim()) },
  ];

  const fieldMenu = (): MenuItem[] =>
    FIELDS.map(([value, label]) => ({
      label,
      checked: value === field,
      action: () => {
        setField(value);
        search.current?.focus();
      },
    }));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(selected + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (event.ctrlKey && query.trim()) onSearchOnline(query.trim());
      else void choose(event.shiftKey);
    } else if (event.key === "Escape") {
      event.preventDefault(); // keep the typed words
      search.current?.blur();
    }
  };

  const onRowClick = (event: MouseEvent, row: Row, index: number) => {
    if (event.ctrlKey || event.metaKey) {
      setChosen((now) => {
        const next = new Set(now);
        if (!next.size) next.add(rows[selected]?.id);
        if (next.has(row.id)) next.delete(row.id);
        else next.add(row.id);
        return next;
      });
      setSelected(index);
      return;
    }
    if (event.shiftKey) {
      const [from, to] = [Math.min(selected, index), Math.max(selected, index)];
      setChosen(new Set(rows.slice(from, to + 1).map((r) => r.id)));
      return;
    }
    setChosen(new Set());
    setSelected(index);
    void op.previewSong(row.id);
  };

  // Files can be dragged in from the laptop.
  const zone = useDropZone({
    files: [
      "Import",
      async (files) => {
        const [first] = await importing.addFiles(files);
        if (first?.song_id) void op.previewSong(first.song_id);
      },
    ],
  });

  const total = rows.length;
  const word = shownQuery ? (total === 1 ? "match" : "matches") : total === 1 ? "song" : "songs";
  const label = FIELDS.find(([value]) => value === field)![1];
  const emptyMessage = shownQuery ? "No match" : since ? "No songs added in that time" : draftsOnly ? "No drafts" : "No songs yet";

  return (
    <div id="tab-songs" className="tab">
      <aside className="tree">
        <div className="searchbox">
          <button type="button" id="search-field" data-menu="" title={`Search in: ${label}`} aria-haspopup="true"
            className={field !== "any" ? "narrowed" : ""}
            onClick={(event) => openMenuAt(event.currentTarget, fieldMenu())}>
            <Icon name="search" />
            <Icon name="down" />
          </button>
          <input
            id="search"
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={field === "any" ? "Search any field" : `Search ${label.toLowerCase()}`}
            title="Search titles, singers and lyrics (Ctrl+K)"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <h3>Songs</h3>
        <button type="button" id="show-all" className={!draftsOnly ? "active" : ""} onClick={() => setDraftsOnly(false)}>
          <Icon name="music" />All songs
        </button>
        <button type="button" id="show-drafts" className={draftsOnly ? "active" : ""} onClick={() => setDraftsOnly(true)}>
          <Icon name="edit" />Drafts
        </button>
      </aside>
      <div id="library" className={zone.className} data-drop={zone["data-drop"]} onDragOver={zone.onDragOver} onDragLeave={zone.onDragLeave} onDrop={zone.onDrop}>
        <div id="table-wrap">
          <table id="songs-table">
            <thead>
              <tr><th>Title</th><th>Author</th><th>Copyright</th></tr>
            </thead>
            <tbody id="results" ref={table}>
              {!total && (
                <tr><td className="full" colSpan={3}>{emptyMessage}</td></tr>
              )}
              {rows.slice(0, BROWSE_LIMIT).map((row, index) => (
                <tr
                  key={row.id}
                  className={`song${index === selected || chosen.has(row.id) ? " selected" : ""}`}
                  onClick={(event) => onRowClick(event, row, index)}
                  // As in EasyWorship: a double-click puts the song in the schedule.
                  onDoubleClick={() => {
                    setChosen(new Set());
                    void op.previewSong(row.id);
                    void op.schedule([{ song_id: row.id }]);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    if (!chosen.has(row.id)) setChosen(new Set());
                    setSelected(index);
                    // The menu acts on the row under the pointer.
                    openMenu(event.clientX, event.clientY, songMenuFor(row));
                  }}
                  {...dragProps({ song: row.id }, row.title)}
                >
                  <td>
                    <div className="name">
                      <Icon name="music" />
                      <span>{row.in_title ? <Highlighted text={row.title} ranges={row.highlights ?? []} /> : row.title}</span>
                      {row.status === "draft" && <span className="badge">Draft</span>}
                    </div>
                    {shownQuery && !row.in_title && row.line !== undefined && (
                      <div className="match">
                        {row.section_label}: <Highlighted text={row.line} ranges={row.highlights ?? []} />
                      </div>
                    )}
                  </td>
                  <td>{row.artist ?? ""}</td>
                  <td>{row.credit ?? ""}</td>
                </tr>
              ))}
              {shownQuery && (
                <tr className="action" onClick={() => onSearchOnline(shownQuery)}>
                  <td className="full" colSpan={3}>{`Search online for “${shownQuery}”`}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="library-footer">
          <button id="add-menu" type="button" className="compact" title="Add songs" aria-label="Add songs" data-menu=""
            onClick={(event) => openMenuAt(event.currentTarget, addMenu())}>
            <Icon name="plus" />
          </button>
          <button id="gear-menu" type="button" className="compact" title="Options for the chosen song" aria-label="Options for the chosen song" data-menu=""
            onClick={(event) => openMenuAt(event.currentTarget, songMenu())}>
            <Icon name="more" />
          </button>
          <span id="results-count">{`${total} ${word}`}</span>
          <select id="added-filter" title="Show the songs added in…" aria-label="Date added" value={added} onChange={(event) => setAdded(event.target.value)}>
            <option value="">Added: any time</option>
            <option value="today">Added today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 3 months</option>
            <option value="date">Since a date…</option>
          </select>
          <input id="added-date" type="date" aria-label="Added since" hidden={added !== "date"} value={addedDate} onChange={(event) => setAddedDate(event.target.value)} />
          <button id="select-all" type="button" title="Choose every song shown"
            onClick={() => {
              const ids = new Set(rows.slice(0, BROWSE_LIMIT).map((row) => row.id));
              setChosen(ids);
              toast(`${ids.size} ${ids.size === 1 ? "song" : "songs"} chosen.`);
            }}>
            Select all
          </button>
          {/* Send what is chosen, or everything shown when nothing is chosen. */}
          <button id="send-songs" type="button" title="Save the chosen songs as one file for another church"
            onClick={() => {
              const ids = chosen.size ? [...chosen] : rows.slice(0, BROWSE_LIMIT).map((row) => row.id);
              if (ids.length) share(ids);
              else toast("There are no songs to send.", true);
            }}>
            Send…
          </button>
        </div>
      </div>
    </div>
  );

  // The menu for a right-clicked row (the selection has not updated yet).
  function songMenuFor(row: Row): MenuItem[] {
    const withSong = (action: (song: Song & { text: string }) => void) => () =>
      void attempt(async () => action(await api<Song & { text: string }>("GET", `/songs/${row.id}`)));
    return [
      { label: "Show on screen", icon: "send", action: () => { void op.previewSong(row.id, 0); void op.liveCommand("goto", { song_id: row.id, slide_index: 0 }); } },
      { label: "Add to schedule", icon: "queue", action: () => void op.schedule([{ song_id: row.id }]) },
      { label: "Edit", icon: "edit", action: () => onEdit(row.id) },
      { label: "Sync with a recording…", icon: "music", action: () => onSyncSong(row.id) },
      { label: "Teach Listen this recording…", icon: "mic", action: () => onAddRecording(row.id) },
      { label: "Export as text file", icon: "upload", action: withSong(download) },
      { label: "Delete", icon: "trash", action: () => remove(row) },
      {
        label: chosen.size > 1 ? `Share ${chosen.size} songs as a file…` : "Share as a song file…",
        icon: "upload",
        action: () => share(chosen.size > 1 && chosen.has(row.id) ? [...chosen] : [row.id]),
      },
      { label: "Select all songs", icon: "queue", disabled: !rows.length, action: () => setChosen(new Set(rows.map((r) => r.id))) },
    ];
  }
}
