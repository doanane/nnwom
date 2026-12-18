import { useEffect, useState } from "react";

const TABS = [
  ["songs", "Songs"],
  ["online", "Online"],
  ["media", "Media"],
  ["themes", "Themes"],
  ["messages", "Presentations"],
  ["assistant", "AI Assistant"],
] as const;

export type TabName = (typeof TABS)[number][0];

/** The bottom area: Songs, Online, Media, Themes, Presentations and the AI Assistant. */
export function Resources({ tab, onTab }: { tab: TabName; onTab: (tab: TabName) => void }) {
  const [height, setHeight] = useState(() => Number(localStorage.getItem("nnwom-resources")) || 0);

  useEffect(() => {
    if (height) document.documentElement.style.setProperty("--resources", `${height}px`);
  }, [height]);

  // Drag the dividing line to give the library more or less room.
  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const limited = Math.max(150, Math.min(innerHeight - e.clientY, innerHeight - 300));
      localStorage.setItem("nnwom-resources", String(limited));
      setHeight(limited);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", () => handle.removeEventListener("pointermove", move), { once: true });
  };

  return (
    <>
      <div id="splitter" title="Drag to resize" onPointerDown={drag} />
      <section id="resources" aria-label="Library">
        <div id="tabbar">
          <nav id="tabs">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => onTab(id)}>
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="tab">
          <div className="empty">
            <span>The {TABS.find(([id]) => id === tab)![1]} tab is not in the new screen yet.</span>
          </div>
        </div>
      </section>
    </>
  );
}
