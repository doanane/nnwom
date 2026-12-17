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

type PhoneKind = "ios" | "android";

const phone = {
  ios: { aspect: "aspect-[393/852]", screen: "rounded-[12%/5.5%]", body: "rounded-[14.4%/6.6%] p-[2.4%]", bar: "h-[5.5%]", time: "9:41" },
  android: { aspect: "aspect-[412/915]", screen: "rounded-[7.5%/3.4%]", body: "rounded-[9.5%/4.4%] p-[2.2%]", bar: "h-[4.9%]", time: "9:41" },
} as const;

function StatusIcons() {
  return (
    <svg viewBox="0 0 54 12" aria-hidden="true" className="h-[1.1em] w-auto" fill="currentColor">
      <rect x="0" y="7" width="3" height="5" rx="1" /><rect x="5" y="4.5" width="3" height="7.5" rx="1" /><rect x="10" y="2" width="3" height="10" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" />
      <path d="M26 3.2c2.2 0 4.2.9 5.7 2.3l-1.2 1.3A6.6 6.6 0 0 0 26 5a6.6 6.6 0 0 0-4.5 1.8l-1.2-1.3A8.3 8.3 0 0 1 26 3.2zm0 3.7c1.2 0 2.3.5 3.1 1.2L26 11l-3.1-2.9c.8-.7 1.9-1.200 3.100-1.200z" />
      <rect x="36" y="1" width="15" height="10" rx="3" fill="none" stroke="currentColor" strokeWidth="1" /><rect x="37.6" y="2.6" width="10.5" height="6.8" rx="1.6" /><rect x="52" y="4" width="1.6" height="4" rx="0.8" />
    </svg>
  );
}

/** An iPhone or an Android phone showing a real screenshot of the remote. */
export function Phone({ kind = "ios", src, alt, className = "" }: { kind?: PhoneKind; src: string; alt: string; className?: string }) {
  const p = phone[kind];
  const ios = kind === "ios";
  return (
    <div className={`@container relative ${className}`}>
      {/* side buttons */}
      {ios ? (
        <>
          <span aria-hidden="true" className="absolute -left-[0.9%] top-[14%] h-[3.5%] w-[1.2%] rounded-l-sm bg-device-edge" />
          <span aria-hidden="true" className="absolute -left-[0.9%] top-[20%] h-[6.5%] w-[1.2%] rounded-l-sm bg-device-edge" />
          <span aria-hidden="true" className="absolute -left-[0.9%] top-[28.5%] h-[6.5%] w-[1.2%] rounded-l-sm bg-device-edge" />
          <span aria-hidden="true" className="absolute -right-[0.9%] top-[24%] h-[10%] w-[1.2%] rounded-r-sm bg-device-edge" />
        </>
      ) : (
        <>
          <span aria-hidden="true" className="absolute -right-[0.9%] top-[17%] h-[9%] w-[1.2%] rounded-r-sm bg-device-edge" />
          <span aria-hidden="true" className="absolute -right-[0.9%] top-[29%] h-[5%] w-[1.2%] rounded-r-sm bg-device-edge" />
        </>
      )}
      <div className={`bg-device shadow-[inset_0_0_0_1px_var(--color-device-edge),var(--shadow-card)] ${p.body}`}>
        <div className={`relative flex flex-col overflow-hidden bg-device-2 ${p.aspect} ${p.screen}`}>
          <div className={`relative flex flex-none items-center justify-between bg-device-2 px-[7%] text-[3.4cqw] font-medium text-white ${p.bar}`}>
            <span className={ios ? "pl-[2%]" : ""}>{p.time}</span>
            <span className={`flex items-center ${ios ? "pr-[2%]" : ""}`}><StatusIcons /></span>
          </div>
          {ios ? (
            <span aria-hidden="true" className="absolute left-1/2 top-[1.4%] z-10 h-[3.3%] w-[27%] -translate-x-1/2 rounded-full bg-black" />
          ) : (
            <span aria-hidden="true" className="absolute left-1/2 top-[1.6%] z-10 aspect-square w-[3.6%] -translate-x-1/2 rounded-full bg-black" />
          )}
          <img src={src} alt={alt} loading="lazy" decoding="async" className="min-h-0 w-full flex-1 object-cover object-top" />
          {ios && <span aria-hidden="true" className="absolute bottom-[1%] left-1/2 z-10 h-[0.55%] w-[34%] -translate-x-1/2 rounded-full bg-white/80" />}
        </div>
      </div>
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
