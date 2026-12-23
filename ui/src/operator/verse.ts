import { useMemo } from "react";
import { api } from "./api";
import { useOp } from "./store";
import { useToast } from "./Toast";

/** A place in a Bible: "John 3" and which of its verses (all when none). */
export type VerseRef = { q: string; version: string; first?: number; last?: number };
type Made = { id: string; title: string; slides: number };

/** Put a Bible passage on the screen, in Preview, or in the schedule. */
export function useVerses() {
  const op = useOp();
  const { attempt } = useToast();
  return useMemo(() => {
    const make = async (ref: VerseRef) => (await attempt(() => api<Made>("POST", "/bible/present", ref))) ?? null;
    return {
      make,
      show: async (ref: VerseRef) => {
        const made = await make(ref);
        if (!made) return;
        await op.previewSong(made.id, 0);
        await op.liveCommand("goto", { song_id: made.id, slide_index: 0 });
      },
      preview: async (ref: VerseRef) => {
        const made = await make(ref);
        if (made) await op.previewSong(made.id, 0);
      },
      /** What a double-click does, as with songs: shown in Preview and added to the schedule. */
      open: async (ref: VerseRef) => {
        const made = await make(ref);
        if (!made) return;
        await op.previewSong(made.id, 0);
        await op.schedule([{ song_id: made.id }]);
      },
      schedule: async (ref: VerseRef, at: number | null = null) => {
        const made = await make(ref);
        if (made) await op.schedule([{ song_id: made.id }], at);
      },
    };
  }, [op, attempt]);
}
