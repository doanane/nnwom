import { useEffect, useRef, useState } from "react";
import { asset } from "../lib/assets";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Laptop, Phone, ScreenPanel } from "./Devices";

const line1 = ["Amazing", "grace,", "how", "sweet", "the", "sound"];
const line2 = ["That", "saved", "a", "wretch", "like", "me"];
const words = [...line1, ...line2];

/** The laptop, the projector and a phone, standing in depth and following the pointer. */
export function Scene() {
  const rig = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [at, setAt] = useState(-1);

  // pointer parallax: written straight to CSS variables, no re-render
  useEffect(() => {
    if (still) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const move = (e: PointerEvent) => { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; };
    const frame = () => {
      cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
      rig.current?.style.setProperty("--mx", cx.toFixed(3));
      rig.current?.style.setProperty("--my", cy.toFixed(3));
      raf = requestAnimationFrame(frame);
    };
    addEventListener("pointermove", move, { passive: true });
    raf = requestAnimationFrame(frame);
    return () => { removeEventListener("pointermove", move); cancelAnimationFrame(raf); };
  }, [still]);

  // the words light one by one, then the line starts again
  useEffect(() => {
    if (still) { setAt(words.length); return; }
    let i = -1;
    let timer = 0;
    const step = () => {
      setAt(i);
      i += 1;
      if (i > words.length) { i = -1; timer = window.setTimeout(step, 1600); return; }
      timer = window.setTimeout(step, i === words.length ? 1700 : 430);
    };
    timer = window.setTimeout(step, 900);
    return () => clearTimeout(timer);
  }, [still]);

  const word = (w: string, k: number) => {
    const state = k < at ? "text-white" : k === at ? "bg-accent text-accent-ink" : "text-white/45";
    return <span key={k} className={`inline-block rounded-[0.28em] px-[0.12em] transition-[color,background-color] duration-[420ms] ease-out ${state}`}>{w}{" "}</span>;
  };

  return (
    <div className="relative h-[clamp(360px,46vw,620px)] [perspective:1900px] [perspective-origin:50%_40%]" aria-label="The Nnwom operator screen on a laptop, the projector screen and the phone remote" role="group">
      <div ref={rig} className="rig absolute inset-0">
        <div aria-hidden="true" className="layer left-[6%] top-[2%] h-[90%] w-[96%] [transform:translateZ(-160px)] !animate-none bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--color-heat-3)_55%,transparent),transparent)] opacity-[var(--glow)] blur-[30px]" />

        {/* the projector: a moving background with the words lighting as they are sung */}
        <div className="layer left-[34%] top-[-6%] w-[66%] [transform:translateZ(-90px)] [animation-delay:-3s]">
          <ScreenPanel>
            <video className="absolute inset-0 size-full object-cover" src={asset("media/motion-06.mp4")} poster={asset("media/motion-06.jpg")} autoPlay={!still} muted loop playsInline preload="metadata" aria-hidden="true" />
            <div className="absolute inset-0 bg-black/25" />
            <div aria-label="Amazing grace, how sweet the sound, that saved a wretch like me" className="absolute inset-0 grid place-content-center gap-[0.3em] p-[6%] text-center font-sans text-[clamp(0.85rem,1.7vw,1.65rem)] font-medium leading-[1.2] [text-shadow:0_2px_14px_oklch(0%_0_0/0.55)]">
              <span className="block">{line1.map((w, k) => word(w, k))}</span>
              <span className="block">{line2.map((w, k) => word(w, k + line1.length))}</span>
            </div>
            <span className="absolute right-[3%] top-[5%] rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-ink">Live</span>
          </ScreenPanel>
        </div>

        {/* the operator screen, a real screenshot */}
        <Laptop className="layer left-[-6%] top-[26%] w-[78%] [transform:translateZ(20px)] [animation-delay:-1s]" src={asset("shots/operator.webp")} alt="The Nnwom operator screen with Amazing Grace live on a moving background" />

        {/* the phone remote, a real screenshot */}
        <Phone kind="ios" className="layer bottom-[-3%] right-[0%] w-[17%] [transform:translateZ(160px)_rotateY(-6deg)] [animation-delay:-2s]" src={asset("shots/remote-ios.webp")} alt="The Nnwom phone remote showing the slides of Amazing Grace" />
      </div>
    </div>
  );
}
