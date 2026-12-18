/**
 * Make `content` as large as possible inside `box`, between `min` and `max`
 * pixels, without breaking lines. Only if the longest line cannot fit at `min`
 * are lines allowed to wrap. With `wrap`, long lines wrap straight away, so
 * the text can be as large as `max`.
 */
export function fitText(box: HTMLElement, content: HTMLElement, min: number, max: number, wrap = false) {
  const fits = () => content.scrollWidth <= box.clientWidth && content.offsetHeight <= box.clientHeight;
  const largest = (low: number, high: number): number | null => {
    let best: number | null = null;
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
