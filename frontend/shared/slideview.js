// Draws what the congregation sees. The projector and the operator's two
// monitors all use this, so a monitor shows exactly what the projector will.

import { MediaLayer } from "./mediaplayer.js";
import { fitText, h, showLines } from "./ui.js";

const REFERENCE_HEIGHT = 1080; // theme sizes are pixels on a screen this high

/** What to draw for the live state sent by the server. */
export function liveContent(state, settings) {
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
export function withDecor(theme = {}, decor = {}) {
  const look = { ...theme };
  const back = decor.background;
  if (back) {
    look.background_type = back.url ? back.type : "color";
    look.background_color = back.color;
    look.background_color2 = back.color2 ?? back.color;
    look.media = back.url ? { url: back.url, kind: back.type } : null;
    look.dim = back.dim ?? 30;
  }
  for (const key of ["text_color", "text_size", "align", "position", "bold", "font"]) {
    if (decor[key] !== undefined) look[key] = decor[key];
  }
  return look;
}

const SHAPE_PATHS = {
  rectangle: "M0 0H100V100H0Z",
  rounded: "M14 0H86Q100 0 100 14V86Q100 100 86 100H14Q0 100 0 86V14Q0 0 14 0Z",
  ellipse: "M50 0A50 50 0 1 1 49.99 0Z",
  triangle: "M50 0L100 100H0Z",
  diamond: "M50 0L100 50L50 100L0 50Z",
  cross: "M35 0H65V35H100V65H65V100H35V65H0V35H35Z",
  star: "M50 0L63 35L100 38L71 61L80 98L50 78L20 98L29 61L0 38L37 35Z",
  heart: "M50 92C10 62 0 40 0 25C0 8 14 0 27 0C38 0 46 6 50 14C54 6 62 0 73 0C86 0 100 8 100 25C100 40 90 62 50 92Z",
  arrow: "M0 36H62V8L100 50L62 92V64H0Z",
};
const SVG = "http://www.w3.org/2000/svg";

function svg(tag, attributes = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

/** One shape, placed by percentages of the screen. */
export function shapeNode(shape) {
  const box = svg("svg", {
    x: `${shape.x}%`,
    y: `${shape.y}%`,
    width: `${shape.w}%`,
    height: `${shape.h}%`,
    viewBox: "0 0 100 100",
    preserveAspectRatio: "none",
    overflow: "visible",
  });
  const drawn =
    shape.kind === "line"
      ? svg("line", { x1: 0, y1: 50, x2: 100, y2: 50 })
      : svg("path", { d: SHAPE_PATHS[shape.kind] ?? SHAPE_PATHS.rectangle });
  const line = shape.kind === "line";
  drawn.setAttribute("fill", line || !shape.fill ? "none" : shape.fill);
  const stroke = shape.stroke || (line ? shape.fill : "");
  drawn.setAttribute("stroke", stroke || "none");
  drawn.style.strokeWidth = `calc(${Math.max(shape.stroke_width, line ? 4 : 0)} * var(--unit, 1px))`;
  drawn.setAttribute("vector-effect", "non-scaling-stroke");
  drawn.setAttribute("opacity", shape.opacity ?? 1);
  if (shape.rotate) drawn.setAttribute("transform", `rotate(${shape.rotate} 50 50)`);
  box.append(drawn);
  return box;
}

function remaining(end) {
  const seconds = Math.max(0, Math.ceil((Date.parse(end) - Date.now()) / 1000));
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map((n, i) => String(n).padStart(i ? 2 : 1, "0")).join(":");
}

export class SlideView {
  /**
   * `video`: "play" for the projector, "still" shows one frame (saves power).
   * `playMedia` runs a video that is on screen; `sound` lets it be heard.
   */
  constructor(root, options = {}) {
    const { video = "play", overlay = false, sound = false, onBlocked } = options;
    const { playMedia = video === "play" } = options;
    this.root = root;
    this.video = video;
    this.overlay = overlay;
    this.content = {};
    this.background = h("div", { class: "sv-background" });
    this.dim = h("div", { class: "sv-dim" });
    this.shapes = svg("svg", { class: "sv-shapes", width: "100%", height: "100%" });
    this.texts = h("div", { class: "sv-texts" });
    this.text = h("div", { class: "sv-text" });
    this.area = h("div", { class: "sv-area" }, this.text);
    this.footer = h("div", { class: "sv-footer" });
    this.extra = h("div", { class: "sv-extra" });
    this.mediaBox = h("div", { class: "sv-media" });
    this.media = new MediaLayer(this.mediaBox, { play: playMedia, sound, onBlocked });
    this.black = h("div", { class: "sv-black" });
    root.classList.add("slideview");
    root.classList.toggle("overlay", overlay);
    root.append(
      this.background,
      this.dim,
      this.shapes,
      this.texts,
      this.area,
      this.footer,
      this.mediaBox,
      this.extra,
      this.black,
    );
    new ResizeObserver(() => this.layout()).observe(root);
    // Browsers pause videos in hidden windows; carry on when it is seen again.
    // Still pictures have nothing to resume, and many of them come and go.
    if (video === "play" || playMedia) {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) return;
        if (video === "play") {
          this.background.querySelector("video")?.play().catch(() => {});
        }
        this.media.resume();
      });
    }
    document.fonts.load("700 40px 'Noto Sans'", "ɛɔŋ").then(() => this.layout());
  }

  show(content) {
    const before = JSON.stringify(this.content.lines);
    if (content.decor) content = { ...content, theme: withDecor(content.theme, content.decor) };
    this.content = content;
    const { black, clear, logo, countdownEnd } = content;
    // The livestream overlay carries words only, never pictures or videos.
    const media = this.overlay ? null : content.media;
    const screen = black
      ? "black"
      : logo
        ? "logo"
        : countdownEnd
          ? "countdown"
          : content.media && !clear
            ? "media"
            : "words";
    this.root.dataset.screen = screen;
    const words = screen === "words" && !clear ? (content.lines ?? []) : [];
    const marking = Boolean(content.settings?.highlight_words) && content.mode !== "live_type";
    showLines(this.text, words, marking);
    this.text.style.setProperty("--highlight", content.settings?.highlight_color ?? "#ffd400");
    this.footer.textContent = words.length ? (content.footer ?? "") : "";
    this.drawBackground(content.theme ?? {});
    const decorated = screen === "words" && !clear;
    this.drawShapes(decorated ? content.decor?.shapes : []);
    this.drawTexts(decorated ? content.decor?.texts : []);
    this.drawExtra(screen);
    this.media.show(media, screen === "media");
    this.layout();
    const changed = before !== JSON.stringify(content.lines);
    if (changed && content.theme?.transition === "fade" && words.length) {
      this.area.animate([{ opacity: 0 }, { opacity: 1 }], 250);
    }
  }

  /** Colour word `word` of line `line` (the word being sung); -1 for none. */
  highlight(line, word) {
    for (const old of this.text.querySelectorAll(".w.sung")) old.classList.remove("sung");
    if (word < 0) return;
    this.text.children[line]?.querySelectorAll(".w")[word]?.classList.add("sung");
  }

  /** Text boxes placed anywhere on a message slide. */
  drawTexts(texts = []) {
    this.texts.replaceChildren(
      ...texts.map((t) => {
        const box = h("div", { class: "sv-textbox" }, t.text);
        const style = box.style;
        style.left = `${t.x}%`;
        style.top = `${t.y}%`;
        style.width = `${t.w}%`;
        style.height = `${t.h}%`;
        style.color = t.color;
        style.fontSize = `calc(${t.size} * var(--unit, 1px))`;
        style.textAlign = t.align;
        style.fontWeight = t.bold === false ? 400 : 700;
        style.fontStyle = t.italic ? "italic" : "normal";
        style.justifyContent = { left: "flex-start", right: "flex-end" }[t.align] ?? "center";
        return box;
      }),
    );
  }

  drawShapes(shapes = []) {
    this.shapes.replaceChildren(...shapes.map(shapeNode));
  }

  drawBackground(theme) {
    const style = this.background.style;
    const url = theme.media?.url;
    const type = url ? theme.background_type : "color";
    const top = theme.background_color ?? "#000";
    style.background =
      type === "image"
        ? `${top} url("${url}") center / cover no-repeat`
        : `linear-gradient(${top}, ${theme.background_color2 ?? top})`;
    let player = this.background.querySelector("video");
    if (type !== "video" || this.overlay) player?.remove();
    else if (player?.dataset.url !== url) {
      player?.remove();
      // Muted, or the browser refuses to start it.
      player = h("video", { "data-url": url, playsinline: true });
      player.muted = true;
      player.loop = true;
      player.preload = "auto";
      player.autoplay = this.video === "play";
      player.src = this.video === "play" ? url : `${url}#t=0.5`;
      this.background.append(player);
      if (this.video === "play") player.play().catch(() => {});
    }
    this.dim.style.opacity = type === "color" ? 0 : (theme.dim ?? 0) / 100;
  }

  drawExtra(screen) {
    clearInterval(this.ticking);
    this.extra.replaceChildren();
    const { settings = {}, countdownEnd, countdownLabel } = this.content;
    if (screen === "logo") {
      this.extra.append(
        settings.logo_url
          ? h("img", { class: "sv-logo", src: settings.logo_url, alt: "" })
          : h("div", { class: "sv-church" }, settings.church_name ?? ""),
      );
    } else if (screen === "countdown") {
      const clock = h("div", { class: "sv-clock" }, remaining(countdownEnd));
      this.extra.append(h("div", { class: "sv-label" }, countdownLabel ?? ""), clock);
      this.ticking = setInterval(() => {
        clock.textContent = remaining(countdownEnd);
      }, 250);
    }
  }

  /** Style the text for the theme and size it to fit. */
  layout() {
    const theme = this.content.theme ?? {};
    const unit = this.root.clientHeight / REFERENCE_HEIGHT;
    if (!unit) return;
    this.root.style.setProperty("--unit", `${unit}px`);
    this.shapes.style.setProperty("--unit", `${unit}px`);
    // A message slide can move its words to a box of its own.
    const place = this.content.decor?.text_box ?? theme.text_box;
    this.area.style.inset = place
      ? `${place.y}% ${100 - place.x - place.w}% ${100 - place.y - place.h}% ${place.x}%`
      : "";
    const font = `"${theme.font ?? "Noto Sans"}", "Noto Sans", sans-serif`;
    this.root.style.fontFamily = font;
    this.root.style.color = theme.text_color ?? "#fff";
    const text = this.text.style;
    text.fontWeight = theme.bold === false ? 400 : 700;
    text.fontStyle = theme.italic ? "italic" : "normal";
    text.textTransform = theme.uppercase ? "uppercase" : "none";
    text.textAlign = theme.align ?? "center";
    text.textShadow =
      theme.shadow === false ? "none" : "0 0.04em 0.14em rgb(0 0 0 / 0.8)";
    text.webkitTextStroke = theme.outline ? `${theme.outline * 2 * unit}px #000` : "0";
    this.area.style.justifyContent =
      { left: "flex-start", right: "flex-end" }[theme.align] ?? "center";
    this.area.style.alignItems = this.overlay
      ? "flex-end"
      : ({ top: "flex-start", bottom: "flex-end" }[theme.position] ?? "center");
    if (!this.text.childElementCount) return;

    const chosen = this.content.textSize; // a size set for this one song
    const largest = (chosen ?? theme.text_size ?? 100) * unit;
    const smallest = Math.min((this.content.settings?.font_min ?? 32) * unit, largest);
    const same = this.content.settings?.same_size !== false;
    fitText(this.area, this.text, smallest, largest, Boolean(chosen) || same);
  }
}
