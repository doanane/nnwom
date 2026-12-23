import { useEffect, useState } from "react";
import { AssistantTab } from "./AssistantTab";
import { BibleTab } from "./BibleTab";
import { useAudio } from "./audio";
import { MediaTab } from "./MediaTab";
import { MessagesTab } from "./MessagesTab";
import { OnlineTab } from "./OnlineTab";
import { SongsTab } from "./SongsTab";
import { ThemesTab } from "./ThemesTab";
import type { ThemeRow } from "./types";

const TABS = [
  ["songs", "Songs"],
  ["bible", "Bible"],
  ["online", "Online"],
  ["media", "Media"],
  ["themes", "Themes"],
  ["messages", "Presentations"],
  ["assistant", "AI Assistant"],
] as const;

export type TabName = (typeof TABS)[number][0];

/** The bottom area: Songs, Bible, Online, Media, Themes, Presentations and the AI Assistant. */
export function Resources({ tab, onTab, onEdit, onNew, onEditTheme, onEditMessage }: { tab: TabName; onTab: (tab: TabName) => void; onEdit: (songId: string) => void; onNew: () => void; onEditTheme: (theme: ThemeRow | null, kind?: string) => void; onEditMessage: (id: string) => void }) {
  const audio = useAudio();
  const [height, setHeight] = useState(() => Number(localStorage.getItem("nnwom-resources")) || 0);

  // Other parts of the window ask for a library tab.
  useEffect(() => {
    const open = (event: Event) => onTab((event as CustomEvent<TabName>).detail);
    window.addEventListener("nnwom-tab", open);
    return () => window.removeEventListener("nnwom-tab", open);
  }, [onTab]);

  // A place heard aloud opens the Bible tab.
  useEffect(() => {
    const open = () => onTab("bible");
    window.addEventListener("nnwom-bible-go", open);
    return () => window.removeEventListener("nnwom-bible-go", open);
  }, [onTab]);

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
        {tab === "songs" && (
          <SongsTab
            onEdit={onEdit}
            onNew={onNew}
            onSearchOnline={(text) => audio.openFinder(text)}
            onSyncSong={(id) => audio.openSync(id)}
            onAddRecording={(id) => audio.addRecording(id)}
          />
        )}
        {tab === "media" && <MediaTab />}
        {tab === "themes" && <ThemesTab onEdit={onEditTheme} />}
        {tab === "assistant" && <AssistantTab />}
        {tab === "messages" && <MessagesTab onEdit={onEditMessage} />}
        {tab === "online" && <OnlineTab />}
        {tab === "bible" && <BibleTab />}
      </section>
    </>
  );
}
