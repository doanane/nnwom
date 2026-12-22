import type { Decor, Live, Settings, Theme } from "../slide/types";

export type Slide = {
  index: number;
  section_index: number;
  section_label: string;
  section_type: string;
  first_line: number;
  lines: string[];
  in_order: boolean;
  decor?: Decor;
};

export type Song = {
  id: string;
  title: string;
  artist?: string;
  credit?: string;
  status?: string;
  updated_at?: string;
  slides: Slide[];
  theme: Theme & { text_size: number };
  theme_id: string | null;
  look?: Partial<Theme>;
  text_size: number | null;
  lines_used: number;
  lines_per_slide: number | null;
  temporary?: boolean;
  unknown_order: string[];
};

export type MediaItem = {
  id: string;
  name: string;
  kind: "image" | "video";
  url: string;
  size?: number;
};

export type ThemeRow = Theme & { id: string; name: string; is_default: boolean; is_scripture?: boolean; is_presentation?: boolean; kind?: "song" | "scripture" | "presentation"; updated_at?: string };

export type SetlistItem = {
  id: string;
  kind: "song" | "image" | "video";
  song_id?: string | null;
  media_id?: string | null;
  title: string;
  note?: string;
  sung: boolean;
  url?: string;
  status?: string;
  song_kind?: string;
};

export type Setlist = { id: string; name: string; service_date: string; items: SetlistItem[] };
export type SetlistSummary = { id: string; name: string; service_date: string };

/** The live message, with the operator's extra fields. */
export type LiveState = Live & {
  mode?: string;
  temporary?: boolean;
};

export type { Settings };
