import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type RemoteApi } from "../lib/api";
import { useLiveSocket } from "../lib/socket";
import type { Follow, LiveState, Slide, SlidesAnswer } from "../lib/types";
import { useKeepAwake } from "../lib/useKeepAwake";
import { useStored } from "../lib/useStored";
import { AutoTab } from "./AutoTab";
import { BibleTab } from "./BibleTab";
import { ScheduleTab } from "./ScheduleTab";
import { SlidesTab, type View } from "./SlidesTab";
import { SongsTab } from "./SongsTab";

type Tab = "slides" | "schedule" | "songs" | "bible" | "auto";
const TABS: [Tab, string][] = [
  ["slides", "Slides"],
  ["schedule", "Schedule"],
  ["songs", "Songs"],
  ["bible", "Bible"],
  ["auto", "Auto"],
];

const CHANGED = "The PIN has changed. Enter the new one.";

export function Remote({ api, onLoggedOut }: { api: RemoteApi; onLoggedOut: (message: string) => void }) {
  const [live, setLive] = useState<LiveState | null>(null);
  const [follow, setFollow] = useState<Follow>({});
  const [slides, setSlides] = useState<Slide[]>([]);
  const [tab, setTab] = useState<Tab>("slides");
  const [view, setView] = useStored("nnwom-remote-view", "both");
  const [error, setError] = useState("");
  const [scheduleStamp, setScheduleStamp] = useState(0);
  const queue = useRef(Promise.resolve());
  useKeepAwake();

  const online = useLiveSocket((message) => {
    if (message.type === "state") setLive(message as LiveState);
    else if (message.type === "follow") setFollow(message as Follow);
    else if (message.type === "songs") setScheduleStamp((n) => n + 1);
  });

  /** A call that sends the phone back to the PIN screen if the PIN changed. */
  const guard = useCallback(
    (failure: unknown) => {
      if (failure instanceof ApiError && failure.status === 401) onLoggedOut(CHANGED);
      return failure instanceof ApiError ? failure : new ApiError("Something went wrong.", 0);
    },
    [onLoggedOut],
  );

  /** Send taps one after another, so slow Wi-Fi cannot swap their order. */
  const tap = useCallback(
    (action: string, extra: object = {}) => {
      navigator.vibrate?.(25);
      queue.current = queue.current.then(async () => {
        setError("");
        try {
          await api.post("command", { action, ...extra });
        } catch (failure) {
          const known = guard(failure);
          if (known.status !== 401) {
            setError(known.status ? known.message : "Not sent. Check the Wi-Fi.");
          }
        }
      });
    },
    [api, guard],
  );

  // The slides are fetched again when the song changes or is edited.
  const stamp = live ? `${live.song_id}|${live.song_updated_at}` : "";
  useEffect(() => {
    let current = true;
    api
      .get<SlidesAnswer>("slides")
      .then((answer) => {
        if (!current) return;
        setSlides(answer.slides);
        if (answer.follow) setFollow(answer.follow);
      })
      .catch(guard);
    return () => {
      current = false;
    };
  }, [api, guard, stamp]);

  return (
    <div className="flex h-dvh flex-col">
      {!online && <div className="bg-red p-2 text-center font-bold">Reconnecting to the laptop…</div>}
      <header className="px-3 pt-2 text-center">
        <div className="truncate font-bold">{live?.media?.name ?? live?.title ?? "Nothing is on screen"}</div>
        <div className="min-h-[1.2em] text-[0.85rem] text-gold">
          {live?.media
            ? "Picture or video on screen"
            : live?.current
              ? `${live.current.section_label} · slide ${live.slide_index + 1} of ${live.slide_count}`
              : ""}
        </div>
      </header>
      <p role="alert" className="m-0 min-h-[1.2em] text-center text-sm text-warn">{error}</p>

      <main className="flex min-h-0 flex-1 flex-col">
        {tab === "slides" && (
          <SlidesTab live={live} slides={slides} view={view as View} onView={setView} tap={tap} />
        )}
        {tab === "schedule" && (
          <ScheduleTab api={api} live={live} stamp={scheduleStamp} tap={tap} guard={guard} />
        )}
        {tab === "songs" && (
          <SongsTab
            api={api}
            guard={guard}
            onShow={(id) => {
              tap("song", { song_id: id });
              setTab("slides");
            }}
          />
        )}
        {tab === "bible" && <BibleTab api={api} guard={guard} onShown={() => setTab("slides")} />}
        {tab === "auto" && <AutoTab follow={follow} tap={tap} />}
      </main>

      <nav className="grid grid-cols-5 gap-px bg-edge pb-[env(safe-area-inset-bottom)]">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[52px] text-[0.95rem] font-bold short:min-h-10 ${
              tab === id ? "bg-blue" : "bg-bar"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
