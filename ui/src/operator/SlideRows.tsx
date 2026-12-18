import { useEffect, useRef } from "react";
import { Icon } from "./icons";
import type { Slide } from "./types";

/** A song's slides as numbered rows, used by Preview and Live. */
export function SlideRows({
  slides,
  title,
  onClick,
  onDoubleClick,
  selected,
  liveIndex,
  scrollTo,
}: {
  slides: Slide[];
  title: string;
  onClick: (index: number) => void;
  onDoubleClick?: (index: number) => void;
  selected?: number;
  liveIndex?: number | null;
  /** Scroll this row into view when it changes. */
  scrollTo?: number | null;
}) {
  const rows = useRef<Record<number, HTMLButtonElement | null>>({});
  useEffect(() => {
    if (scrollTo != null) rows.current[scrollTo]?.scrollIntoView({ block: "nearest" });
  }, [scrollTo]);

  return slides.map((slide) => {
    const first = slide.first_line === 0;
    const key = first && slide.section_index < 9;
    const classes = [
      "slide-row",
      `section-${slide.section_type}`,
      slide.in_order ? "" : "unused",
      selected === slide.index ? "selected" : "",
      liveIndex === slide.index ? "live" : "",
    ];
    return (
      <button
        key={slide.index}
        ref={(element) => {
          rows.current[slide.index] = element;
        }}
        type="button"
        className={classes.filter(Boolean).join(" ")}
        data-index={slide.index}
        title={slide.in_order ? title : "Not in the song order, but you can still show it"}
        onClick={() => onClick(slide.index)}
        onDoubleClick={() => onDoubleClick?.(slide.index)}
      >
        <span className="number">
          {slide.index + 1}
          <Icon name="screen" />
        </span>
        <span className="tag">
          <span>{first ? slide.section_label : ""}</span>
          {key && <kbd title={`Press ${slide.section_index + 1} to jump here`}>{slide.section_index + 1}</kbd>}
        </span>
        <span className="words">
          {slide.lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </span>
      </button>
    );
  });
}

export function EmptyState({ icon, words, tag = "div" }: { icon: string; words: string; tag?: "div" | "li" }) {
  const Tag = tag;
  return (
    <Tag className="empty">
      <Icon name={icon} />
      <span>{words}</span>
    </Tag>
  );
}
