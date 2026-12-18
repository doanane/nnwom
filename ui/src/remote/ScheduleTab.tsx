import { useEffect, useState } from "react";
import type { ApiError, RemoteApi } from "../lib/api";
import type { LiveState, ScheduleAnswer } from "../lib/types";

export function ScheduleTab({
  api,
  live,
  stamp,
  tap,
  guard,
}: {
  api: RemoteApi;
  live: LiveState | null;
  stamp: number;
  tap: (action: string, extra?: object) => void;
  guard: (failure: unknown) => ApiError;
}) {
  const [schedule, setSchedule] = useState<ScheduleAnswer | null>(null);

  useEffect(() => {
    let current = true;
    api
      .get<ScheduleAnswer>("schedule")
      .then((answer) => current && setSchedule(answer))
      .catch(guard);
    return () => {
      current = false;
    };
  }, [api, guard, stamp]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 py-1.5">
      <h2 className="mx-1 mb-0 mt-1 text-base font-normal text-[#a3a3a3]">
        {schedule?.id ? `${schedule.name} · ${schedule.service_date}` : ""}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {schedule && schedule.items.length === 0 && (
          <li className="px-2 py-[18px] text-center text-dim">Nothing in the schedule yet.</li>
        )}
        {schedule?.items.map((item) => {
          const isLive =
            (item.song_id && item.song_id === live?.song_id) ||
            (item.media_id && item.media_id === live?.media?.id);
          return (
            <li
              key={item.id}
              onClick={() => tap("item", { item_id: item.id })}
              className={`flex items-center gap-2.5 rounded-md border-2 px-3 py-3 text-[1.05rem] ${
                isLive ? "border-blue bg-blue-deep" : "border-transparent bg-well"
              }`}
            >
              <span className={item.sung ? "text-[#8a8a8a] line-through" : ""}>{item.title}</span>
              {item.kind !== "song" && (
                <span className="flex-none rounded bg-key px-1.5 py-0.5 text-[0.7rem] uppercase">{item.kind}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
