import type { Shape } from "./types";

const PATHS: Record<string, string> = {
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

/** One shape, placed by percentages of the screen. */
export function ShapeNode({ shape }: { shape: Shape }) {
  const line = shape.kind === "line";
  const stroke = shape.stroke || (line ? shape.fill : "");
  const common = {
    fill: line || !shape.fill ? "none" : shape.fill,
    stroke: stroke || "none",
    style: { strokeWidth: `calc(${Math.max(shape.stroke_width, line ? 4 : 0)} * var(--unit, 1px))` },
    vectorEffect: "non-scaling-stroke" as const,
    opacity: shape.opacity ?? 1,
    transform: shape.rotate ? `rotate(${shape.rotate} 50 50)` : undefined,
  };
  return (
    <svg
      x={`${shape.x}%`}
      y={`${shape.y}%`}
      width={`${shape.w}%`}
      height={`${shape.h}%`}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      overflow="visible"
    >
      {line ? (
        <line x1={0} y1={50} x2={100} y2={50} {...common} />
      ) : (
        <path d={PATHS[shape.kind] ?? PATHS.rectangle} {...common} />
      )}
    </svg>
  );
}
