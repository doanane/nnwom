import { useEffect, useState } from "react";
import { useInView } from "../hooks/useInView";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Reveal } from "./Reveal";
import { Search } from "./icons";

const QUERY = "mercy chiwo";
const results = [
  ["Mercy Chinwo", "Singer"],
  ["Excess Love", "Mercy Chinwo"],
  ["Obinasom", "Mercy Chinwo"],
];

/** A search box that types a misspelled singer and finds the right one. */
function SearchBox() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const still = useReducedMotion();
  const [typed, setTyped] = useState(0);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!seen) return;
    if (still) { setTyped(QUERY.length); setShown(results.length); return; }
    let cancelled = false;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(() => !cancelled && fn(), ms));
    const run = () => {
      setTyped(0); setShown(0);
      let n = 0;
      const tick = () => {
        n += 1; setTyped(n);
        if (n < QUERY.length) later(tick, 80 + Math.random() * 70);
        else {
          results.forEach((_, k) => later(() => setShown(k + 1), 350 + 120 * k));
          later(run, 7000);
        }
      };
      tick();
    };
    run();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [seen, still]);

  return (
    <div ref={ref} className="rounded-well border border-rule bg-paper-2 p-6">
      <div className="flex min-h-14 items-center gap-3 rounded-well border border-rule bg-paper px-4 text-xl">
        <Search />
        <span aria-label={QUERY}>{QUERY.slice(0, typed)}<span className="ml-0.5 inline-block h-[1.1em] w-0.5 animate-blink bg-accent align-[-0.15em]" /></span>
      </div>
      <ul className="m-0 mt-4 grid list-none gap-2 p-0">
        {results.map(([name, by], k) => (
          <li key={name} className={`flex justify-between gap-4 rounded-xl px-4 py-3 transition-[opacity,translate] duration-[420ms] ease-out ${k < shown ? "translate-y-0 opacity-100" : "translate-y-2.5 opacity-0"} ${k === 0 ? "bg-[color-mix(in_oklab,var(--color-accent)_20%,var(--color-paper-3))]" : ""}`}>
            <span>{name}</span><small className="text-muted">{by}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FindDemo() {
  return (
    <section id="find" className="py-[120px] max-sm:py-14">
      <div className="wrap grid items-center gap-8 lg:grid-cols-[5fr_7fr]">
        <Reveal><SearchBox /></Reveal>
        <Reveal delay={1}>
          <h2 className="max-w-[30ch] text-section">Type what you remember.</h2>
          <div className="mt-10 grid gap-6">
            <div className="border-b border-rule pb-6">
              <h3 className="mb-2 text-[1.5rem] leading-tight">1,284 gospel songs</h3>
              <p className="max-w-[65ch] text-ink-2">A built-in list of songs and singers fixes spelling. Only gospel is offered, not pop songs that share a few words.</p>
            </div>
            <div>
              <h3 className="mb-2 text-[1.5rem] leading-tight">Search by one line</h3>
              <p className="max-w-[65ch] text-ink-2">Do not know the title? Type a line. Nnwom checks that the real lyrics contain it before showing the song.</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
