import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fitText } from "../lib/fit";
import { useLiveSocket } from "../lib/socket";
import { useFullscreenToggle } from "../lib/useFullscreenToggle";
import { useKeepAwake } from "../lib/useKeepAwake";
import type { Live } from "../slide/types";

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <time className="text-[7vh] font-bold [font-variant-numeric:tabular-nums]">
      {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </time>
  );
}

/** What the projector is doing, so singers know why they see words it does not. */
function projectorNotice(state: Live | null, connected: boolean): string {
  if (!connected) return "Reconnecting…";
  if (state?.black) return "Projector is black";
  if (state?.logo) return "Projector shows the logo";
  if (state?.countdown_end) return "Projector shows a countdown";
  if (state?.media && !state.clear) {
    return `Projector shows a ${state.media.kind === "video" ? "video" : "picture"}`;
  }
  if (state?.clear) return "Words hidden on projector";
  return "";
}

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => <div key={i}>{line}</div>);
}

/** The screen the singers and the band look at: the words now, and the next. */
export function Stage() {
  const [state, setState] = useState<Live | null>(null);
  const [height, setHeight] = useState(window.innerHeight);
  const [fonts, setFonts] = useState(0);
  const nowArea = useRef<HTMLElement>(null);
  const now = useRef<HTMLDivElement>(null);
  const nextArea = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLDivElement>(null);
  useFullscreenToggle();
  useKeepAwake();

  const connected = useLiveSocket((message) => {
    if (message.type === "state") setState(message as Live);
  });

  useEffect(() => {
    const resize = () => setHeight(window.innerHeight);
    window.addEventListener("resize", resize);
    void document.fonts.load("700 48px 'Noto Sans'", "ɛɔŋ").then(() => setFonts(1));
    return () => window.removeEventListener("resize", resize);
  }, []);

  useLayoutEffect(() => {
    if (now.current?.childElementCount && nowArea.current) {
      fitText(nowArea.current, now.current, height * 0.05, height * 0.22);
    }
    if (next.current?.childElementCount && nextArea.current) {
      fitText(nextArea.current, next.current, height * 0.035, height * 0.09);
    }
  }, [state, height, fonts]);

  const notice = projectorNotice(state, connected);
  const label = state?.next ? `Next: ${state.next.section_label}` : state?.current ? "End of song" : "";

  // Singers keep seeing the words even when the projector is black.
  return (
    <div className="flex h-full flex-col overflow-hidden bg-black text-white">
      <header className="flex items-center justify-between gap-[2vw] border-b-2 border-[#333] px-[2vw] py-[1vh]">
        <div className="flex min-w-0 gap-[1.5vw] whitespace-nowrap text-[4vh]">
          <span className="font-bold text-[#ffc94d]">{state?.current?.section_label ?? ""}</span>
          <span className="truncate text-[#aaa]">{state?.title ?? ""}</span>
        </div>
        {notice && (
          <span className="whitespace-nowrap rounded-md bg-[#b3261e] px-[1vw] text-[3.5vh] font-bold">{notice}</span>
        )}
        <Clock />
      </header>
      <main ref={nowArea} className="m-[2vh_3vw] flex min-h-0 flex-1 items-center justify-center">
        <div ref={now} className="text-center font-bold leading-[1.3]">
          <Lines lines={state?.current?.lines ?? []} />
        </div>
      </main>
      <footer className="flex h-[28vh] flex-col border-t-2 border-[#333] px-[3vw] pb-[2vh] pt-[1vh] text-[#ffe08a]">
        <div className="text-[2.8vh] uppercase text-[#888]">{label}</div>
        <div ref={nextArea} className="flex min-h-0 flex-1 items-center justify-center">
          <div ref={next} className="text-center font-bold leading-[1.3]">
            <Lines lines={state?.next?.lines ?? []} />
          </div>
        </div>
      </footer>
    </div>
  );
}
