import { useEffect, useRef, useState } from "react";
import { asset } from "../lib/assets";
import { useInView } from "../hooks/useInView";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Laptop, Phone, ScreenPanel } from "./Devices";
import { Reveal } from "./Reveal";

const tabs = [
  { id: "operator", name: "The operator screen", text: "Schedule, Preview and Live side by side. Choose a song, check it, press Go Live." },
  { id: "projector", name: "The projector", text: "Words over a picture or a moving background, sized to fit, with a smooth fade between slides." },
  { id: "stage", name: "The stage screen", text: "A screen for the singers that shows the words now and the line that comes next." },
  { id: "phone", name: "The phone remote", text: "Every slide on a phone on the same Wi-Fi. One tap jumps to it, behind a PIN." },
] as const;

const INTERVAL = 7000;

function Visual({ id }: { id: (typeof tabs)[number]["id"] }) {
  switch (id) {
    case "operator":
      return <Laptop className="w-[92%]" src={asset("shots/operator.webp")} alt="The Nnwom operator screen with the schedule, preview and live panels" />;
    case "projector":
      return (
        <div className="grid w-[92%] gap-4">
          <ScreenPanel><img src={asset("shots/projector-sunset.webp")} alt="Amazing Grace over a sunset picture" className="size-full object-cover" /></ScreenPanel>
          <div className="grid grid-cols-2 gap-4">
            <ScreenPanel className="!rounded-[8px]"><img src={asset("shots/projector-notes.webp")} alt="Amazing Grace over golden music notes" className="size-full object-cover" /></ScreenPanel>
            <ScreenPanel className="!rounded-[8px]"><img src={asset("shots/projector-aurora.webp")} alt="Amazing Grace over a teal moving background" className="size-full object-cover" /></ScreenPanel>
          </div>
        </div>
      );
    case "stage":
      return <ScreenPanel className="w-[92%]"><img src={asset("shots/stage.webp")} alt="The stage screen showing the current line, the next line and the time" className="size-full object-cover" /></ScreenPanel>;
    case "phone":
      return (
        <div className="flex w-full items-center justify-center gap-[6%]">
          <Phone kind="ios" className="w-[30%] max-w-[300px]" src={asset("shots/remote-ios.webp")} alt="The phone remote on an iPhone, with slide thumbnails and Previous and Next buttons" />
          <Phone kind="android" className="w-[30%] max-w-[300px] translate-y-6" src={asset("shots/remote-android.webp")} alt="The phone remote on an Android phone, with slide thumbnails and Previous and Next buttons" />
        </div>
      );
  }
}

/** Four real screens of the app, switched by a tab list that also advances by itself. */
export function Showcase() {
  const [active, setActive] = useState(0);
  const [wrapRef, inView] = useInView<HTMLDivElement>(false, "-15% 0px -15% 0px");
  const still = useReducedMotion();
  const paused = useRef(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (still || !inView) return;
    const t = setTimeout(() => { if (!paused.current) setActive((a) => (a + 1) % tabs.length); setTick((n) => n + 1); }, INTERVAL);
    return () => clearTimeout(t);
  }, [active, tick, inView, still]);

  const pick = (i: number) => { setActive(i); setTick((n) => n + 1); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); pick((active + 1) % tabs.length); }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); pick((active + tabs.length - 1) % tabs.length); }
  };

  return (
    <section id="screens" className="py-[120px] max-sm:py-14">
      <div className="wrap">
        <Reveal as="h2" className="max-w-[18ch] text-section">Four screens, one laptop.</Reveal>
        <div
          ref={wrapRef}
          onPointerEnter={() => { paused.current = true; }}
          onPointerLeave={() => { paused.current = false; }}
          className="mt-14 grid items-center gap-10 lg:grid-cols-[4fr_8fr]"
        >
          <div role="tablist" aria-label="Screens" aria-orientation="vertical" onKeyDown={onKey} className="grid gap-1">
            {tabs.map((t, i) => (
              <button
                key={t.id}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={i === active}
                aria-controls={`panel-${t.id}`}
                tabIndex={i === active ? 0 : -1}
                onClick={() => pick(i)}
                className={`relative cursor-pointer rounded-well px-5 py-4 text-left transition-colors duration-300 ease-out ${i === active ? "bg-paper-2" : "hover:bg-paper-2/60"}`}
              >
                <span className={`block font-display text-[1.5625rem] leading-tight transition-colors duration-300 ${i === active ? "text-ink" : "text-muted"}`}>{t.name}</span>
                <span className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${i === active ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <span className="overflow-hidden text-ink-2"><span className="block pt-2">{t.text}</span></span>
                </span>
                {i === active && !still && (
                  <span aria-hidden="true" className="absolute inset-x-5 bottom-0 h-0.5 overflow-hidden rounded bg-rule">
                    <span key={tick} className="block h-full origin-left bg-accent" style={{ animation: `grow ${INTERVAL}ms linear forwards` }} />
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="relative grid min-h-[clamp(300px,42vw,560px)] place-items-center overflow-clip rounded-card border border-rule bg-paper-2 p-6 max-sm:p-3">
            <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_100%,color-mix(in_oklab,var(--color-heat-3)_30%,transparent),transparent_70%)] opacity-[var(--glow)]" />
            {tabs.map((t, i) => (
              <div
                key={t.id}
                role="tabpanel"
                id={`panel-${t.id}`}
                aria-labelledby={`tab-${t.id}`}
                hidden={false}
                className={`col-start-1 row-start-1 grid w-full place-items-center transition-[opacity,translate,scale] duration-700 ease-out ${i === active ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-4 scale-[0.97] opacity-0"}`}
                aria-hidden={i !== active}
              >
                <Visual id={t.id} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
