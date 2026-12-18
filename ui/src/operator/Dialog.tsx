import { useEffect, useRef, type ReactNode } from "react";

/** A modal box. `open` shows it; Escape asks `onClose` instead of closing by itself. */
export function Dialog({ id, open, onClose, className = "", children }: { id?: string; open: boolean; onClose: () => void; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = box.current!;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return (
    <dialog
      ref={box}
      id={id}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open && children}
    </dialog>
  );
}
