// Shows the picture or video that is on screen, and keeps a video in step with
// the play, pause and restart buttons on the laptop.

import { h } from "./ui.js";

const CLOSE_ENOUGH = 0.75; // seconds: a smaller difference is not worth a jump

export class MediaLayer {
  /**
   * `play`: videos run (otherwise one still frame). `sound`: they can be heard.
   * `onBlocked` is called if the browser refuses sound until the screen is
   * clicked.
   */
  constructor(root, { play, sound, onBlocked }) {
    this.root = root;
    this.play = play;
    this.sound = sound;
    this.onBlocked = onBlocked;
    this.media = null;
    this.audible = false;
    this.cue = null;
  }

  /** `media` is what the server sent, or null for none. */
  show(media, visible) {
    this.media = media;
    this.visible = visible;
    let player = this.root.firstElementChild;
    if (!media) {
      player?.remove();
      this.cue = null;
      return;
    }
    if (player?.dataset.url !== media.url) {
      player?.remove();
      player = this.create(media);
      this.root.append(player);
      this.cue = null;
    }
    if (media.kind === "video") this.sync(player);
  }

  create(media) {
    if (media.kind === "image") {
      return h("img", { src: media.url, "data-url": media.url, alt: "" });
    }
    const video = h("video", { "data-url": media.url, playsinline: true });
    video.preload = "auto";
    video.muted = true;
    video.src = this.play ? media.url : `${media.url}#t=0.5`;
    return video;
  }

  sync(video) {
    if (!this.play) return;
    const { loop, muted, paused, cue, at } = this.media;
    video.loop = loop;
    this.audible = this.sound && this.visible && !muted;
    video.muted = !this.audible;
    if (cue !== this.cue) {
      this.cue = cue;
      this.seek(video, at, loop);
    }
    if (paused) video.pause();
    // Playing a finished video would start it again.
    else if (!video.ended) this.start(video);
  }

  seek(video, seconds, loop) {
    const move = () => {
      const length = video.duration;
      let target = seconds;
      if (Number.isFinite(length) && length > 0) {
        target = loop ? seconds % length : Math.min(seconds, length);
      }
      if (Math.abs(video.currentTime - target) > CLOSE_ENOUGH || target === 0) {
        video.currentTime = target;
      }
      if (!this.media?.paused) this.start(video);
    };
    if (video.readyState >= 1) move();
    else video.addEventListener("loadedmetadata", move, { once: true });
  }

  start(video) {
    if (!video.paused) return;
    video.play().catch((error) => {
      if (error.name !== "NotAllowedError") return;
      video.muted = true;
      video.play().catch(() => {});
      this.onBlocked?.();
    });
  }

  /** Browsers pause videos in hidden windows; carry on when it is seen again. */
  resume() {
    const video = this.root.querySelector("video");
    if (video && this.play && this.media && !this.media.paused) this.start(video);
  }
}
