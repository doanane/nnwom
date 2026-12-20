import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";

type Grab = { x: number; y: number; left: number; top: number; moved: { x: number; y: number } };

/**
 * A modal box. `open` shows it; Escape asks `onClose` instead of closing by itself.
 * Drag it by its title (the first heading) to move it, so the screen behind can be seen.
 */
export function Dialog({ id, open, onClose, className = "", children }: { id?: string; open: boolean; onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const grab = useRef<Grab | null>(null);
  const offset = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const element = box.current!;
    if (open && !element.open) {
      offset.current = { x: 0, y: 0 };
      element.style.translate = "";
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  const down = (event: PointerEvent<HTMLDialogElement>) => {
    const target = event.target as HTMLElement;
    if (event.button !== 0 || !target.closest("h2") || target.closest("button, input, select, a")) return;
    const rect = box.current!.getBoundingClientRect();
    grab.current = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: { ...offset.current } };
    box.current!.setPointerCapture(event.pointerId);
  };

  const move = (event: PointerEvent<HTMLDialogElement>) => {
    const start = grab.current;
    if (!start) return;
    // Keep a corner of the title inside the screen, so it can always be grabbed again.
    const width = box.current!.offsetWidth;
    const left = Math.min(Math.max(start.left + event.clientX - start.x, 80 - width), window.innerWidth - 80);
    const top = Math.min(Math.max(start.top + event.clientY - start.y, 0), window.innerHeight - 40);
    offset.current = { x: start.moved.x + left - start.left, y: start.moved.y + top - start.top };
    box.current!.style.translate = `${offset.current.x}px ${offset.current.y}px`;
  };

  const up = (event: PointerEvent<HTMLDialogElement>) => {
    if (grab.current && box.current!.hasPointerCapture(event.pointerId)) box.current!.releasePointerCapture(event.pointerId);
    grab.current = null;
  };

  return (
    <dialog
      ref={box}
      id={id}
      className={className}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && children}
    </dialog>
  );
}
