// Small helpers shared by every screen.

/** Build an element: h("button", { class: "x", onclick: go }, "Label"). */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "class") element.className = value;
    else if (value === true) element.setAttribute(name, "");
    else if (value !== false && value != null) element.setAttribute(name, value);
  }
  element.append(...children.filter((child) => child != null && child !== false));
  return element;
}

/** Replace everything in `target`, skipping parts that are switched off. */
export function fill(target, ...children) {
  target.replaceChildren(...children.filter((child) => child != null && child !== false));
}

/** Fill `target` with one element per lyric line. */
export function showLines(target, lines, byWord = false) {
  target.replaceChildren(
    ...lines.map((line) =>
      h(
        "div",
        { class: "line" },
        // One element for each word, so that the word being sung can have a colour.
        ...(byWord
          ? line.split(/(\s+)/).map((part) => (part.trim() ? h("span", { class: "w" }, part) : part))
          : [line]),
      ),
    ),
  );
}

/**
 * Make `content` as large as possible inside `box`, between `min` and `max`
 * pixels, without breaking lines. Only if the longest line cannot fit at `min`
 * are lines allowed to wrap. With `wrap`, long lines wrap straight away, so
 * the text can be as large as `max`.
 */
export function fitText(box, content, min, max, wrap = false) {
  const fits = () =>
    content.scrollWidth <= box.clientWidth && content.offsetHeight <= box.clientHeight;
  const largest = (low, high) => {
    let best = null;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      content.style.fontSize = `${middle}px`;
      if (fits()) {
        best = middle;
        low = middle + 1;
      } else high = middle - 1;
    }
    return best;
  };

  content.style.whiteSpace = "nowrap";
  content.style.width = "max-content";
  let size = wrap ? null : largest(Math.round(min), Math.round(max));
  if (size === null) {
    content.style.whiteSpace = "normal";
    content.style.width = "100%";
    // Showing every word matters more than the minimum size.
    size = largest(Math.round(min), Math.round(max)) ?? largest(6, Math.round(min)) ?? 6;
  }
  content.style.fontSize = `${size}px`;
}

/** Keep the screen from sleeping, where the browser allows it. */
export function keepAwake() {
  const request = () => navigator.wakeLock?.request("screen").catch(() => {});
  request();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) request();
  });
}
