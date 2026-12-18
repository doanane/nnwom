import { api } from "./api";

type Pack = { songs: { name: string; text: string }[] };

/** Save the songs as one file to keep or send. Opening it adds them all. Returns how many. */
export async function shareSongs(ids: string[]): Promise<number> {
  const pack = await api<Pack>("POST", "/songs/pack", { ids });
  const count = pack.songs.length;
  const name = count === 1 ? pack.songs[0].name.replace(/\.txt$/, "") : `${count} songs`;
  const text = JSON.stringify(pack, null, 2);
  const picker = (window as unknown as { showSaveFilePicker?: (options: unknown) => Promise<{ createWritable: () => Promise<{ write: (t: string) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker.call(window, {
        suggestedName: `${name.replace(/[/:*?"<>|]+/g, " ")}.nnwomsongs`,
        types: [{ description: "Nnwom songs", accept: { "application/json": [".nnwomsongs"] } }],
      });
      const file = await handle.createWritable();
      await file.write(text);
      await file.close();
    } catch (error) {
      if ((error as Error).name === "AbortError") return 0;
      throw error;
    }
  } else {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = `${name}.nnwomsongs`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  return count;
}
