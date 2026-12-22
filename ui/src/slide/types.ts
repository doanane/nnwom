/** What the server sends for the screen the congregation sees. */

export type Box = { x: number; y: number; w: number; h: number };

export type Theme = {
  background_type?: "color" | "image" | "video";
  background_color?: string;
  background_color2?: string;
  media?: { url: string; kind?: string } | null;
  dim?: number;
  text_color?: string;
  text_size?: number;
  align?: "left" | "center" | "right";
  position?: "top" | "center" | "bottom";
  bold?: boolean;
  italic?: boolean;
  uppercase?: boolean;
  shadow?: boolean;
  outline?: number;
  font?: string;
  transition?: string;
  show_footer?: boolean;
  text_box?: Box | null;
};

export type ShapeKind =
  | "rectangle" | "rounded" | "ellipse" | "triangle" | "diamond"
  | "cross" | "star" | "heart" | "arrow" | "line";

export type Shape = Box & {
  kind: ShapeKind;
  fill?: string;
  stroke?: string;
  stroke_width: number;
  opacity?: number;
  rotate?: number;
};

export type TextBox = Box & {
  text: string;
  color: string;
  size: number;
  align: "left" | "center" | "right";
  bold?: boolean;
  italic?: boolean;
};

export type Decor = Partial<
  Pick<Theme, "text_color" | "text_size" | "align" | "position" | "bold" | "font" | "text_box">
> & {
  background?: {
    url?: string;
    type?: "image" | "video";
    color?: string;
    color2?: string;
    dim?: number;
  };
  shapes?: Shape[];
  texts?: TextBox[];
};

export type MediaState = {
  id?: string;
  name?: string;
  url: string;
  kind: "image" | "video";
  loop?: boolean;
  muted?: boolean;
  paused?: boolean;
  cue?: number;
  at?: number;
};

export type Settings = {
  type?: "settings";
  auto_save_online?: boolean;
  auto_save_schedule?: boolean;
  highlight_words?: boolean;
  scripture_listen?: boolean;
  scripture_confirm?: boolean;
  highlight_color?: string;
  logo_url?: string;
  church_name?: string;
  font_min?: number;
  same_size?: boolean;
  lines_per_slide?: number;
};

export type SlideInfo = {
  section_label: string;
  lines: string[];
  decor?: Decor;
};

/** The live message sent to every screen. */
export type Live = {
  type: "state";
  song_id?: string | null;
  song_updated_at?: string | null;
  slide_index: number;
  slide_count: number;
  title?: string;
  artist?: string;
  credit?: string;
  theme?: Theme;
  current?: SlideInfo | null;
  next?: SlideInfo | null;
  text_size?: number | null;
  black?: boolean;
  clear?: boolean;
  logo?: boolean;
  countdown_end?: string | null;
  countdown_label?: string;
  media?: MediaState | null;
};

/** What a SlideView draws. */
export type Content = {
  theme?: Theme;
  lines?: string[];
  decor?: Decor;
  footer?: string;
  textSize?: number | null;
  black?: boolean;
  clear?: boolean;
  logo?: boolean;
  countdownEnd?: string | null;
  countdownLabel?: string;
  media?: MediaState | null;
  settings?: Settings;
};
