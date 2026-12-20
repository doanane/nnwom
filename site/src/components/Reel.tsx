import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

const slides = [
  ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
  ["I once was lost, but now am found", "Was blind, but now I see"],
  ["’Twas grace that taught my heart to fear", "And grace my fears relieved"],
  ["How precious did that grace appear", "The hour I first believed"],
];

const steps = [
  ["Choose", "Click a song and check it in Preview."],
  ["Go Live", "Press Enter. Only Live reaches the projector."],
  ["Press Auto", "Every line is sung before the slide moves."],
];

const HEADER = 72;

/** Slides turn in depth as the page scrolls past a pinned stage. */
export function Reel() {
  const wrap = useRef<HTMLElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const still = useReducedMotion();
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (still) return;
    let queued = false;
    let last = -1;
    const update = () => {
      queued = false;
      const el = wrap.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (HEADER - r.top) / (r.height - innerHeight + HEADER)));
      const at = p * (slides.length - 1);
      cards.current.forEach((c, k) => {
        if (!c) return;
        const d = k - at;
        c.style.setProperty("--d", d.toFixed(3));
        c.style.setProperty("--dim", Math.min(0.8, Math.max(0, d) * 0.3).toFixed(3));
        c.style.opacity = (d < 0 ? Math.max(0, 1 + d * 6) : 1).toFixed(3);
        c.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
        c.dataset.now = String(Math.abs(d) < 0.5);
      });
      const step = Math.round(at / ((slides.length - 1) / (steps.length - 1)));
      if (step !== last) { last = step; setNow(step); }
    };
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", update);
    update();
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", update); };
  }, [still]);

  const pinned = !still;
  return (
    <section ref={wrap} id="follow" aria-label="How the slides follow the song" className={`border-y border-rule bg-paper-2 ${pinned ? "h-[240vh] max-lg:h-[200vh]" : "py-24"}`}>
      <div className={`wrap grid items-center gap-8 lg:grid-cols-[5fr_7fr] ${pinned ? "sticky top-[72px] min-h-[calc(100svh-72px)] max-lg:content-center max-lg:gap-10" : ""}`}>
        <div>
          <h2 className="max-w-[30ch] text-section">Slides that follow the song.</h2>
          <ol className="m-0 mt-10 grid list-none gap-4 p-0">
            {steps.map(([h, p], k) => (
              <li key={h} className={`grid grid-cols-[44px_1fr] gap-4 py-3 transition-colors duration-[420ms] ease-out ${k === now || still ? "text-ink" : "text-muted"}`}>
                <b className={`font-display text-[1.5625rem] font-medium ${k === now ? "text-accent" : ""}`}>{k + 1}</b>
                <div><h3 className="font-sans text-lg font-medium tracking-normal">{h}</h3><p>{p}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div aria-hidden="true" className={pinned ? "relative h-[clamp(320px,40vw,520px)] [perspective:1700px] [perspective-origin:30%_50%] max-lg:h-[clamp(240px,52vw,380px)]" : "grid gap-4"}>
          {slides.map((lines, k) => (
            <div
              key={k}
              ref={(el) => { cards.current[k] = el; }}
              style={{ "--d": k } as CSSProperties}
              className={`${pinned ? "card3d absolute left-[6%] top-1/2 w-[74%]" : "w-full"} aspect-video grid place-content-center rounded-[20px] border border-rule bg-heat-0 p-[6%] text-center font-display text-[clamp(0.95rem,1.65vw,1.6rem)] leading-[1.22] text-[oklch(94%_0.02_80)] shadow-card data-[now=true]:border-[color-mix(in_oklab,var(--color-accent)_55%,transparent)] data-[now=true]:shadow-[var(--shadow-card),0_0_90px_-20px_color-mix(in_oklab,var(--color-accent)_65%,transparent)]`}
            >
              {lines.map((l) => <span key={l} className="block">{l}</span>)}
              <small className="absolute bottom-3.5 left-5 font-sans text-xs text-[oklch(72%_0.03_60)]">Slide {k + 1}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
