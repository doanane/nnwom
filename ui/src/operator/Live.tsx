import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { liveContent } from "../slide/content";
import { SlideView } from "../slide/SlideView";
import { Icon } from "./icons";
import { EmptyState, SlideRows } from "./SlideRows";
import { useFollow } from "./audio";
import { useDropZone } from "./dnd";
import { useDropActions } from "./dropActions";
import { FollowControls, TimingPop, useTimingPop } from "./FollowControls";
import { useOp } from "./store";
import type { Song } from "./types";
import { useViewSize, ViewSizeButton } from "./viewSize";
import { PanelMax, useLayout } from "./Workspace";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function Transport() {
  const op = useOp();
  const media = op.live!.media!;
  const video = media.kind === "video";
  const [progress, setProgress] = useState({ value: 0, text: "0:00" });

  // The small screen plays along, so its video says how far the real one is.
  useEffect(() => {
    if (!video) return;
    const timer = window.setInterval(() => {
      const element = document.querySelector<HTMLVideoElement>("#live-monitor .sv-media video");
      if (!element || !Number.isFinite(element.duration)) return;
      setProgress({ value: element.currentTime / element.duration, text: `${clock(element.currentTime)} / ${clock(element.duration)}` });
    }, 500);
    return () => window.clearInterval(timer);
  }, [video, media.url]);

  const button = (id: string, action: string, icon: string, words: string, chosen = false) => (
    <button id={id} type="button" className={chosen ? "chosen" : ""} onClick={() => void op.liveCommand(action)}>
      <Icon name={icon} />
      <span className="label">{words}</span>
    </button>
  );

  return (
    <div className="transport">
      <div className="transport-name">
        <Icon name={video ? "film" : "image"} />
        {media.name}
      </div>
      {video && (
        <div className="progress">
          <progress id="media-progress" max={1} value={progress.value} />
          <span id="media-time">{progress.text}</span>
        </div>
      )}
      {video && (
        <div className="bar">
          {button("media-play", "media_play", media.paused ? "play" : "pause", media.paused ? "Play" : "Pause")}
          {button("media-restart", "media_restart", "restart", "Restart")}
          {button("media-mute", "media_mute", media.muted ? "mute" : "volume", media.muted ? "Sound off" : "Sound on")}
          {button("media-loop", "media_loop", "repeat", "Repeat", Boolean(media.loop))}
        </div>
      )}
      <div className="bar">{button("media-off", "media_off", "close", "Take off screen")}</div>
    </div>
  );
}

/** The Live panel: what the congregation sees now. */
export function Live() {
  const follow = useFollow();
  const drops = useDropActions();
  const zone = useDropZone({
    item: ["Show now", drops.showItem],
    song: ["Show now", drops.showSong],
    media: ["Show now", drops.showMediaId],
    online: ["Show now", drops.showOnline],
  });
  const timing = useTimingPop();
  const op = useOp();
  const { live, settings } = op;
  const size = useViewSize("live");
  const folded = useLayout().isFolded("live");
  const [song, setSong] = useState<Song | null>(null);
  const listed = useRef("");

  const media = live?.media ?? null;

  // Load the live song's slides when the song or its words change.
  const key = live?.song_id ? `${live.song_id}|${live.song_updated_at}|${live.slide_count}` : "none";
  useEffect(() => {
    if (media || !live) return;
    if (key === listed.current) return;
    listed.current = key;
    if (!live.song_id) {
      setSong(null);
      return;
    }
    let current = true;
    api<Song>("GET", `/songs/${live.song_id}`)
      .then((loaded) => current && listed.current === key && setSong(loaded))
      .catch(() => {
        listed.current = ""; // try again with the next change
      });
    return () => {
      current = false;
    };
  }, [key, media, live]);

  const content = useMemo(() => (live ? liveContent(live, settings ?? {}) : { settings: settings ?? {} }), [live, settings]);
  const flag = !live
    ? ""
    : live.black
      ? "BLACK SCREEN"
      : live.logo
        ? "LOGO ON SCREEN"
        : live.countdown_end
          ? "COUNTDOWN ON SCREEN"
          : live.clear
            ? media
              ? "MEDIA HIDDEN"
              : "WORDS HIDDEN"
            : "";
  const info = !live
    ? ""
    : media
      ? media.kind === "video"
        ? "Video"
        : "Picture"
      : live.current
        ? `Slide ${live.slide_index + 1} of ${live.slide_count} · ${live.current.section_label}`
        : "Nothing live";
  const next = !live || media
    ? ""
    : live.next
      ? `Next: ${live.next.section_label} – ${live.next.lines[0]}`
      : live.current
        ? "End of song"
        : "";
  const spoken =
    op.highlight && live?.song_id === op.highlight.song_id && live.slide_index === op.highlight.slide_index && op.highlight.word >= 0
      ? { line: op.highlight.line, word: op.highlight.word }
      : null;

  return (
    <section id="live-panel" className={`panel ${zone.className}${folded ? " folded" : ""}`} aria-label="Live" data-drop={zone["data-drop"]} onDragOver={zone.onDragOver} onDragLeave={zone.onDragLeave} onDrop={zone.onDrop}>
      <header>
        <span className="panel-name">Live</span>
        <strong id="live-title">{media?.name ?? live?.title ?? ""}</strong>
        <span className="spacer" />
        <FollowControls timingOpen={timing.open} onTiming={timing.toggle} />
        <span id="live-mode">{follow.following ? follow.label : live?.mode === "live_type" ? "Live typing" : ""}</span>
        <button id="live-save" type="button" className="primary" hidden={!live?.temporary || Boolean(media)} onClick={() => live?.song_id && void op.saveSong(live.song_id)}>
          <Icon name="save" />
          <span className="label">Save song</span>
        </button>
        <PanelMax which="live" />
        <ViewSizeButton which="live" />
      </header>
      <TimingPop open={timing.open} onClose={timing.close} />
      <div id="live-slides" className={`slides view-${size}`}>
        {media ? (
          <Transport />
        ) : song && live?.song_id === song.id ? (
          <SlideRows
            slides={song.slides}
            title="Show this slide"
            liveIndex={live.slide_index}
            scrollTo={live.slide_index}
            onClick={(index) => void op.liveCommand("goto", { song_id: song.id, slide_index: index })}
          />
        ) : (
          <EmptyState icon="monitor" words="Nothing live" />
        )}
      </div>
      <div className="output">
        <div className="output-head">Live Output</div>
        <div className="monitor-row">
          <div id="live-monitor" className="monitor">
            {/* This small screen plays videos silently, to show what the projector does. */}
            <SlideView content={content} video="still" playMedia highlight={spoken} className="h-full w-full" />
          </div>
          <div id="live-tools">
            <div id="live-flag" role="status">{flag}</div>
            <div className="output-bar">
              <div id="live-info">{info}</div>
              <div className="controls">
                <button id="prev" type="button" title="Previous slide" aria-label="Previous slide" disabled={Boolean(media)} onClick={() => void op.liveCommand("prev")}>
                  <Icon name="previous" />
                </button>
                <button id="next" type="button" title="Next slide" aria-label="Next slide" disabled={Boolean(media)} onClick={() => void op.liveCommand("next")}>
                  <Icon name="next" />
                </button>
              </div>
            </div>
            <div id="next-label">{next}</div>
            <div id="follow-status" hidden={!follow.following}>
              <meter id="follow-level" min={0} max={1} low={0.05} optimum={0.5} value={follow.level} hidden={!follow.showLevel} />
              <span id="follow-text" title={follow.text}>{follow.text}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
