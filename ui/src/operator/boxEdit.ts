/** Moving and resizing a box on a slide, with the yellow guides that show when it meets the middle or an edge. */
export type Box = { x: number; y: number; w: number; h: number };
export type Guides = { v: number[]; h: number[] };

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const LINES = [0, 50, 100]; // the edges and the middle of the slide, in percent
const NEAR = 1.2; // how close counts as meeting a line

const round = (n: number) => Math.round(n * 10) / 10;

/** The smallest nudge that puts one of `points` on a line, and the line it lands on. */
function pull(points: number[]): { shift: number; line: number | null } {
  let best = { shift: 0, line: null as number | null };
  let gap = NEAR;
  for (const point of points) {
    for (const line of LINES) {
      if (Math.abs(line - point) < gap) {
        gap = Math.abs(line - point);
        best = { shift: line - point, line };
      }
    }
  }
  return best;
}

/** Where a box ends up when dragged by (dx, dy) percent from `start`, and the guides to draw. */
export function dragBox(start: Box, mode: string, dx: number, dy: number, least: { w: number; h: number }, snap: boolean): { box: Box; guides: Guides } {
  let { x, y, w, h } = start;
  const guides: Guides = { v: [], h: [] };
  const mark = (list: number[], line: number | null) => line !== null && list.push(line);

  if (mode === "move") {
    x = start.x + dx;
    y = start.y + dy;
    if (snap) {
      const px = pull([x, x + w / 2, x + w]);
      const py = pull([y, y + h / 2, y + h]);
      x += px.shift;
      y += py.shift;
      mark(guides.v, px.line);
      mark(guides.h, py.line);
    }
    x = Math.max(0, Math.min(100 - w, x));
    y = Math.max(0, Math.min(100 - h, y));
  } else {
    // The sides that move: east and south push out, west and north pull in.
    let right = start.x + start.w;
    let bottom = start.y + start.h;
    let left = start.x;
    let top = start.y;
    if (mode.includes("e")) right += dx;
    if (mode.includes("w")) left += dx;
    if (mode.includes("s")) bottom += dy;
    if (mode.includes("n")) top += dy;
    if (snap) {
      if (mode.includes("e")) { const p = pull([right]); right += p.shift; mark(guides.v, p.line); }
      if (mode.includes("w")) { const p = pull([left]); left += p.shift; mark(guides.v, p.line); }
      if (mode.includes("s")) { const p = pull([bottom]); bottom += p.shift; mark(guides.h, p.line); }
      if (mode.includes("n")) { const p = pull([top]); top += p.shift; mark(guides.h, p.line); }
    }
    right = Math.min(100, right);
    bottom = Math.min(100, bottom);
    left = Math.max(0, left);
    top = Math.max(0, top);
    if (mode.includes("e")) right = Math.max(right, start.x + least.w);
    if (mode.includes("w")) left = Math.min(left, start.x + start.w - least.w);
    if (mode.includes("s")) bottom = Math.max(bottom, start.y + least.h);
    if (mode.includes("n")) top = Math.min(top, start.y + start.h - least.h);
    x = left;
    y = top;
    w = right - left;
    h = bottom - top;
  }
  return { box: { x: round(x), y: round(y), w: round(w), h: round(h) }, guides };
}
