import { useSyncExternalStore } from "react";
import { Icon } from "./icons";
import { useMenu } from "./Menu";

// How big the schedule and the slide lists are drawn: Large, Medium or Small
// pictures, or a compact Ledger view. A small menu in each panel's header.
export type ViewKey = "schedule" | "preview" | "live";

const SIZES = [
  ["large", "Large"],
  ["medium", "Medium"],
  ["small", "Small"],
  ["ledger", "Ledger view"],
] as const;

const listeners = new Set<() => void>();
const chosen = (key: ViewKey) => localStorage.getItem(`nnwom-view-${key}`) ?? "medium";

export function useViewSize(key: ViewKey): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen(key),
  );
}

export function ViewSizeButton({ which }: { which: ViewKey }) {
  const { openMenuAt } = useMenu();
  const current = useViewSize(which);
  return (
    <button
      type="button"
      className="compact view-size"
      data-menu=""
      title="How the list is drawn"
      aria-label="How the list is drawn"
      onClick={(event) =>
        openMenuAt(
          event.currentTarget,
          SIZES.map(([name, label]) => ({
            label,
            checked: current === name,
            action: () => {
              localStorage.setItem(`nnwom-view-${which}`, name);
              for (const listener of listeners) listener();
            },
          })),
        )
      }
    >
      <Icon name="swatches" />
      <Icon name="down" />
    </button>
  );
}
