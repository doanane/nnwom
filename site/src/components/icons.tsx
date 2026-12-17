import type { ReactNode } from "react";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function Mark({ className = "size-[30px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect x="3" y="5" width="26" height="17" rx="4" {...line} />
      <path d="M16 9c2.6 2.4 4 4.2 4 6.2a4 4 0 0 1-8 0c0-1.2.5-2 1.4-3 .3 1.2.9 1.7 1.5 1.7C15 12.4 14.8 10.8 16 9z" className="fill-accent" />
      <path d="M11 27h10" {...line} />
    </svg>
  );
}

export function Download() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px]" {...line}>
      <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" />
    </svg>
  );
}

export function Search() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 flex-none text-muted" {...line}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

export function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true" className="mb-6 size-11 text-accent transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:-rotate-6" {...line}>
      {children}
    </svg>
  );
}
