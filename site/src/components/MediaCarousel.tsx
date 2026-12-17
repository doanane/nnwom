import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "../lib/assets";
import { useInView } from "../hooks/useInView";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Reveal } from "./Reveal";

type Tile = { src: string; poster: string; video: boolean; label: string };

const tiles: Tile[] = [
  { src: "motion-01", poster: "motion-01.jpg", video: true, label: "Violet ribbons" },
  { src: "motion-06", poster: "motion-06.jpg", video: true, label: "Teal drift" },
  { src: "still-02", poster: "still-02.jpg", video: false, label: "Sunset" },
  { src: "motion-10", poster: "motion-10.jpg", video: true, label: "Rising notes" },
  { src: "motion-05", poster: "motion-05.jpg", video: true, label: "Gold rays" },
  { src: "still-07", poster: "still-07.jpg", video: false, label: "Golden notes" },
  { src: "motion-02", poster: "motion-02.jpg", video: true, label: "Night sky" },
  { src: "motion-12", poster: "motion-12.jpg", video: true, label: "Neon lines" },
  { src: "still-04", poster: "still-04.jpg", video: false, label: "Wood and music" },
  { src: "motion-07", poster: "motion-07.jpg", video: true, label: "Purple streaks" },
  { src: "motion-14", poster: "motion-14.jpg", video: true, label: "Blue sparks" },
];

function TileView({ tile, still }: { tile: Tile; still: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || still) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) void v.play().catch(() => {}); else v.pause(); }, { threshold: 0.4 });
    io.observe(v);
    return () => io.disconnect();
  }, [still]);

  return (
    <figure className="group relative m-0 aspect-[16/10] w-[min(78vw,420px)] flex-none snap-start overflow-hidden rounded-card bg-paper-3">
      {tile.video ? (
        <video ref={ref} className="size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-105" poster={asset(`media/${tile.poster}`)} muted loop playsInline preload="none" aria-label={tile.label}>
          <source src={asset(`media/${tile.src}.mp4`)} type="video/mp4" />
        </video>
      ) : (
        <img className="size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-105" src={asset(`media/${tile.poster}`)} alt={tile.label} loading="lazy" decoding="async" />
      )}
      <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-5 pb-4 pt-12 text-sm text-white">{tile.label}</figcaption>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_oklch(100%_0_0/0.1)]" />
    </figure>
  );
}

/** A scrolling row of the backgrounds that come with the app. Moves by itself, by arrows, by drag or by touch. */
export function MediaCarousel() {
  const scroller = useRef<HTMLDivElement>(null);
  const [wrapRef, inView] = useInView<HTMLElement>(false, "0px");
  const still = useReducedMotion();
  const hold = useRef(false);
  const [edge, setEdge] = useState({ start: true, end: false });

  const step = useCallback((dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    const tile = el.querySelector("figure")?.getBoundingClientRect().width ?? 400;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
    if (dir === 1 && atEnd) el.scrollTo({ left: 0, behavior: "smooth" });
    else el.scrollBy({ left: dir * (tile + 20), behavior: "smooth" });
  }, []);

  const measure = () => {
    const el = scroller.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };

  useEffect(() => {
    if (still || !inView) return;
    const t = setInterval(() => { if (!hold.current) step(1); }, 3800);
    return () => clearInterval(t);
  }, [inView, still, step]);

  // drag with the mouse (touch scrolls natively)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let down = false, x0 = 0, s0 = 0, moved = false;
    const pd = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; down = true; moved = false; x0 = e.clientX; s0 = el.scrollLeft; el.classList.add("cursor-grabbing"); el.style.scrollSnapType = "none"; };
    const pm = (e: PointerEvent) => { if (!down) return; const dx = e.clientX - x0; if (Math.abs(dx) > 4) moved = true; el.scrollLeft = s0 - dx; };
    const pu = () => { if (!down) return; down = false; el.classList.remove("cursor-grabbing"); el.style.scrollSnapType = ""; if (moved) el.addEventListener("click", (c) => c.stopPropagation(), { capture: true, once: true }); };
    el.addEventListener("pointerdown", pd); addEventListener("pointermove", pm); addEventListener("pointerup", pu);
    return () => { el.removeEventListener("pointerdown", pd); removeEventListener("pointermove", pm); removeEventListener("pointerup", pu); };
  }, []);

  const arrow = "grid size-12 cursor-pointer place-items-center rounded-full text-ink shadow-[inset_0_0_0_1px_var(--color-rule)] transition-[background-color,opacity] duration-200 hover:bg-paper-2 disabled:cursor-default disabled:opacity-30";

  return (
    <section ref={wrapRef} id="media" className="overflow-clip border-y border-rule bg-paper-2 py-[120px] max-sm:py-14">
      <div className="wrap">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <Reveal>
            <h2 className="max-w-[18ch] text-section">Backgrounds that move.</h2>
            <p className="mt-4 max-w-[52ch] text-lead text-ink-2">Fourteen motion loops and seven pictures come with Nnwom. Drop in your own pictures and videos too.</p>
          </Reveal>
          <div className="flex gap-3">
            <button type="button" aria-label="Previous backgrounds" disabled={edge.start} onClick={() => step(-1)} className={arrow}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button type="button" aria-label="Next backgrounds" onClick={() => step(1)} className={arrow}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scroller}
        onScroll={measure}
        onPointerEnter={() => { hold.current = true; }}
        onPointerLeave={() => { hold.current = false; }}
        onFocus={() => { hold.current = true; }}
        onBlur={() => { hold.current = false; }}
        tabIndex={0}
        role="region"
        aria-label="Backgrounds that come with Nnwom"
        className="flex cursor-grab snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ paddingInline: "max(1rem, calc((100vw - 1440px) / 2 + 4rem))", scrollPaddingInline: "max(1rem, calc((100vw - 1440px) / 2 + 4rem))" }}
      >
        {tiles.map((t) => <TileView key={t.src} tile={t} still={still} />)}
      </div>
    </section>
  );
}
