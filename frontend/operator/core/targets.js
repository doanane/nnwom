// What happens when something is dropped on Preview or Live.

import { $, api, attempt, live } from "./common.js";
import { dropZone } from "./drag.js";
import { useResult } from "../library/finder.js";
import { addFiles } from "../library/importing.js";
import { findMedia, setBackground } from "../library/media.js";
import { preview, previewed, previewMedia } from "../panels/preview.js";
import { itemById, open, show } from "../panels/setlist.js";
import { useTheme } from "../library/themes.js";

const showSong = (id) => {
  preview(id, 0);
  live("goto", { song_id: id, slide_index: 0 });
};

const previewMediaId = (id) => {
  const media = findMedia(id);
  if (media) previewMedia(media);
};

async function previewFiles(files) {
  const [first] = await addFiles(files);
  if (first?.song_id) preview(first.song_id);
  else if (first) previewMediaId(first.media_id);
}

/** A picture or video dropped on the small screen becomes the background. */
function background(id) {
  const media = findMedia(id);
  const song = previewed();
  if (!media) return;
  if (!song) previewMedia(media);
  else setBackground(media, song.id);
}

export function setUpDropTargets() {
  dropZone($("preview-panel"), {
    item: ["Preview", (id) => open(itemById(id))],
    song: ["Preview", (id) => preview(id)],
    media: ["Preview", previewMediaId],
    theme: ["Use this theme", useTheme],
    online: ["Preview", (key) => useResult(key)],
    files: ["Add and preview", previewFiles],
  });
  dropZone($("preview-monitor"), {
    media: ["Background", background],
    theme: ["Use theme", useTheme],
  });
  dropZone($("live-panel"), {
    item: ["Show now", (id) => show(itemById(id))],
    song: ["Show now", showSong],
    media: [
      "Show now",
      (id) =>
        attempt(async () => {
          previewMediaId(id);
          await api("POST", "/live", { action: "media", media_id: id });
        }),
    ],
    online: ["Show now", (key) => useResult(key, { show: true })],
  });
}
