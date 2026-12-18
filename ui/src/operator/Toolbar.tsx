import { Icon, ToolIcon } from "./icons";
import { useDialogs } from "./dialogState";
import { useAudio, useFollow, useFinder } from "./audio";
import { useUi } from "./uiState";
import { useScheduleFiles } from "./ScheduleFiles";
import { useOp } from "./store";

type Tool = { id: string; tool: string; label: string; title: string; soon?: boolean; onClick?: () => void };

const LEFT: Tool[] = [
  { id: "new-song", tool: "new", label: "New", title: "New song", soon: true },
  { id: "save-schedule-button", tool: "save", label: "Save", title: "Save the schedule to a file (Ctrl+S)", soon: true },
  { id: "import-songs", tool: "import", label: "Import", title: "Add songs, pictures or videos", soon: true },
  { id: "open-finder", tool: "web", label: "Web", title: "Search online (F)", soon: true },
  { id: "open-listen", tool: "listen", label: "Listen", title: "Listen to the singing (M)", soon: true },
  { id: "follow", tool: "follow", label: "Auto", title: "Slides move by themselves (A)", soon: true },
  { id: "open-live-type", tool: "type", label: "Type", title: "Type straight to the screen (L)", soon: true },
  { id: "open-countdown", tool: "timer", label: "Timer", title: "Count down to the start", soon: true },
];

const SOON = "This part of the new screen is not ready yet.";

export function Toolbar({ projectorOpen, onProjector, onNew, onImport }: { projectorOpen: boolean; onProjector: () => void; onNew: () => void; onImport: () => void }) {
  const op = useOp();
  const dialogs = useDialogs();
  const files = useScheduleFiles();
  const audio = useAudio();
  const follow = useFollow();
  const finder = useFinder();
  const ui = useUi();
  const live = op.live;
  const canGoLive = Boolean(op.media || op.song?.slides.length);
  const button = (tool: Tool) => (
    <button
      key={tool.id}
      id={tool.id}
      type="button"
      data-tool={tool.tool}
      title={tool.soon ? SOON : tool.title}
      disabled={tool.soon}
      onClick={tool.onClick}
      className={(tool.id === "open-countdown" && live?.countdown_end) || (tool.id === "open-listen" && finder.listening) || (tool.id === "follow" && follow.following) ? "on" : ""}
    >
      <ToolIcon name={tool.tool} />
      <span className="label">{tool.label}</span>
    </button>
  );
  const screen = (id: "logo" | "black" | "clear", label: string, title: string) => (
    <button id={id} type="button" data-tool={id} title={title} className={live?.[id] ? "on" : ""} onClick={() => void op.liveCommand(id)}>
      <ToolIcon name={id} />
      <span className="label">{label}</span>
    </button>
  );
  return (
    <header id="toolbar">
      {LEFT.map((tool) => button(tool.id === "new-song" ? { ...tool, soon: false, onClick: onNew } : tool.id === "import-songs" ? { ...tool, soon: false, onClick: onImport } : tool.id === "open-finder" ? { ...tool, soon: false, onClick: () => audio.openFinder(document.querySelector<HTMLInputElement>("#search")?.value.trim() ?? "") } : tool.id === "open-listen" ? { ...tool, soon: false, onClick: () => void audio.finder.toggleListening() } : tool.id === "follow" ? { ...tool, soon: false, onClick: () => void audio.follower.toggleFollowing() } : tool.id === "open-live-type" ? { ...tool, soon: false, onClick: () => ui.setLiveType(true) } : tool.id === "save-schedule-button" ? { ...tool, soon: false, onClick: () => void files.saveSchedule() } : tool.id === "open-countdown" ? { ...tool, soon: false, onClick: () => dialogs.open("countdown") } : tool))}
      <span className="divider" />
      <a id="open-stage" className="button" href="/stage" target="nnwom-stage" data-tool="stage" title="Stage screen for singers">
        <ToolIcon name="stage" />
        <span className="label">Stage</span>
      </a>
      {button({ id: "open-remote", tool: "remote", label: "Remote", title: "Phone remote", onClick: () => dialogs.open("remote") })}
      {button({ id: "open-settings", tool: "settings", label: "Settings", title: "Settings", onClick: () => dialogs.open("settings") })}
      <span className="spacer" />
      <button id="go-live" type="button" data-tool="golive" title="Show the preview on the projector (Enter)" disabled={!canGoLive} onClick={() => op.goLive()}>
        <ToolIcon name="golive" />
        <span className="label">Go Live</span>
      </button>
      <span className="divider" />
      {screen("logo", "Logo", "Show the logo (G)")}
      {screen("black", "Black", "Black screen (B)")}
      {screen("clear", "Clear", "Hide the words (X)")}
      <span className="divider" />
      <button id="open-projector" type="button" data-tool="live" className={projectorOpen ? "on" : ""} title="Show or close the live screen on the projector" onClick={onProjector}>
        <ToolIcon name="live" />
        <span className="label">Live</span>
      </button>
    </header>
  );
}

export { Icon };
