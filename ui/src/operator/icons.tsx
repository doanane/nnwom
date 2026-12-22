import type { CSSProperties } from "react";

// One set of line icons, drawn as SVG so they look the same on every computer.
// Paths on a 24 x 24 grid.
const PATHS: Record<string, string> = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7",
  keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M17 10h.01M8 14h8",
  timer: "M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 10v4l2.5 1.5M9 3h6",
  monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
  users:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c2 .7 3.2 2.4 3.5 5.2",
  phone: "M8 3h8v18H8zM11 18h2",
  history: "M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4.5l3 1.5",
  sliders: "M4 7h10M18 7h2M16 5v4M4 17h2M10 17h10M8 15v4",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01",
  music:
    "M9 18V6l10-2v12M6.5 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16.5 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4",
  swatches: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  stop: "M6 6h12v12H6z",
  restart: "M5 12a7 7 0 1 0 2.5-5.4M5 4v4h4",
  repeat: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4",
  volume: "M4 9h3l5-4v14l-5-4H4zM16 9.5a4 4 0 0 1 0 5M18.5 7a7.5 7.5 0 0 1 0 10",
  mute: "M4 9h3l5-4v14l-5-4H4zM16 9.5l5 5M21 9.5l-5 5",
  menu: "M4 7h16M4 12h16M4 17h16",
  book: "M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10",
  previous: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  up: "M5 15l7-7 7 7",
  send: "M4 12h14M13 6l6 6-6 6",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13",
  undo: "M8 7l-4 4 4 4M4 11h10a5 5 0 0 1 0 10h-2",
  queue: "M4 6h12M4 12h8M4 18h8M18 13v8M14 17h8",
  import: "M12 3v12M7 10l5 5 5-5M4 20h16",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.8l-5.3 2.8 1.1-5.8-4.3-4.1 5.9-.8z",
  screen: "M3 5h18v14H3z",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  shrink: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  "eye-off":
    "M4 4l16 16M10 6.2c.6-.1 1.3-.2 2-.2 5 0 8.5 4 9.5 6-.5 1-1.4 2.3-2.7 3.4M6.5 7.8C4.6 9 3.2 10.8 2.5 12c1 2 4.5 6 9.5 6 1.4 0 2.7-.3 3.8-.8M10 10a2.8 2.8 0 0 0 4 4",
};

