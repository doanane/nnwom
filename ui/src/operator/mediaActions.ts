import { useMemo } from "react";
import { api } from "./api";
import type { MenuItem } from "./Menu";
import { useOp } from "./store";
import { useToast } from "./Toast";
import type { MediaItem, Song, ThemeRow } from "./types";

/** A theme's settings without the extras the server adds. */
function themeData(theme: Record<string, unknown>) {
  const { id: _id, name: _name, media: _media, is_default: _default, is_scripture: _scripture, ...data } = theme;
  return data;
}

const withBackground = (theme: Record<string, unknown>, item: MediaItem) => ({
  ...themeData(theme),
  background_type: item.kind,
  media_id: item.id,
});

/** What can be done with a picture or video: show it, schedule it, make it a background. */
export function useMediaActions() {
  const op = useOp();
  const { toast, attempt } = useToast();

  return useMemo(() => {
    const showNow = (item: MediaItem) => {
      op.previewMedia(item);
      void op.liveCommand("media", { media_id: item.id });
    };

    /** Give one song this background. */
    const setBackground = (item: MediaItem, songId: string | null = op.lastSong.current) => {
      if (!songId) {
        toast("Choose a song first.", true);
        return;
      }
      return attempt(async () => {
        const song = await api<Song>("GET", `/songs/${songId}`);
        // A theme per background, made once and reused for other songs.
        const name = `Background: ${item.name}`.slice(0, 60);
        let theme = op.themes.find((t) => t.name === name && (t as ThemeRow & { media_id?: string }).media_id === item.id);
        theme ??= await api<ThemeRow>("POST", "/themes", {
          name,
          data: { ...withBackground(song.theme as unknown as Record<string, unknown>, item), dim: 25 },
        });
        await api("PATCH", `/songs/${songId}/style`, { theme_id: theme.id });
        await op.previewSong(songId);
        toast(`New background for “${song.title}”.`);
      });
    };

    const forAllSongs = (item: MediaItem) =>
      attempt(async () => {
        const usual = op.themes.find((t) => t.is_default);
        if (!usual) return;
        await api("PUT", `/themes/${usual.id}`, {
          name: usual.name,
          data: withBackground(usual as unknown as Record<string, unknown>, item),
        });
        toast(`Background of the “${usual.name}” theme changed.`);
      });

    const useAsLogo = (item: MediaItem) =>
      attempt(async () => {
        await api("PATCH", "/settings", { logo_media: item.id });
        toast("Logo set. Press G to show it.");
      });

    const remove = (item: MediaItem) => {
      if (!confirm(`Delete “${item.name}”?`)) return;
      void attempt(async () => {
        await api("DELETE", `/media/${item.id}`);
        if (op.media?.id === item.id) op.showSong(null);
        await op.loadMedia();
      });
    };

    const menu = (item: MediaItem): MenuItem[] => [
      { label: "Show on screen", icon: "send", action: () => showNow(item) },
      { label: "Add to schedule", icon: "queue", action: () => void op.schedule([{ media_id: item.id }]) },
      { label: "Background for this song", icon: "music", disabled: !op.lastSong.current, action: () => void setBackground(item) },
      { label: "Background for all songs", icon: "swatches", action: () => void forAllSongs(item) },
      ...(item.kind === "image" ? [{ label: "Use as logo", icon: "star", action: () => void useAsLogo(item) } as MenuItem] : []),
      { label: "Delete", icon: "trash", action: () => remove(item) },
    ];

    return { showNow, setBackground, menu, find: (id: string) => op.mediaItems.find((m) => m.id === id) };
  }, [op, toast, attempt]);
}
