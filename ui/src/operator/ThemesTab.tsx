import { useMemo, useState } from "react";
import { api } from "./api";
import { dragProps } from "./dnd";
import { BibleBadge, Icon } from "./icons";
import { useMenu, type MenuItem } from "./Menu";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { SlideView } from "../slide/SlideView";
import type { ThemeRow } from "./types";

const SAMPLES = {
  song: ["Yɛda wo ase, Awurade", "Great is Your faithfulness"],
  scripture: ["For God so loved the world, that he gave his only begotten Son", "John 3:16 (KJV)"],
  presentation: ["Welcome", "Sunday Service"],
};
type Kind = keyof typeof SAMPLES;
type Sort = { by: "made" | "title" | "date"; desc: boolean };

const KINDS: { id: Kind; label: string }[] = [
  { id: "song", label: "Song" },
  { id: "scripture", label: "Scripture" },
  { id: "presentation", label: "Presentation" },
];

const kindOf = (theme: ThemeRow): Kind => theme.kind ?? "song";
const isDefault = (theme: ThemeRow) => (kindOf(theme) === "scripture" ? theme.is_scripture : kindOf(theme) === "presentation" ? theme.is_presentation : theme.is_default);
const when = (stamp?: string) => (stamp ? new Date(stamp).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

function ThemePicture({ theme }: { theme: ThemeRow }) {
  const op = useOp();
  const content = useMemo(
    () => ({ theme: { ...theme, transition: "none" }, lines: SAMPLES[kindOf(theme)], settings: op.settings ?? {} }),
    [theme, op.settings],
  );
  return <SlideView content={content} video="still" className="h-full w-full" />;
}

function KindIcon({ kind }: { kind: Kind }) {
  return kind === "scripture" ? <BibleBadge size={18} /> : <Icon name={kind === "song" ? "music" : "screen"} />;
}

/** The Themes tab, as in EasyWorship: a list of Song, Scripture and Presentation themes. */
export function ThemesTab({ onEdit }: { onEdit: (theme: ThemeRow | null, kind?: string) => void }) {
  const op = useOp();
  const { attempt, toast } = useToast();
  const { openMenu, openMenuAt } = useMenu();
  const [kind, setKind] = useState<Kind>(() => (localStorage.getItem("nnwom-theme-kind") as Kind) || "song");
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<Sort>(() => {
    try {
      return JSON.parse(localStorage.getItem("nnwom-theme-sort") ?? "") as Sort;
    } catch {
      return { by: "made", desc: false };
    }
  });
  const shown = useMemo(() => {
    const needle = find.trim().toLowerCase();
    const list = op.themes.filter((t) => kindOf(t) === kind && (!needle || t.name.toLowerCase().includes(needle)));
    if (sort.by === "title") list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort.by === "date") list.sort((a, b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""));
    return sort.desc ? list.reverse() : list;
  }, [op.themes, kind, find, sort]);

  const chooseKind = (next: Kind) => {
    localStorage.setItem("nnwom-theme-kind", next);
    setKind(next);
  };
  const sortBy = (by: Sort["by"]) => {
    const next = sort.by === by ? { by, desc: !sort.desc } : { by, desc: false };
    localStorage.setItem("nnwom-theme-sort", JSON.stringify(next));
    setSort(next);
  };

  const useForSong = (theme: ThemeRow) => {
    const song = op.song;
    if (!song) {
      toast("Choose a song first.", true);
      return;
    }
    void attempt(async () => {
      const theme_id = theme.is_default ? null : theme.id;
      op.showSong(await api("PATCH", `/songs/${song.id}/style`, { theme_id }));
      toast(`“${theme.name}” applied.`);
    });
  };

  const remove = (theme: ThemeRow) => {
    if (!confirm(`Delete the theme “${theme.name}”?`)) return;
    void attempt(() => api("DELETE", `/themes/${theme.id}`));
  };

  const menu = (theme: ThemeRow): MenuItem[] => [
    ...(kindOf(theme) === "song" ? [{ label: "Use for this song", icon: "check", action: () => useForSong(theme) } as MenuItem] : []),
    { label: kindOf(theme) === "song" ? "Make default" : `Make the ${kindOf(theme)} theme`, icon: "star", disabled: isDefault(theme), action: () => void attempt(() => api("POST", `/themes/${theme.id}/default`)) },
    { separator: true },
    { label: "Edit", icon: "edit", action: () => onEdit(theme) },
    { label: "Delete", icon: "trash", disabled: theme.is_default, action: () => remove(theme) },
  ];

  const column = (by: Sort["by"], label: string) => (
    <span
      className={`sortable${sort.by === by ? ` sorted ${sort.desc ? "down" : "up"}` : ""}`}
      role="columnheader"
      aria-sort={sort.by === by ? (sort.desc ? "descending" : "ascending") : "none"}
      onClick={() => sortBy(by)}
    >
      {label}
    </span>
  );

  return (
    <div id="tab-themes" className="tab">
      <aside className="tree">
        <div className="verse-box">
          <Icon name="search" />
          <input type="search" placeholder="Search Any Field" aria-label="Search themes" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
        </div>
        <h3>Themes</h3>
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={kind === k.id ? "active" : ""} onClick={() => chooseKind(k.id)}>
            <KindIcon kind={k.id} />
            {k.label}
          </button>
        ))}
      </aside>
      <div className="content">
        <div className="theme-head" role="row">
          {column("title", "Title")}
          {column("date", "Modified Date")}
        </div>
        <div id="theme-grid" className="gallery">
          {!shown.length && <p className="note">{find ? "No theme has that name." : `No ${kind} themes yet. Press + to make one.`}</p>}
          {shown.map((theme) => (
            <div
              key={theme.id}
              className={(op.song?.theme as { id?: string } | undefined)?.id === theme.id ? "tile chosen" : "tile"}
              title={`Modified ${when(theme.updated_at)}`}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu(event.clientX, event.clientY, menu(theme));
              }}
              onDoubleClick={() => onEdit(theme)}
              {...dragProps({ theme: theme.id }, theme.name)}
            >
              <button type="button" className="picture" title={kindOf(theme) === "song" ? "Use for this song" : "Double-click to edit"} onClick={() => kindOf(theme) === "song" && useForSong(theme)}>
                <ThemePicture theme={theme} />
              </button>
              <div className="caption">
                <span className="name">{theme.name}</span>
                {isDefault(theme) && <span className="badge">Default</span>}
                <button type="button" className="more" data-menu="" title="Options" aria-label={`Options for ${theme.name}`}
                  onClick={(event) => openMenuAt(event.currentTarget, menu(theme))}>
                  <Icon name="more" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="library-footer">
          <button id="theme-new" type="button" className="compact" title={`New ${kind} theme`} aria-label="New theme" onClick={() => onEdit(null, kind)}>
            <Icon name="plus" />
          </button>
          <span className="count">{shown.length} {shown.length === 1 ? "theme" : "themes"}</span>
        </div>
      </div>
    </div>
  );
}
