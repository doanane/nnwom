import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

export type MenuItem =
  | { separator: true }
  | {
      separator?: false;
      label: string;
      icon?: string;
      action: () => void;
      disabled?: boolean;
      checked?: boolean;
      hint?: string;
      /** A list that opens beside this item. */
      children?: MenuItem[];
    };

type Open = { x: number; y: number; items: MenuItem[]; by: Element | null } | null;

type MenuApi = {
  /** The button the open menu belongs to. */
  openBy: Element | null;
  openMenu: (x: number, y: number, items: MenuItem[], by?: Element | null) => void;
  /** Open a menu under a button; clicking the button again closes it. */
  openMenuAt: (button: Element, items: MenuItem[]) => void;
  closeMenu: () => void;
  isOpenBy: (element: Element) => boolean;
};

const Context = createContext<MenuApi | null>(null);

export const useMenu = () => useContext(Context)!;

/** A small pop-up menu for buttons and for right-clicks. */
export function MenuProvider({ children, onClosed }: { children: ReactNode; onClosed?: () => void }) {
  const [open, setOpen] = useState<Open>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLUListElement>(null);
  const opened = useRef<Open>(null);
  opened.current = open;

  const closeMenu = useCallback(() => {
    if (!opened.current) return;
    setOpen(null);
    setPlace(null);
    onClosed?.();
  }, [onClosed]);

  const api = useMemo<MenuApi>(
    () => ({
      openBy: open?.by ?? null,
      openMenu: (x, y, items, by = null) => {
        setPlace(null);
        setOpen({ x, y, items, by });
      },
      openMenuAt: (button, items) => {
        if (opened.current?.by === button) {
          closeMenu();
          return;
        }
        const rect = button.getBoundingClientRect();
        setPlace(null);
        setOpen({ x: rect.left, y: rect.bottom, items, by: button });
      },
      closeMenu,
      isOpenBy: (element) => opened.current?.by === element,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [closeMenu, open?.by],
  );

  // Keep it inside the window, and above a button near the bottom edge.
  useEffect(() => {
    if (!open || !box.current) return;
    const { offsetWidth: width, offsetHeight: height } = box.current;
    let top = open.y;
    if (open.by && open.by.getBoundingClientRect().bottom === open.y) {
      const above = open.by.getBoundingClientRect().top - height - 6;
      if (open.y + height > innerHeight && above > 0) top = above;
    }
    setPlace({
      left: Math.max(6, Math.min(open.x, innerWidth - width - 6)),
      top: Math.max(6, Math.min(top, innerHeight - height - 6)),
    });
  }, [open]);

  useEffect(() => {
    const down = (event: PointerEvent) => {
      if (!(event.target as Element).closest("#menu, [data-menu]")) closeMenu();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && opened.current) {
        event.preventDefault();
        closeMenu();
      }
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [closeMenu]);

  return (
    <Context.Provider value={api}>
      {children}
      <ul id="menu" ref={box} hidden={!open} style={place ?? { left: open?.x, top: open?.y, visibility: "hidden" }}>
        {open?.items.map((item, i) =>
          item.separator ? (
            <li key={i} className="separator" />
          ) : (
            <li key={i} className={item.children ? "has-sub" : undefined}>
              <button
                type="button"
                disabled={item.disabled}
                aria-haspopup={item.children ? "menu" : undefined}
                onClick={() => {
                  if (item.children) return;
                  closeMenu();
                  item.action();
                }}
              >
                {item.checked || item.icon ? <Icon name={item.checked ? "check" : item.icon!} /> : <span className="no-icon" />}
                <span className="words">{item.label}</span>
                {item.hint && <span className="hint">{item.hint}</span>}
                {item.children && <span className="arrow" aria-hidden="true" />}
              </button>
              {item.children && (
                <ul className="sub" role="menu">
                  {item.children.map((child, n) =>
                    child.separator ? (
                      <li key={n} className="separator" />
                    ) : (
                      <li key={n}>
                        <button
                          type="button"
                          disabled={child.disabled}
                          onClick={() => {
                            closeMenu();
                            child.action();
                          }}
                        >
                          {child.checked || child.icon ? <Icon name={child.checked ? "check" : child.icon!} /> : <span className="no-icon" />}
                          <span className="words">{child.label}</span>
                        </button>
                      </li>
                    ),
                  )}
                </ul>
              )}
            </li>
          ),
        )}
      </ul>
    </Context.Provider>
  );
}
