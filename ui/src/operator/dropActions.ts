import { useMemo } from "react";
import { api } from "./api";
import { useAudio } from "./audio";
import { useImporting } from "./importing";
import { useMediaActions } from "./mediaActions";
import { useOp } from "./store";
import { useToast } from "./Toast";
import type { MediaItem, SetlistItem } from "./types";

const asMedia = (item: SetlistItem): MediaItem => ({ id: item.media_id!, name: item.title, kind: item.kind as "image" | "video", url: item.url! });

/** What happens when something is dropped on Preview or Live. */
export function useDropActions() {
  const op = useOp();
  const audio = useAudio();
  const importing = useImporting();
  const media = useMediaActions();
  const { toast, attempt } = useToast();

  return useMemo(() => {
    const item = (id: string) => op.setlist?.items.find((i) => i.id === id);
    const findMedia = (id: string) => op.mediaItems.find((m) => m.id === id);
    const previewMediaId = (id: string) => {
      const found = findMedia(id);
      if (found) op.previewMedia(found);
    };
    const showSong = (id: string) => {
      void op.previewSong(id, 0);
      void op.liveCommand("goto", { song_id: id, slide_index: 0 });
    };
    return {
      previewItem: (id: string) => {
        const found = item(id);
        if (!found) return;
        if (found.kind === "song") void op.previewSong(found.song_id!);
        else op.previewMedia(asMedia(found));
      },
      showItem: (id: string) => {
        const found = item(id);
        if (!found) return;
        if (found.kind === "song") showSong(found.song_id!);
        else {
          op.previewMedia(asMedia(found));
          void op.liveCommand("media", { media_id: found.media_id });
        }
      },
      previewSong: (id: string) => void op.previewSong(id),
      showSong,
      previewMediaId,
      showMediaId: (id: string) =>
        void attempt(async () => {
          previewMediaId(id);
          await api("POST", "/live", { action: "media", media_id: id });
        }),
      previewOnline: (key: string) => void audio.finder.useKey(key, {}),
      showOnline: (key: string) => void audio.finder.useKey(key, { show: true }),
      files: async (files: File[]) => {
        const [first] = await importing.addFiles(files);
        if (first?.song_id) void op.previewSong(first.song_id);
        else if (first?.media_id) previewMediaId(first.media_id);
      },
      /** A picture or video dropped on the small screen becomes the background. */
      background: (id: string) => {
        const found = findMedia(id);
        if (!found) return;
        if (!op.song) op.previewMedia(found);
        else void media.setBackground(found, op.song.id);
      },
      theme: (id: string) => {
        const song = op.song;
        const theme = op.themes.find((t) => t.id === id);
        if (!song || !theme) return toast("Choose a song first.", true);
        void attempt(async () => {
          op.showSong(await api("PATCH", `/songs/${song.id}/style`, { theme_id: theme.is_default ? null : theme.id }));
          toast(`“${theme.name}” applied.`);
        });
      },
    };
  }, [op, audio, importing, media, toast, attempt]);
}