/** A Bible in a blue tile with a white cross, as in other presentation programs. */
export function BibleBadge({ size = 18 }: { size?: number }) {
  return (
    <svg className="bible-badge" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="bible-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6cb2ff" />
          <stop offset="1" stopColor="#2c63d6" />
        </linearGradient>
      </defs>
      <rect x="2" y="1.5" width="20" height="21" rx="3.5" fill="url(#bible-tile)" />
      <path d="M12 5.5v10M8.5 9h7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M6.5 18.5h11" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

export type IconName = keyof typeof PATHS | (string & {});

export function Icon({ name, className = "", style }: { name: IconName; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={`icon icon-${name} ${className}`} style={style} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The icon for a schedule item or a media tile. */
export const kindIcon = (kind: string) =>
  ({ song: "music", image: "image", video: "film" })[kind as "song"] ?? "music";

// The large coloured pictures on the toolbar buttons, drawn here as SVG.
const screen = (inside: string) =>
  `<rect x="3" y="5" width="26" height="20" rx="1" fill="#f4f4f4" stroke="#2f2f2f"/>` +
  `<path d="M11 29h10l-2-4h-6z" fill="#d0d0d0"/>${inside}`;

const DRAWINGS: Record<string, string> = {
  new:
    `<path d="M8 3h12l6 6v20H8z" fill="#f7f7f7" stroke="#555"/>` +
    `<path d="M20 3v6h6" fill="#cfcfcf" stroke="#555"/>` +
    `<circle cx="10" cy="22" r="7" fill="#3f9d46" stroke="#fff"/>` +
    `<path d="M10 18.5v7M6.5 22h7" stroke="#fff" stroke-width="2"/>`,
  save:
    `<path d="M5 4h19l3 3v21H5z" fill="#5f6b7a" stroke="#2b333d"/>` +
    `<rect x="9" y="4" width="13" height="8" fill="#e9edf2" stroke="#2b333d"/>` +
    `<rect x="18" y="5.500" width="3" height="5" fill="#5f6b7a"/>` +
    `<rect x="9" y="17" width="14" height="11" fill="#f4f4f4" stroke="#2b333d"/>`,
  import:
    `<path d="M3 7h10l3 3h12v17H3z" fill="#4b86bd" stroke="#24486b"/>` +
    `<path d="M3 27l5-13h23l-5 13z" fill="#93c1ea" stroke="#24486b"/>`,
  web:
    `<circle cx="16" cy="16" r="12.5" fill="#2f84c9" stroke="#e8f3fc"/>` +
    `<path d="M3.5 16h25M16 3.5c-9 7-9 18 0 25M16 3.5c9 7 9 18 0 25" ` +
    `fill="none" stroke="#e8f3fc" stroke-width="1.5"/>`,
  listen:
    `<rect x="11.5" y="3" width="9" height="17" rx="4.5" fill="#f1f1f1" stroke="#333"/>` +
    `<path d="M8 15a8 8 0 0 0 16 0M16 23v5M10 28.500h12" fill="none" stroke="#f1f1f1" stroke-width="2.200"/>` +
    `<path d="M12 8h4M12 11h4M12 14h4" stroke="#777"/>`,
  follow:
    `<rect x="2.500" y="6" width="27" height="20" rx="3" fill="#2f84c9" stroke="#e8f3fc"/>` +
    `<path d="M9 11l6 5-6 5M17 11l6 5-6 5" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`,
  type:
    `<rect x="2" y="8" width="28" height="17" rx="2" fill="#ececec" stroke="#333"/>` +
    `<path d="M6 12.500h3M11 12.500h3M16 12.500h3M21 12.500h5M6 16.500h3M11 16.500h3M16 16.500h3M21 16.500h5M9 21h14" ` +
    `stroke="#3d3d3d" stroke-width="2.200"/>`,
  timer:
    `<circle cx="16" cy="17" r="11.500" fill="#f7f7f7" stroke="#333" stroke-width="1.500"/>` +
    `<path d="M13 3h6M16 3v3" stroke="#f7f7f7" stroke-width="2.500"/>` +
    `<path d="M16 17V9.500" stroke="#c23b3b" stroke-width="2"/>` +
    `<path d="M16 17l5 3" stroke="#333" stroke-width="2"/>`,
  stage:
    `<circle cx="11" cy="10" r="5" fill="#f1f1f1" stroke="#333"/>` +
    `<path d="M2 28c0-7 4-11 9-11s9 4 9 11z" fill="#f1f1f1" stroke="#333"/>` +
    `<circle cx="22" cy="11" r="4" fill="#b9d6f0" stroke="#333"/>` +
    `<path d="M20 18c6-2 10 2 10 9h-8c0-4-.500-6-2-9z" fill="#b9d6f0" stroke="#333"/>`,
  remote:
    `<rect x="9" y="3" width="14" height="26" rx="2.500" fill="#2b2b2b" stroke="#f1f1f1" stroke-width="1.500"/>` +
    `<rect x="11.500" y="7" width="9" height="16" fill="#8fc3ee"/>` +
    `<circle cx="16" cy="26" r="1.300" fill="#f1f1f1"/>`,
  settings:
    `<path fill="#e9e9e9" stroke="#333" d="M14 3h4l.700 3.700 2.600 1.100 3.100-2.100 2.900 2.900-2.100 3.100 ` +
    `1.100 2.600 3.700.700v4l-3.700.700-1.100 2.600 2.100 3.100-2.900 2.900-3.100-2.100-2.600 1.100L18 31h-4l-.700-3.700` +
    `-2.600-1.100-3.100 2.100-2.900-2.900 2.100-3.100-1.100-2.600L2 19v-4l3.700-.700 1.100-2.600-2.100-3.100 ` +
    `2.900-2.900 3.100 2.100 2.600-1.100z" transform="translate(1.600 1.200) scale(.9)"/>` +
    `<circle cx="16" cy="16.500" r="4.500" fill="#5c5c5c" stroke="#333"/>`,
  golive:
    `<rect x="3" y="5" width="26" height="22" rx="2" fill="#f4f4f4" stroke="#2f2f2f"/>` +
    `<rect x="5.500" y="7.500" width="21" height="17" fill="#35984a"/>` +
    `<path d="M9 13.500h7V10l8 6-8 6v-3.500H9z" fill="#fff"/>`,
  logo: screen(
    `<path d="M16 8.500l2.100 4.300 4.700.700-3.400 3.300.8 4.700-4.200-2.200-4.200 2.200.8-4.700-3.400-3.300 4.700-.700z" fill="#2f78c4"/>`,
  ),
  black: screen(`<path d="M5.500 22.500L26.500 7.500v15z" fill="#111"/>`),
  clear: screen(`<path d="M7 11h13M7 15h18M7 19h9" stroke="#b6b6b6" stroke-width="1.800"/>`),
  live:
    `<rect x="3" y="5" width="26" height="20" fill="#111" stroke="#f1f1f1" stroke-width="1.500"/>` +
    ["#e8e8e8", "#e6d634", "#35c6d0", "#43b649", "#c445b4", "#d63b3b", "#3552c8"]
      .map((colour, i) => `<rect x="${4.5 + i * 3.3}" y="6.5" width="3.4" height="13" fill="${colour}"/>`)
      .join("") +
    `<path d="M11 29h10l-2-4h-6z" fill="#d0d0d0"/>`,
};

export function ToolIcon({ name }: { name: string }) {
  return (
    <svg
      className="tool-icon"
      viewBox="0 0 32 32"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: DRAWINGS[name] ?? "" }}
    />
  );
}
