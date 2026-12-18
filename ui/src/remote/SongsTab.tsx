import { useEffect, useState } from "react";
import type { ApiError, RemoteApi } from "../lib/api";
import type { SongHit } from "../lib/types";

const SEARCH_DELAY = 250;

export function SongsTab({
  api,
  guard,
  onShow,
}: {
  api: RemoteApi;
  guard: (failure: unknown) => ApiError;
  onShow: (songId: string) => void;
}) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<SongHit[] | null>(null);

  useEffect(() => {
    const query = text.trim();
    if (!query) {
      setFound(null);
      return;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      api
        .get<SongHit[]>(`search?q=${encodeURIComponent(query)}`)
        .then((hits) => current && setFound(hits))
        .catch(guard);
    }, SEARCH_DELAY);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [api, guard, text]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 py-1.5">
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Title, singer or a line"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        className="rounded-md border border-edge bg-well p-3.5 text-[1.1rem] [user-select:text]"
      />
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {found?.length === 0 && <li className="px-2 py-[18px] text-center text-dim">No song found.</li>}
        {found?.map((song) => (
          <li
            key={song.song_id}
            onClick={() => onShow(song.song_id)}
            className="flex items-center gap-2.5 rounded-md border-2 border-transparent bg-well px-3 py-3 text-[1.05rem]"
          >
            <span>
              <span>{song.title}</span>
              {song.artist && <span className="block text-[0.8rem] text-dim">{song.artist}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
