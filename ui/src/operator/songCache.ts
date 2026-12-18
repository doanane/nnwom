import { useEffect, useState } from "react";
import { api } from "./api";
import type { Song } from "./types";

const songs = new Map<string, Promise<Song | null>>(); // id -> the song, once asked for
let version = -1;

/** A song's details, asked for once until `stamp` changes (words or looks may have changed). */
export function songDetails(id: string, stamp: number): Promise<Song | null> {
  if (stamp !== version) {
    songs.clear();
    version = stamp;
  }
  if (!songs.has(id)) {
    songs.set(
      id,
      api<Song>("GET", `/songs/${id}`).catch(() => {
        songs.delete(id); // ask again next time
        return null;
      }),
    );
  }
  return songs.get(id)!;
}

export function useSongDetails(id: string | null | undefined, stamp: number): Song | null {
  const [song, setSong] = useState<Song | null>(null);
  useEffect(() => {
    let current = true;
    setSong(null);
    if (id) void songDetails(id, stamp).then((found) => current && setSong(found));
    return () => {
      current = false;
    };
  }, [id, stamp]);
  return song;
}

const frames = new Map<string, Promise<string | null>>(); // video address -> one picture taken from it

/** One frame of a video. Many small videos at once would slow the laptop. */
export function frameOf(url: string): Promise<string | null> {
  if (!frames.has(url)) {
    frames.set(
      url,
      new Promise((resolve) => {
        const video = document.createElement("video");
        video.muted = true;
        video.preload = "auto";
        video.onloadeddata = () => {
          video.currentTime = Math.min(0.5, video.duration / 2 || 0);
        };
        video.onseeked = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 320;
          canvas.height = 180;
          canvas.getContext("2d")!.drawImage(video, 0, 0, 320, 180);
          resolve(canvas.toDataURL("image/jpeg", 0.75));
          video.removeAttribute("src");
          video.load(); // let the file go
        };
        video.onerror = () => resolve(null);
        video.src = url;
      }),
    );
  }
  return frames.get(url)!;
}
