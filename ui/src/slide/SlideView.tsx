import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fitText } from "../lib/fit";
import { withDecor } from "./content";
import { MediaLayer } from "./MediaLayer";
import { ShapeNode } from "./shapes";
import type { Content } from "./types";
import "./slideview.css";

const JUSTIFY: Record<string, string> = { left: "flex-start", right: "flex-end" };
const ALIGN: Record<string, string> = { top: "flex-start", bottom: "flex-end" };
const REFERENCE_HEIGHT = 1080; // theme sizes are pixels on a screen this high

function remaining(end: string) {
  const seconds = Math.max(0, Math.ceil((Date.parse(end) - Date.now()) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map((n, i) => String(n).padStart(i ? 2 : 1, "0")).join(":");
}

function Countdown({ end, label }: { end: string; label?: string }) {
  const [text, setText] = useState(() => remaining(end));
  useEffect(() => {
    const timer = window.setInterval(() => setText(remaining(end)), 250);
    return () => window.clearInterval(timer);
  }, [end]);
  return (
    <>
      <div className="sv-label">{label ?? ""}</div>
      <div className="sv-clock">{text}</div>
    </>
  );
}

export type SlideViewProps = {
  content: Content;
  /** "play" for the projector; "still" shows one frame (saves power). */
  video?: "play" | "still";
  /** The livestream overlay: words only, in the lower third. */
  overlay?: boolean;
  /** A video that is on screen runs. */
  playMedia?: boolean;
  /** It can be heard. */
  sound?: boolean;
  onBlocked?: () => void;
  /** The word being sung: line and word, or null. */
  highlight?: { line: number; word: number } | null;
  className?: string;
};

/**
 * Draws what the congregation sees. The projector and the operator's monitors
 * all use this, so a monitor shows exactly what the projector will.
 */
export function SlideView({
  content: given,
  video = "play",
  overlay = false,
  playMedia = video === "play",
  sound = false,
  onBlocked,
  highlight = null,
  className = "",
}: SlideViewProps) {
  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [unit, setUnit] = useState(0);
  const [fontsReady, setFontsReady] = useState(0);
  const [resume, setResume] = useState(0);
  const previous = useRef<string>("");

  const content = useMemo(
    () => (given.decor ? { ...given, theme: withDecor(given.theme, given.decor) } : given),
    [given],
  );
  const theme = content.theme ?? {};
  const { black, clear, logo, countdownEnd, settings = {} } = content;
  // The livestream overlay carries words only, never pictures or videos.
  const media = overlay ? null : (content.media ?? null);
  const screen = black
    ? "black"
    : logo
      ? "logo"
      : countdownEnd
        ? "countdown"
        : content.media && !clear
          ? "media"
          : "words";
  const words = screen === "words" && !clear ? (content.lines ?? []) : [];
  const marking = Boolean(settings.highlight_words);
  const decorated = screen === "words" && !clear;

  // The size of this view decides the size of everything in it.
  useLayoutEffect(() => {
    const element = root.current!;
    const measure = () => setUnit(element.clientHeight / REFERENCE_HEIGHT);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    void document.fonts.load("700 40px 'Noto Sans'", "ɛɔŋ").then(() => setFontsReady(1));
  }, []);

  // Browsers pause videos in hidden windows; carry on when it is seen again.
  useEffect(() => {
    if (video !== "play" && !playMedia) return;
    const back = () => {
      if (document.hidden) return;
      if (video === "play") root.current?.querySelector<HTMLVideoElement>(".sv-background video")?.play().catch(() => {});
      setResume((n) => n + 1);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [video, playMedia]);

  // Size the words to fit.
  useLayoutEffect(() => {
    if (!unit || !text.current || !area.current || !words.length) return;
    const chosen = content.textSize; // a size set for this one song
    const largest = (chosen ?? theme.text_size ?? 100) * unit;
    const smallest = Math.min((settings.font_min ?? 32) * unit, largest);
    const same = settings.same_size !== false;
    fitText(area.current, text.current, smallest, largest, Boolean(chosen) || same);
  });

  // A slide change can fade in.
  const signature = JSON.stringify(words);
  useEffect(() => {
    if (previous.current !== signature && theme.transition === "fade" && words.length) {
      area.current?.animate([{ opacity: 0 }, { opacity: 1 }], 250);
    }
    previous.current = signature;
  }, [signature, theme.transition, words.length]);

  // Word being sung.
  useEffect(() => {
    const marked = text.current;
    if (!marked) return;
    for (const old of marked.querySelectorAll(".sung")) old.classList.remove("sung");
    if (!highlight || highlight.word < 0) return;
    marked.children[highlight.line]?.querySelectorAll(".w")[highlight.word]?.classList.add("sung");
  }, [highlight, signature]);

  const url = theme.media?.url;
  const type = url ? theme.background_type : "color";
  const top = theme.background_color ?? "#000";
  const place = content.decor?.text_box ?? theme.text_box;
  const justify = JUSTIFY[theme.align ?? "center"] ?? "center";

  return (
    <div
      ref={root}
      data-screen={screen}
      className={`slideview ${overlay ? "overlay" : ""} ${className}`}
      style={{
        ["--unit" as string]: `${unit}px`,
        fontFamily: `"${theme.font ?? "Noto Sans"}", "Noto Sans", sans-serif`,
        color: theme.text_color ?? "#fff",
      }}
      data-fonts={fontsReady}
    >
      <div
        className="sv-background"
        style={{
          background:
            type === "image"
              ? `${top} url("${url}") center / cover no-repeat`
              : `linear-gradient(${top}, ${theme.background_color2 ?? top})`,
        }}
      >
        {type === "video" && !overlay && (
          <BackgroundVideo url={url!} play={video === "play"} />
        )}
      </div>
      <div className="sv-dim" style={{ opacity: type === "color" ? 0 : (theme.dim ?? 0) / 100 }} />
      <svg className="sv-shapes" width="100%" height="100%">
        {(decorated ? content.decor?.shapes : [])?.map((shape, i) => <ShapeNode key={i} shape={shape} />)}
      </svg>
      <div className="sv-texts">
        {(decorated ? content.decor?.texts : [])?.map((t, i) => (
          <div
            key={i}
            className="sv-textbox"
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: `${t.w}%`,
              height: `${t.h}%`,
              color: t.color,
              fontSize: `calc(${t.size} * var(--unit, 1px))`,
              textAlign: t.align,
              fontWeight: t.bold === false ? 400 : 700,
              fontStyle: t.italic ? "italic" : "normal",
              justifyContent: JUSTIFY[t.align] ?? "center",
            }}
          >
            {t.text}
          </div>
        ))}
      </div>
      <div
        ref={area}
        className="sv-area"
        style={{
          inset: place ? `${place.y}% ${100 - place.x - place.w}% ${100 - place.y - place.h}% ${place.x}%` : undefined,
          justifyContent: justify,
          alignItems: overlay
            ? "flex-end"
            : (ALIGN[theme.position ?? "center"] ?? "center"),
        }}
      >
        <div
          ref={text}
          className="sv-text"
          style={{
            ["--highlight" as string]: settings.highlight_color ?? "#ffd400",
            fontWeight: theme.bold === false ? 400 : 700,
            fontStyle: theme.italic ? "italic" : "normal",
            textTransform: theme.uppercase ? "uppercase" : "none",
            textAlign: theme.align ?? "center",
            textShadow: theme.shadow === false ? "none" : "0 0.03em 0.05em rgb(0 0 0 / 0.9), 0 0.05em 0.2em rgb(0 0 0 / 0.4)",
            WebkitTextStroke: theme.outline ? `${theme.outline * 2 * unit}px #000` : "0",
          }}
        >
          {words.map((line, i) => (
            <div key={i} className="line">
              {marking
                ? line.split(/(\s+)/).map((part, j) =>
                    part.trim() ? <span key={j} className="w">{part}</span> : part,
                  )
                : line}
            </div>
          ))}
        </div>
      </div>
      <div className="sv-footer">{words.length ? (content.footer ?? "") : ""}</div>
      <div className="sv-media">
        <MediaLayer media={media} visible={screen === "media"} play={playMedia} sound={sound} onBlocked={onBlocked} resume={resume} />
      </div>
      <div className="sv-extra">
        {screen === "logo" &&
          (settings.logo_url ? (
            <img className="sv-logo" src={settings.logo_url} alt="" />
          ) : (
            <div className="sv-church">{settings.church_name ?? ""}</div>
          ))}
        {screen === "countdown" && countdownEnd && <Countdown end={countdownEnd} label={content.countdownLabel} />}
      </div>
      <div className="sv-black" />
    </div>
  );
}

/** A looping, silent video behind the words. */
function BackgroundVideo({ url, play }: { url: string; play: boolean }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (play) element.current?.play().catch(() => {});
  }, [play, url]);
  return (
    <video
      key={url}
      ref={element}
      src={play ? url : `${url}#t=0.5`}
      muted
      loop
      playsInline
      preload="auto"
      autoPlay={play}
    />
  );
}
