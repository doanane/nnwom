import { useMemo, useState } from "react";
import { api } from "./api";
import { dragProps } from "./dnd";
import { Icon } from "./icons";
import { useMenu, type MenuItem } from "./Menu";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { SlideView } from "../slide/SlideView";
import type { ThemeRow } from "./types";

const SAMPLE = ["Yɛda wo ase, Awurade", "Great is Your faithfulness"];

function ThemePicture({ theme }: { theme: ThemeRow }) {
  const op = useOp();
  const content = useMemo(
    () => ({ theme: { ...theme, transition: "none" }, lines: SAMPLE, settings: op.settings ?? {} }),
    [theme, op.settings],
  );
  return <SlideView content={content} video="still" className="h-full w-full" />;
}

/** The Themes tab. Editing a theme opens the editor. */
export function ThemesTab({ onEdit }: { onEdit: (theme: ThemeRow | null) => void }) {
  const op = useOp();
  const { attempt, toast } = useToast();
  const { openMenu, openMenuAt } = useMenu();
  const [order, setOrder] = useState(() => localStorage.getItem("nnwom-theme-order") || "made");
  const shown = useMemo(
    () => (order === "name" ? [...op.themes].sort((a, b) => a.name.localeCompare(b.name)) : order === "newest" ? [...op.themes].reverse() : op.themes),
    [op.themes, order],
  );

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
    { label: "Use for this song", icon: "check", action: () => useForSong(theme) },
    { label: "Use for scripture", icon: "book", checked: theme.is_scripture, action: () => void attempt(() => api("POST", `/themes/${theme.id}/scripture`)) },
    { label: "Make default", icon: "star", disabled: theme.is_default, action: () => void attempt(() => api("POST", `/themes/${theme.id}/default`)) },
    { label: "Edit", icon: "edit", action: () => onEdit(theme) },
    { label: "Delete", icon: "trash", disabled: theme.is_default, action: () => remove(theme) },
  ];

  return (
    <div id="tab-themes" className="tab">
      <aside className="tree">
        <h3>Themes</h3>
        <button type="button" className="active"><Icon name="swatches" />All themes</button>
      </aside>
      <div className="content">
        <div id="theme-grid" className="gallery">
          {shown.map((theme) => (
            <div
              key={theme.id}
              className={(op.song?.theme as { id?: string } | undefined)?.id === theme.id ? "tile chosen" : "tile"}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu(event.clientX, event.clientY, menu(theme));
              }}
              {...dragProps({ theme: theme.id }, theme.name)}
            >
              <button type="button" className="picture" title="Use for this song" onClick={() => useForSong(theme)}>
                <ThemePicture theme={theme} />
              </button>
              <div className="caption">
                <span className="name">{theme.name}</span>
                {theme.is_default && <span className="badge">Default</span>}
                {theme.is_scripture && <span className="badge">Scripture</span>}
                <button type="button" className="more" data-menu="" title="Options" aria-label={`Options for ${theme.name}`}
                  onClick={(event) => openMenuAt(event.currentTarget, menu(theme))}>
                  <Icon name="more" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="library-footer">
          <button id="theme-new" type="button" className="compact" title="New theme" aria-label="New theme" onClick={() => onEdit(null)}>
            <Icon name="plus" />
          </button>
          <span className="spacer" />
          <select aria-label="Sort themes" value={order} onChange={(e) => { setOrder(e.target.value); localStorage.setItem("nnwom-theme-order", e.target.value); }}>
            <option value="made">Order made</option>
            <option value="newest">Newest first</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>
    </div>
  );
}
