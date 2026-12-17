import type { ReactNode } from "react";

/** A laptop showing a real screenshot of the app. */
export function Laptop({ src, alt, className = "", children }: { src: string; alt: string; className?: string; children?: ReactNode }) {
  return (
    <div className={className}>
      <div className="rounded-t-[1.1rem] bg-device p-[1.4%] shadow-[inset_0_0_0_1px_var(--color-device-edge),var(--shadow-card)]">
        <div className="relative aspect-[16/10] overflow-hidden rounded-[6px] bg-device-2">
          <img src={src} alt={alt} loading="lazy" decoding="async" className="size-full object-cover object-top" />
          {children}
        </div>
      </div>
      <div className="relative mx-[-3.5%] h-3.5 rounded-b-[1.1rem] bg-gradient-to-b from-device-edge to-device shadow-[0_26px_30px_-24px_oklch(25%_0.03_40/0.5)]">
        <span className="absolute left-1/2 top-0 h-1 w-[16%] -translate-x-1/2 rounded-b-md bg-device-2" />
      </div>
    </div>
  );
}

/** A phone showing a real screenshot of the remote. */
export function Phone({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`relative rounded-[2rem] bg-device p-[3.2%] shadow-[inset_0_0_0_1px_var(--color-device-edge),var(--shadow-card)] ${className}`}>
      <span aria-hidden="true" className="absolute left-1/2 top-[1.6%] z-10 h-[1.6%] w-[26%] -translate-x-1/2 rounded-full bg-device" />
      <img src={src} alt={alt} loading="lazy" decoding="async" className="aspect-[390/844] w-full rounded-[1.5rem] bg-device-2 object-cover object-top" />
    </div>
  );
}

/** A projector screen: a flat panel with a soft edge, showing a real screenshot or video. */
export function ScreenPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative aspect-video overflow-hidden rounded-[14px] bg-device-2 shadow-[0_0_0_6px_var(--color-device),0_0_0_7px_var(--color-device-edge),var(--shadow-card)] ${className}`}>
      {children}
    </div>
  );
}
