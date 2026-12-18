import { useEffect, useRef } from "react";
import type { MediaState } from "./types";

const CLOSE_ENOUGH = 0.75; // seconds: a smaller difference is not worth a jump

type Props = {
  media: MediaState | null;
  visible: boolean;
  /** Videos run (otherwise one still frame). */
  play: boolean;
  /** They can be heard. */
  sound: boolean;
  /** Called if the browser refuses sound until the screen is clicked. */
  onBlocked?: () => void;
  /** Bumped when the window comes back into view. */
  resume: number;
};

/**
 * The picture or video on screen, kept in step with the play, pause and
 * restart buttons on the laptop.
 */
export function MediaLayer({ media, visible, play, sound, onBlocked, resume }: Props) {
  const video = useRef<HTMLVideoElement | null>(null);
  const cue = useRef<number | undefined>(undefined);
  const latest = useRef(media);
  latest.current = media;

  const start = (element: HTMLVideoElement) => {
    if (!element.paused) return;
    element.play().catch((error: Error) => {
      if (error.name !== "NotAllowedError") return;
      element.muted = true;
      element.play().catch(() => {});
      onBlocked?.();
    });
  };

  const seek = (element: HTMLVideoElement, seconds: number, loop: boolean) => {
    const move = () => {
      const length = element.duration;
      let target = seconds;
      if (Number.isFinite(length) && length > 0) {
        target = loop ? seconds % length : Math.min(seconds, length);
      }
      if (Math.abs(element.currentTime - target) > CLOSE_ENOUGH || target === 0) {
        element.currentTime = target;
      }
      if (!latest.current?.paused) start(element);
    };
    if (element.readyState >= 1) move();
    else element.addEventListener("loadedmetadata", move, { once: true });
  };

  // A different video starts its cue again.
  useEffect(() => {
    cue.current = undefined;
  }, [media?.url]);

  useEffect(() => {
    const element = video.current;
    if (!element || !media || media.kind !== "video" || !play) return;
    element.loop = Boolean(media.loop);
    const audible = sound && visible && !media.muted;
    element.muted = !audible;
    if (media.cue !== cue.current) {
      cue.current = media.cue;
      seek(element, media.at ?? 0, Boolean(media.loop));
    }
    if (media.paused) element.pause();
    // Playing a finished video would start it again.
    else if (!element.ended) start(element);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media, visible, play, sound, resume]);

  if (!media) return null;
  return media.kind === "image" ? (
    <img key={media.url} src={media.url} alt="" />
  ) : (
    <video
      key={media.url}
      ref={video}
      src={play ? media.url : `${media.url}#t=0.5`}
      playsInline
      preload="auto"
      muted
    />
  );
}
