import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveSocket } from "../lib/socket";
import { useFullscreenToggle } from "../lib/useFullscreenToggle";
import { useKeepAwake } from "../lib/useKeepAwake";
import { liveContent } from "../slide/content";
import { SlideView } from "../slide/SlideView";
import type { Live, Settings } from "../slide/types";

const options = new URLSearchParams(location.search);
const OVERLAY = options.get("mode") === "overlay";
const TRANSPARENT = options.get("transparent") === "1";
const CLOSE_AFTER = 12000;

/** The projector: the slide on the whole screen, and nothing else. */
export function Display() {
  const [state, setState] = useState<Live | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [highlight, setHighlight] = useState<{ line: number; word: number } | null>(null);
  const [hint, setHint] = useState("Drag this window to the projector, then double-click or press F11");
  const [hintGone, setHintGone] = useState(false);
  const [idleMouse, setIdleMouse] = useState(false);
  const live = useRef<Live | null>(null);
  useFullscreenToggle();
  useKeepAwake();

  useEffect(() => {
    document.documentElement.classList.toggle("transparent", TRANSPARENT);
  }, []);

  // While disconnected the last slide stays up: never blank a live screen.
  const online = useLiveSocket((message) => {
    if (message.type === "highlight") {
      const spoken = message as unknown as { song_id: string; slide_index: number; line: number; word: number };
      // Only for the slide on screen: a late message for another slide is ignored.
      if (live.current?.song_id === spoken.song_id && live.current.slide_index === spoken.slide_index) {
        setHighlight(spoken.word < 0 ? null : { line: spoken.line, word: spoken.word });
      }
    } else if (message.type === "settings") setSettings(message as Settings);
    else if (message.type === "state") {
      live.current = message as Live;
      setHighlight(null);
      setState(message as Live);
    }
  });

  // Nnwom was closed: close this window too, after a pause in case it is only
  // restarting. The last slide stays up until then.
  useEffect(() => {
    if (online) return;
    const timer = window.setTimeout(() => window.close(), CLOSE_AFTER);
    return () => window.clearTimeout(timer);
  }, [online]);

  // The Live button of the main window asks whether this screen is open, and can close it.
  useEffect(() => {
    if (OVERLAY || !("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("nnwom-projector");
    channel.onmessage = (event) => {
      if (event.data === "ping") channel.postMessage("here");
      else if (event.data === "close") window.close();
    };
    return () => channel.close();
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const moved = () => {
      setIdleMouse(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdleMouse(true), 2000);
    };
    document.addEventListener("mousemove", moved);
    moved();
    const hide = window.setTimeout(() => setHintGone(true), 6000);
    return () => {
      document.removeEventListener("mousemove", moved);
      window.clearTimeout(timer);
      window.clearTimeout(hide);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("idle-mouse", idleMouse);
  }, [idleMouse]);

  const content = useMemo(() => (state ? liveContent(state, settings) : { settings }), [state, settings]);

  return (
    <>
      <div className="fixed inset-0">
        <SlideView
          content={content}
          overlay={OVERLAY}
          sound={!OVERLAY}
          highlight={highlight}
          onBlocked={() => {
            // Browsers allow sound only after someone has clicked the page.
            setHint("Click this screen to turn the sound on");
            setHintGone(false);
            document.addEventListener("click", () => setHintGone(true), { once: true });
          }}
          className="h-full w-full"
        />
      </div>
      {!OVERLAY && (
        <div
          className={`fixed bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[rgb(40_40_40/0.9)] px-3.5 py-1.5 text-sm text-[#ddd] transition-opacity duration-[600ms] ${
            hintGone ? "pointer-events-none opacity-0" : ""
          }`}
        >
          {hint}
        </div>
      )}
    </>
  );
}
