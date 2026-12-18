import { useCallback, useMemo } from "react";
import { api } from "./api";
import { useOp } from "./store";
import { useToast } from "./Toast";
import type { MediaItem } from "./types";

// Adding files from the laptop: songs from .txt and .lrc files, pictures and videos.
const LARGEST = 100_000; // characters
const isText = (file: File) => /\.(txt|lrc|nnwomsongs)$/i.test(file.name);

/** Read a text file saved as UTF-8, UTF-16 or the old Windows encoding. */
async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decode = (encoding: string) => new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode("utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode("utf-16be");
  try {
    return decode("utf-8");
  } catch {
    return decode("windows-1252");
  }
}

type Skipped = { name: string; reason: string; id?: string };

/** The songs inside a .nnwomsongs file, as if they were separate text files. */
function unpack(text: string, skipped: Skipped[], name: string) {
  try {
    const data = JSON.parse(text) as { kind: string; songs: { name: string; text: string }[] };
    if (data.kind !== "nnwom-songs") throw new Error("not songs");
    return data.songs.map((song) => ({ name: String(song.name), text: String(song.text).slice(0, LARGEST) }));
  } catch {
    skipped.push({ name, reason: "This is not a Nnwom song file." });
    return [];
  }
}

export type NewItem = { song_id?: string; media_id?: string };

export function useImporting() {
  const op = useOp();
  const { toast, attempt } = useToast();
  const { loadMedia } = op;

  /** Upload files one by one; returns what was added. */
  const uploadMedia = useCallback(
    async (files: File[]) => {
      const added: MediaItem[] = [];
      for (const file of files) {
        toast(`Adding ${file.name}…`);
        await attempt(async () => {
          const item = await api<MediaItem>("PUT", `/media?name=${encodeURIComponent(file.name)}`, file);
          added.push(item);
          toast(`Added ${item.name}.`);
        });
      }
      await loadMedia();
      return added;
    },
    [attempt, toast, loadMedia],
  );

  /** Import .txt files. Returns the ids of their songs, new or already saved. */
  const importSongs = useCallback(
    async (list: File[]) => {
      let ids: string[] = [];
      await attempt(async () => {
        const files: { name: string; text: string }[] = [];
        const skipped: Skipped[] = [];
        for (const file of list) {
          if (file.size > LARGEST * 2) skipped.push({ name: file.name, reason: "The file is too large." });
          else {
            const text = await readText(file);
            if (/\.nnwomsongs$/i.test(file.name)) files.push(...unpack(text, skipped, file.name));
            else files.push({ name: file.name, text: text.slice(0, LARGEST) });
          }
        }
        let added = 0;
        for (let start = 0; start < files.length; start += 100) {
          const result = await api<{ added: { id: string }[]; skipped: Skipped[] }>("POST", "/import", {
            files: files.slice(start, start + 100),
          });
          added += result.added.length;
          ids = ids.concat(result.added.map((song) => song.id));
          skipped.push(...result.skipped);
        }
        ids = ids.concat(skipped.map((file) => file.id).filter((id): id is string => Boolean(id)));
        op.bumpLibrary();
        const summary = `Added ${added} ${added === 1 ? "song" : "songs"}.`;
        if (!skipped.length) toast(summary);
        else {
          const why = skipped.slice(0, 4).map((s) => `${s.name}: ${s.reason}`);
          if (skipped.length > 4) why.push(`and ${skipped.length - 4} more`);
          toast(`${summary} Skipped – ${why.join("; ")}`, !ids.length);
        }
      });
      return ids;
    },
    [attempt, toast, op],
  );

  /** Add any files from the laptop. Returns what they became, as schedule items. */
  const addFiles = useCallback(
    async (list: File[]): Promise<NewItem[]> => {
      const files = [...list];
      const texts = files.filter(isText);
      const others = files.filter((file) => !isText(file));
      const songs = texts.length ? await importSongs(texts) : [];
      const media = others.length ? await uploadMedia(others) : [];
      return [...songs.map((id) => ({ song_id: id })), ...media.map((item) => ({ media_id: item.id }))];
    },
    [importSongs, uploadMedia],
  );

  return useMemo(() => ({ addFiles, importSongs, uploadMedia }), [addFiles, importSongs, uploadMedia]);
}
