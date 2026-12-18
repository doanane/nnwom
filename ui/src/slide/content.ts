import type { Content, Decor, Live, Settings, Theme } from "./types";

/** What to draw for the live state sent by the server. */
export function liveContent(state: Live, settings: Settings): Content {
  const first = state.current && state.slide_index === 0;
  const footer =
    first && state.theme?.show_footer
      ? [state.title, state.artist, state.credit].filter(Boolean).join(" · ")
      : "";
  return {
    theme: state.theme,
    lines: state.current?.lines ?? [],
    decor: state.current?.decor,
    footer,
    textSize: state.text_size,
    black: state.black,
    clear: state.clear,
    logo: state.logo,
    countdownEnd: state.countdown_end,
    countdownLabel: state.countdown_label,
    media: state.media,
    settings,
  };
}

/** A message slide has its own background, colours and alignment. */
export function withDecor(theme: Theme = {}, decor: Decor = {}): Theme {
  const look: Theme = { ...theme };
  const back = decor.background;
  if (back) {
    look.background_type = back.url ? back.type : "color";
    look.background_color = back.color;
    look.background_color2 = back.color2 ?? back.color;
    look.media = back.url ? { url: back.url, kind: back.type } : null;
    look.dim = back.dim ?? 30;
  }
  for (const key of ["text_color", "text_size", "align", "position", "bold", "font"] as const) {
    if (decor[key] !== undefined) (look as Record<string, unknown>)[key] = decor[key];
  }
  return look;
}
