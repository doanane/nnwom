import { useEffect, useRef } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

type Dot = { x: number; y: number; r: number; v: number; s: number; a: number; c: string; p: number };

/** Sparks that rise behind the hero. Colours are read from the theme tokens. */
export function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || still) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(document.documentElement);
    const colours = ["--color-heat-3", "--color-heat-4", "--color-heat-5"].map((v) => css.getPropertyValue(v).trim());
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0, h = 0, dots: Dot[] = [], visible = true, raf = 0;

    const spawn = (anywhere: boolean): Dot => ({
      x: Math.random() * w, y: anywhere ? Math.random() * h : h + 10,
      r: (Math.random() * 1.6 + 0.5) * dpr, v: Math.random() * 0.45 + 0.15, s: Math.random() * 0.6 - 0.3,
      a: Math.random() * 0.6 + 0.2, c: colours[Math.floor(Math.random() * colours.length)], p: Math.random() * 6.28,
    });
    const size = () => {
      const r = canvas.getBoundingClientRect();
      w = canvas.width = r.width * dpr; h = canvas.height = r.height * dpr;
      dots = Array.from({ length: Math.round((r.width * r.height) / 22000) }, () => spawn(true));
    };
    size();
    window.addEventListener("resize", size);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(canvas);

    const draw = (t: number) => {
      if (visible) {
        ctx.clearRect(0, 0, w, h);
        for (const d of dots) {
          d.y -= d.v * dpr; d.x += Math.sin(t / 1800 + d.p) * 0.35 + d.s * 0.2;
          if (d.y < -10) Object.assign(d, spawn(false));
          ctx.globalAlpha = d.a * Math.min(1, d.y / (h * 0.6)) * (0.6 + 0.4 * Math.sin(t / 700 + d.p));
          ctx.fillStyle = d.c;
          ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.283); ctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); io.disconnect(); };
  }, [still]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full" />;
}
