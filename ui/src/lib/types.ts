/** What the laptop sends and answers to the phone remote. */

export type Slide = {
  index: number;
  section_label: string;
  lines: string[];
  in_order: boolean;
};

export type Follow = { on?: boolean; paused?: boolean; text?: string };

export type LiveState = {
  type: "state";
  title?: string;
  media?: { id: string; name: string } | null;
  current?: { section_label: string; lines: string[] } | null;
  next?: { lines: string[] } | null;
  slide_index: number;
  slide_count: number;
  black?: boolean;
  clear?: boolean;
  logo?: boolean;
  song_id?: string | null;
  song_updated_at?: string | null;
};

export type SlidesAnswer = { slides: Slide[]; song_id: string | null; follow?: Follow };

export type ScheduleItem = {
  id: string;
  title: string;
  kind: string;
  song_id?: string | null;
  media_id?: string | null;
  sung?: boolean;
};

export type ScheduleAnswer = {
  id: string | null;
  name: string;
  service_date: string;
  items: ScheduleItem[];
};

export type SongHit = { song_id: string; title: string; artist?: string };

export type ServerMessage =
  | LiveState
  | ({ type: "follow" } & Follow)
  | { type: "songs" }
  | { type: string };
