import { useAudio } from "./audio";
import { useUi } from "./uiState";
import { useDialogs } from "./dialogState";
import { useMenu, type MenuItem } from "./Menu";
import { useScheduleFiles } from "./ScheduleFiles";
import { useOp } from "./store";
import { useLayout } from "./Workspace";

type Title = "file" | "edit" | "live" | "view";
const LINE: MenuItem = { separator: true };

export function MenuBar({ onTab, onProjector, onEdit, onNewSong, online }: { onTab: (tab: string) => void; onProjector: () => void; onEdit: (songId: string) => void; onNewSong: () => void; online: boolean }) {
  const op = useOp();
  const layout = useLayout();
  const dialogs = useDialogs();
  const audio = useAudio();
  const ui = useUi();
  const files = useScheduleFiles();
  const { openMenu, closeMenu, openBy } = useMenu();
  const open = openBy?.getAttribute("data-title") ?? null;

  const items = (title: Title): MenuItem[] => {
    const live = op.live;
    const song = op.song;
    switch (title) {
      case "file":
        return [
          { label: "New song", action: onNewSong }, { label: "Import files…", action: () => document.getElementById("import-file")?.click() }, LINE,
          { label: "New schedule", action: () => document.getElementById("setlist-new")?.click() },
          { label: "Save schedule", hint: "Ctrl+S", disabled: !op.setlist, action: () => void files.saveSchedule() }, { label: "Save schedule as…", disabled: !op.setlist, action: () => void files.saveSchedule({ saveAs: true }) }, { label: "Open schedule…", action: () => void files.openScheduleDialog() },
          { label: "Delete schedule", disabled: !op.setlist, action: () => document.getElementById("setlist-delete")?.click() },
          LINE, { label: "Service log…", action: () => dialogs.open("log") }, { label: "Settings…", action: () => dialogs.open("settings") }, LINE, { label: "Exit", action: () => void files.exitApp() },
        ];
      case "edit":
        return [
          { label: "Edit the words", disabled: !song, action: () => song && onEdit(song.id) },
          { label: "Add to schedule", disabled: !song, action: () => song && void op.schedule([{ song_id: song.id }]) },
          LINE, { label: "Search songs", hint: "Ctrl+K", action: () => op.focusSearch.current() },
        ];
      case "live":
        return [
          { label: "Go Live", hint: "Enter", disabled: !op.media && !song?.slides.length, action: () => op.goLive() },
          { label: "Previous slide", hint: "PageUp", disabled: Boolean(live?.media), action: () => void op.liveCommand("prev") },
          { label: "Next slide", hint: "Space", disabled: Boolean(live?.media), action: () => void op.liveCommand("next") },
          LINE,
          { label: "Logo", hint: "G", checked: Boolean(live?.logo), action: () => void op.liveCommand("logo") },
          { label: "Black", hint: "B", checked: Boolean(live?.black), action: () => void op.liveCommand("black") },
          { label: "Clear", hint: "X", checked: Boolean(live?.clear), action: () => void op.liveCommand("clear") },
          LINE, { label: "Automatic slides", hint: "A", action: () => void audio.follower.toggleFollowing() }, { label: "Live typing", hint: "L", action: () => ui.setLiveType(true) }, { label: "Countdown…", action: () => dialogs.open("countdown") },
          LINE, { label: "Open the live screen", action: onProjector },
        ];
      case "view":
        return [
          { label: "Songs", action: () => onTab("songs") },
          { label: "Online", action: () => onTab("online") },
          { label: "Media", action: () => onTab("media") },
          { label: "Themes", action: () => onTab("themes") },
          LINE,
          { label: "Preview panel", checked: layout.previewShown, action: () => layout.setPreviewShown(!layout.previewShown) },
          { label: "Reset layout", action: layout.reset },
          LINE,
          { label: "Stage screen", action: () => document.getElementById("open-stage")?.click() },
          { label: "Phone remote", action: () => dialogs.open("remote") },
        ];
    }
  };

  const show = (title: Title, element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    openMenu(box.left, box.bottom, items(title), element);
  };

  const titles: [Title, string][] = [["file", "File"], ["edit", "Edit"], ["live", "Live"], ["view", "View"]];
  return (
    <nav id="menubar" aria-label="Menu">
      {titles.map(([id, label]) => (
        <button
          key={id}
          type="button"
          data-menu=""
          data-title={id}
          className={open === id ? "open" : ""}
          onClick={(event) => (open === id ? closeMenu() : show(id, event.currentTarget))}
          onPointerEnter={(event) => {
            // With one menu open, pointing at the next title opens that one.
            if (open && open !== id) show(id, event.currentTarget);
          }}
        >
          {label}
        </button>
      ))}
      <button type="button" onClick={() => dialogs.open("help")}>Help</button>
      <span className="spacer" />
      <span id="connection" className={online ? "" : "offline"} role="status" title={online ? "Connected" : "Not connected"}>
        {online ? "Connected" : "Reconnecting…"}
      </span>
    </nav>
  );
}
