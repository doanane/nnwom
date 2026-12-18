import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

// Resizable panels, as in EasyWorship: drag the line between two panels to make
// one wider, double-click a line to fold the panel beside it away (and again to
// bring it back), or maximise a panel with the button in its header. The choice
// is remembered.
const KEY = "nnwom-layout";
const PREVIEW_KEY = "nnwom-preview";
// Shares of the width: Schedule and Preview. Live has the rest.
const USUAL = { a: 0.56 / 2.56, b: 1 / 2.56 };
const SNAP = 0.05; // narrower than this folds the panel away
const SCALE = 1000; // grid tracks need flex factors that add up to more than 1

type Name = "schedule" | "preview" | "live";
const PANELS: { name: Name; title: string }[] = [
  { name: "schedule", title: "Schedule" },
  { name: "preview", title: "Preview" },
  { name: "live", title: "Live" },
];
type Sizes = { a: number; b: number };

function load(): { sizes: Sizes; folded: Partial<Sizes> } {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Sizes & { folded?: Partial<Sizes> }) | null;
    if (saved && saved.a >= 0 && saved.b >= 0 && saved.a + saved.b <= 1) {
      return { sizes: { a: saved.a, b: saved.b }, folded: saved.folded ?? {} };
    }
  } catch {
    // Unreadable: the usual layout.
  }
  return { sizes: { ...USUAL }, folded: {} };
}

type LayoutApi = {
  maximised: Name | null;
  /** A panel dragged shut. */
  isFolded: (name: Name) => boolean;
  toggleMaximise: (name: Name) => void;
  reset: () => void;
  previewShown: boolean;
  setPreviewShown: (shown: boolean) => void;
  /** For the workspace itself. */
  grid: { ref: React.RefObject<HTMLElement | null>; tracks: string; edges: number[]; drag: (index: number, event: React.PointerEvent<HTMLDivElement>) => void; fold: (index: number) => void };
};
const Context = createContext<LayoutApi | null>(null);
export const useLayout = () => useContext(Context)!;

/** The button that makes a panel fill the screen. */
export function PanelMax({ which }: { which: Name }) {
  const { maximised, toggleMaximise } = useLayout();
  const title = PANELS.find((p) => p.name === which)!.title;
  const on = maximised === which;
  return (
    <button
      type="button"
      className="compact panel-max"
      title={on ? `Restore ${title}` : `Make ${title} fill the screen`}
      onClick={() => toggleMaximise(which)}
    >
      <Icon name={on ? "shrink" : "expand"} />
    </button>
  );
}

/** Holds the layout of the three panels, so the menus can change it too. */
export function LayoutProvider({ children }: { children: ReactNode }) {
  const initial = useRef(load());
  const [sizes, setSizes] = useState<Sizes>(initial.current.sizes);
  const folded = useRef<Partial<Sizes>>(initial.current.folded);
  const [maximised, setMaximised] = useState<Name | null>(null);
  const [previewShown, setShown] = useState(() => localStorage.getItem(PREVIEW_KEY) !== "off");
  const workspace = useRef<HTMLElement | null>(null);
  const [edges, setEdges] = useState<number[]>([0, 0]);

  const setPreviewShown = useCallback((shown: boolean) => {
    setShown(shown);
    localStorage.setItem(PREVIEW_KEY, shown ? "on" : "off");
  }, []);

  useEffect(() => {
    document.body.classList.toggle("no-preview", !previewShown);
  }, [previewShown]);

  const save = (next: Sizes) => localStorage.setItem(KEY, JSON.stringify({ ...next, folded: folded.current }));

  const shares = useMemo(
    () =>
      maximised
        ? PANELS.map((panel) => (panel.name === maximised ? 1 : 0))
        : [sizes.a, sizes.b, Math.max(0, 1 - sizes.a - sizes.b)],
    [sizes, maximised],
  );

  // Put the grips on the lines between the panels.
  const place = useCallback(() => {
    const box = workspace.current?.getBoundingClientRect();
    if (!box) return;
    const ids = ["schedule", "preview-panel"];
    setEdges(ids.map((id) => (document.getElementById(id)?.getBoundingClientRect().right ?? 0) - box.left - 4));
  }, []);
  useLayoutEffect(() => {
    place();
  }, [shares, previewShown, place]);
  useEffect(() => {
    const observer = new ResizeObserver(place);
    if (workspace.current) observer.observe(workspace.current);
    return () => observer.disconnect();
  }, [place]);

  const drag = (index: number, event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    const box = workspace.current!.getBoundingClientRect();
    const live = Math.max(0, 1 - sizes.a - sizes.b);
    let now = { ...sizes };
    handle.setPointerCapture(event.pointerId);
    const move = (at: PointerEvent) => {
      const share = Math.min(1, Math.max(0, (at.clientX - box.left) / box.width));
      if (index === 0) {
        // Schedule against Preview; Live keeps its width.
        const a = Math.min(share, 1 - live);
        now = { a, b: 1 - live - a };
      } else {
        // Preview against Live; Schedule keeps its width.
        now = { a: now.a, b: Math.max(0, Math.min(share - now.a, 1 - now.a)) };
      }
      setSizes(now);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      // A panel dragged almost shut folds away.
      if (now.a < SNAP) now.a = 0;
      if (now.b < SNAP) now.b = 0;
      if (1 - now.a - now.b < SNAP) now.b = Math.max(0, now.b - (SNAP - (1 - now.a - now.b)));
      setSizes({ ...now });
      save(now);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
  };

  /** Fold the panel left of grip `index` away, or bring it back. */
  const fold = (index: number) => {
    const key = index === 0 ? "a" : "b";
    const next = { ...sizes };
    if (next[key] > 0) {
      folded.current[key] = next[key];
      next[key] = 0;
    } else {
      // Live keeps at least a seventh of the width.
      const other = index === 0 ? next.b : next.a;
      next[key] = Math.min(folded.current[key] ?? USUAL[key], 1 - other - 0.15);
    }
    setSizes(next);
    save(next);
  };

  const tracks = shares.map((share) => `minmax(0, ${Math.round(share * SCALE)}fr)`).join(" ");
  const api = useMemo<LayoutApi>(
    () => ({
      maximised,
      isFolded: (name) => shares[PANELS.findIndex((p) => p.name === name)] === 0,
      toggleMaximise: (name) => setMaximised((now) => (now === name ? null : name)),
      reset: () => {
        setSizes({ ...USUAL });
        folded.current = {};
        setMaximised(null);
        localStorage.removeItem(KEY);
      },
      previewShown,
      setPreviewShown,
      grid: { ref: workspace, tracks, edges, drag, fold },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [maximised, previewShown, setPreviewShown, shares, edges, sizes],
  );

  return <Context.Provider value={api}>{children}</Context.Provider>;
}

export function Workspace({ children }: { children: ReactNode }) {
  const { grid, maximised, previewShown } = useLayout();
  return (
    <main id="workspace" ref={grid.ref} style={{ ["--cols" as string]: grid.tracks }}>
      {children}
      {[0, 1].map((index) => (
        <div
          key={index}
          className="col-split"
          style={{ left: grid.edges[index] }}
          hidden={Boolean(maximised) || (index === 1 && !previewShown)}
          title="Drag to resize. Double-click to fold the panel away or bring it back."
          onPointerDown={(event) => grid.drag(index, event)}
          onDoubleClick={() => grid.fold(index)}
        />
      ))}
    </main>
  );
}
