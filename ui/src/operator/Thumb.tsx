import { useEffect, useMemo, useState } from "react";
import { withDecor } from "../slide/content";
import { SlideView } from "../slide/SlideView";
import type { Decor, Settings, Theme } from "../slide/types";
import { frameOf } from "./songCache";

/** A small picture of a slide, drawn as the projector draws it. */
export function Thumb({
  theme,
  lines = [],
  decor,
  settings,
}: {
  theme: Theme;
  lines?: string[];
  decor?: Decor;
  settings: Settings | null;
}) {
  const look = useMemo(() => ({ ...withDecor(theme, decor), transition: "none" }), [theme, decor]);
  const [still, setStill] = useState<string | null | undefined>(undefined);
  const video = look.background_type === "video" ? look.media?.url : undefined;

  useEffect(() => {
    setStill(undefined);
    if (!video) return;
    let current = true;
    void frameOf(video).then((url) => current && setStill(url));
    return () => {
      current = false;
    };
  }, [video]);

  const drawn = useMemo(() => {
    if (!video) return look;
    if (still === undefined) return { ...look, background_type: "color" as const, media: null };
    return still
      ? { ...look, background_type: "image" as const, media: { ...look.media, url: still } }
      : { ...look, background_type: "color" as const, media: null };
  }, [look, still, video]);

  return (
    <div className="thumb">
      <SlideView
        video="still"
        className="h-full w-full"
        content={{
          theme: drawn,
          lines,
          // The look is in `theme` already; boxes and shapes are drawn on top.
          decor: decor ? { shapes: decor.shapes, texts: decor.texts, text_box: decor.text_box } : undefined,
          settings: settings ?? {},
        }}
      />
    </div>
  );
}
