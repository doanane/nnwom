import { useEffect, useRef } from "react";
import type { LiveState, Slide } from "../lib/types";

export type View = "both" | "strip" | "stage";
type Tap = (action: string, extra?: object) => void;

const VIEWS: [View, string][] = [
  ["both", "Both"],
  ["strip", "Slides"],
  ["stage", "Controls"],
];

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => <div key={i}>{line}</div>);
}

/** Every slide of the song to jump to, and the buttons for the one on screen. */
export function SlidesTab({
  live,
  slides,
  view,
  onView,
  tap,
}: {
  live: LiveState | null;
  slides: Slide[];
  view: View;
  onView: (view: View) => void;
  tap: Tap;
}) {
  const current = live?.slide_index ?? -1;
  const liveCard = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    liveCard.current?.scrollIntoView({ block: "center" });
  }, [current, slides, view]);

  const showStrip = view !== "stage";
  const showStage = view !== "strip";
  const following = !live?.media && live?.next;

  return (
    <>
      <div role="group" aria-label="What to show" className="flex gap-1 px-2">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onView(id)}
            className={`key min-h-[34px] flex-1 text-[0.85rem] ${view === id ? "bg-blue" : "bg-bar"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="flex min-h-0 flex-1 gap-2 px-2 py-1.5">
        {showStrip && (
          <aside
            aria-label="Slides"
            className={`block flex-none overflow-y-auto pr-1 ${
              showStage ? "w-[clamp(120px,36vw,210px)] border-r border-edge" : "w-full"
            }`}
          >
            {slides.map((slide) => {
              const isLive = slide.index === current;
              return (
                <div
                  key={slide.index}
                  ref={isLive ? liveCard : undefined}
                  role="button"
                  tabIndex={0}
                  onClick={() => tap("goto", { slide_index: slide.index })}
                  className="mb-1.5 flex cursor-pointer items-start gap-[5px]"
                >
                  <span className={`w-[18px] flex-none pt-[3px] text-right text-[0.7rem] ${isLive ? "font-bold text-white" : "text-[#a3a3a3]"}`}>
                    {slide.index + 1}
                  </span>
                  <span
                    className={`block min-h-[52px] min-w-0 flex-1 overflow-hidden rounded border-2 px-1.5 py-1 ${
                      isLive ? "border-blue bg-blue-deep" : slide.in_order ? "border-transparent bg-well" : "border-dashed border-key bg-well"
                    } ${slide.index < current ? "opacity-55" : ""}`}
                  >
                    <div className="mb-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-gold">{slide.section_label}</div>
                    <div className="text-[0.68rem] leading-tight [&>div]:truncate">
                      <Lines lines={slide.lines} />
                    </div>
                  </span>
                </div>
              );
            })}
          </aside>
        )}

        {showStage && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            <div className="my-1 min-h-0 flex-1 overflow-y-auto overscroll-contain text-center text-[clamp(1.05rem,4.6vw,1.5rem)] [&>div]:py-px">
              <Lines lines={live?.media ? [] : (live?.current?.lines ?? [])} />
            </div>
            <div className="max-h-[5.5rem] flex-none overflow-hidden text-center text-[clamp(0.8rem,3.4vw,1rem)] leading-snug text-dim [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]">
              <Lines lines={following ? ["Next:", ...following.lines] : []} />
            </div>
            <div className="grid flex-none grid-cols-2 gap-2">
              <button type="button" className="key min-h-[84px] short:min-h-14" onClick={() => tap("prev")}>Previous</button>
              <button type="button" className="key min-h-[84px] bg-blue text-[1.6rem] short:min-h-14" onClick={() => tap("next")}>Next</button>
            </div>
            <div className="grid flex-none grid-cols-3 gap-2">
              <button type="button" className={`key min-h-11 text-[0.95rem] ${live?.black ? "bg-red" : ""}`} onClick={() => tap("black")}>
                {live?.black ? "Black is ON" : "Black"}
              </button>
              <button type="button" className={`key min-h-11 text-[0.95rem] ${live?.clear ? "bg-red" : ""}`} onClick={() => tap("clear")}>
                {live?.clear ? "Words hidden" : "Clear"}
              </button>
              <button type="button" className={`key min-h-11 text-[0.95rem] ${live?.logo ? "bg-red" : ""}`} onClick={() => tap("logo")}>
                {live?.logo ? "Logo is ON" : "Logo"}
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
