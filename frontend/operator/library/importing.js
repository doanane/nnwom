// Adding files from the laptop: songs from .txt and .lrc files, pictures and videos.

import { $, api, attempt, toast } from "../core/common.js";
import { refreshResults } from "./library.js";
import { uploadMedia } from "./media.js";
import { preview } from "../panels/preview.js";

const LARGEST = 100_000; // characters
const isText = (file) => /\.(txt|lrc|nnwomsongs)$/i.test(file.name);

/** Read a text file saved as UTF-8, UTF-16 or the old Windows encoding. */
async function readText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decode = (encoding) => new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode("utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode("utf-16be");
  try {
    return decode("utf-8");
  } catch {
    return decode("windows-1252");
  }
}

/** The songs inside a .nnwomsongs file, as if they were separate text files. */
function unpack(text, skipped, name) {
  try {
    const data = JSON.parse(text);
    if (data.kind !== "nnwom-songs") throw new Error("not songs");
    return data.songs.map((song) => ({
      name: String(song.name),
      text: String(song.text).slice(0, LARGEST),
    }));
  } catch {
    skipped.push({ name, reason: "This is not a Nnwom song file." });
    return [];
  }
}

/** Import .txt files. Returns the ids of their songs, new or already saved. */
export async function importSongs(list) {
  let ids = [];
  await attempt(async () => {
    const files = [];
    const skipped = [];
    for (const file of list) {
      if (file.size > LARGEST * 2) {
        skipped.push({ name: file.name, reason: "The file is too large." });
      } else {
        const text = await readText(file);
        if (/\.nnwomsongs$/i.test(file.name)) files.push(...unpack(text, skipped, file.name));
        else files.push({ name: file.name, text: text.slice(0, LARGEST) });
      }
    }
    let added = 0;
    for (let start = 0; start < files.length; start += 100) {
      const result = await api("POST", "/import", {
        files: files.slice(start, start + 100),
      });
      added += result.added.length;
      ids = ids.concat(result.added.map((song) => song.id));
      skipped.push(...result.skipped);
    }
    ids = ids.concat(skipped.map((file) => file.id).filter(Boolean));
    await refreshResults();
    const summary = `Added ${added} ${added === 1 ? "song" : "songs"}.`;
    if (!skipped.length) toast(summary);
    else {
      const why = skipped.slice(0, 4).map((s) => `${s.name}: ${s.reason}`);
      if (skipped.length > 4) why.push(`and ${skipped.length - 4} more`);
      toast(`${summary} Skipped – ${why.join("; ")}`, !ids.length);
    }
  });
  return ids;
}

/**
 * Add any files from the laptop. Returns what they became, as schedule items:
 * songs first, then pictures and videos.
 */
export async function addFiles(list) {
  const files = [...list];
  const texts = files.filter(isText);
  const others = files.filter((file) => !isText(file));
  const songs = texts.length ? await importSongs(texts) : [];
  const media = others.length ? await uploadMedia(others) : [];
  return [
    ...songs.map((id) => ({ song_id: id })),
    ...media.map((item) => ({ media_id: item.id })),
  ];
}

export function chooseFiles() {
  $("import-file").click();
}

export function setUpImporting() {
  $("import-songs").addEventListener("click", chooseFiles);
  $("import-file").addEventListener("change", async (event) => {
    const files = [...event.target.files];
    event.target.value = ""; // allow choosing the same file again
    const [first] = await addFiles(files);
    if (first?.song_id) preview(first.song_id);
  });
}
