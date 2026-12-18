import type { Follow } from "../lib/types";

export function AutoTab({ follow, tap }: { follow: Follow; tap: (action: string) => void }) {
  const on = Boolean(follow.on);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 py-1.5">
      <p className="my-2 min-h-[2.4em] text-center">
        {on ? follow.text || "Automatic slides are on." : "Automatic slides are off."}
      </p>
      <button type="button" className={`key min-h-16 ${on ? "bg-red" : "bg-blue"}`} onClick={() => tap("auto")}>
        {on ? "Stop automatic slides" : "Start automatic slides"}
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="key min-h-16" disabled={!on} onClick={() => tap("auto_pause")}>
          {follow.paused ? "Resume" : "Pause"}
        </button>
        <button type="button" className="key min-h-16" disabled={!on} onClick={() => tap("auto_sync")}>Sync</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="key min-h-16" disabled={!on} onClick={() => tap("auto_back")}>&minus;5s</button>
        <button type="button" className="key min-h-16" disabled={!on} onClick={() => tap("auto_forward")}>+5s</button>
      </div>
      <p className="text-center text-[0.85rem] text-dim">
        Start it as the music starts. +5s when the slides are late, &minus;5s when too early, Sync when this slide's first line is being sung now.
      </p>
    </div>
  );
}
