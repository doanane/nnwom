import { useAudio } from "./audio";
import { useUi } from "./uiState";
import { useDialogs } from "./dialogState";
import { useMenu, type MenuItem } from "./Menu";
import { useScheduleFiles } from "./ScheduleFiles";
import { useOp } from "./store";
import { useToast } from "./Toast";
import { useUpdates } from "./Updates";
import { useLayout } from "./Workspace";

type Title = "file" | "edit" | "live" | "view" | "help";
const LINE: MenuItem = { separator: true };

export function MenuBar({ onTab, onProjector, onEdit, onNewSong, online }: { onTab: (tab: string) => void; onProjector: () => void; onEdit: (songId: string) => void; onNewSong: () => void; online: boolean }) {
  const op = useOp();
  const layout = useLayout();
  const dialogs = useDialogs();
  const audio = useAudio();
  const ui = useUi();
  const files = useScheduleFiles();
  const updates = useUpdates();
  const { toast } = useToast();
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
          {
            label: "Use this schedule again today",
            disabled: !op.setlist,
            action: () =>
              void op.changeSetlist("POST", `/setlists/${op.setlist!.id}/copy`).then(() => {
                void op.loadSetlists();
                toast("Copied to today. Nothing is marked as done.");
              }),
          },
          { label: "Delete schedule", disabled: !op.setlist, action: () => document.getElementById("setlist-delete")?.click() },
          LINE, { label: "Service log…", action: () => dialogs.open("log") }, { label: "Settings…", action: () => dialogs.open("settings") }, LINE, { label: "Exit", action: () => void files.exitApp() },
        ];
      case "edit":
        return [
          { label: "Edit the words", disabled: !song, action: () => song && onEdit(song.id) },
          { label: "Add to schedule", disabled: !song, action: () => song && void op.schedule([{ song_id: song.id }]) },
          LINE, { label: "Search songs", hint: "Ctrl+K", action: () => op.focusSearch.current() },
          LINE, { label: "Options…", action: () => dialogs.open("settings") },
        ];
      case "live":
        return [
          { label: "Go Live", hint: "Enter", disabled: !op.media && !song?.slides.length, action: () => op.goLive() },
          { label: "Previous slide", hint: "PageUp", disabled: Boolean(live?.media), action: () => void op.liveCommand("prev") },
          { label: "Next slide", hint: "Space", disabled: Boolean(live?.media), action: () => void op.liveCommand("next") },
          LINE,
          { label: "Logo on Live Output", hint: "G", checked: Boolean(live?.logo), action: () => void op.liveCommand("logo") },
          { label: "Black on Live Output", hint: "B", checked: Boolean(live?.black), action: () => void op.liveCommand("black") },
          { label: "Clear Text on Live Output", hint: "X", checked: Boolean(live?.clear), action: () => void op.liveCommand("clear") },
          LINE, { label: "Automatic slides", hint: "A", action: () => void audio.follower.toggleFollowing() }, { label: "Live typing", hint: "L", action: () => ui.setLiveType(true) }, { label: "Countdown…", action: () => dialogs.open("countdown") },
          { label: "Show a verse…", hint: "V", action: () => dialogs.open("verse") },
          LINE, { label: "Show Live Output", action: onProjector },
        ];
      case "view":
        return [
          { label: "Songs", action: () => onTab("songs") },
          { label: "Bible", action: () => onTab("bible") },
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
      case "help":
        return [
          { label: "Nnwom Help", action: () => dialogs.open("help") },
          { label: "Show Getting Started…", action: () => dialogs.open("tour") },
          LINE,
          {
            label: "Check for Updates…",
            action: () =>
              void updates.check(true).then((found) => {
                if (!found) toast("Could not reach the internet to check.", true);
                else if (found.error) toast(found.error, true);
                else if (!found.newer) toast(`Nnwom ${found.current} is the newest version.`);
              }),
          },
          LINE,
          { label: "About Nnwom…", action: () => dialogs.open("settings", "updates") },
        ];
    }
  };

  const show = (title: Title, element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    openMenu(box.left, box.bottom, items(title), element);
  };

  const titles: [Title, string][] = [["file", "File"], ["edit", "Edit"], ["live", "Live"], ["view", "View"], ["help", "Help"]];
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
      <span className="spacer" />
      <span id="connection" className={online ? "" : "offline"} role="status" title={online ? "Connected" : "Not connected"}>
        {online ? "Connected" : "Reconnecting…"}
      </span>
    </nav>
  );
}
