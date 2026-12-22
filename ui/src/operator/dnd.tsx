import { useCallback, useRef, useState, type DragEvent } from "react";

// Drag and drop: songs, pictures, videos, themes and files from the laptop can
// be dragged to where they are wanted.
export const TYPES = {
  item: "application/x-nnwom-item", // a schedule row being moved
  song: "application/x-nnwom-song",
  media: "application/x-nnwom-media",
  theme: "application/x-nnwom-theme",
  online: "application/x-nnwom-online", // a search result not saved yet
  verse: "application/x-nnwom-verse", // a Bible passage: JSON of {q, version, first, last}
  files: "Files",
} as const;

export type Kind = keyof typeof TYPES;

/** Props that let an element be dragged. `data` names what it carries, for example { song: id }. */
export function dragProps(data: Partial<Record<Kind, string>>, label: string, iconSvg?: string) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      for (const [kind, value] of Object.entries(data)) {
        event.dataTransfer.setData(TYPES[kind as Kind], value as string);
      }
      event.dataTransfer.effectAllowed = "copyMove";
      const chip = document.createElement("div");
      chip.className = "drag-chip";
      chip.textContent = label;
      if (iconSvg) chip.dataset.icon = iconSvg;
      document.body.append(chip);
      event.dataTransfer.setDragImage(chip, 16, 18);
      setTimeout(() => chip.remove()); // the browser has taken its picture
    },
  };
}

type Accepts = Partial<{ [K in Kind]: [string, (value: K extends "files" ? File[] : string, event: DragEvent) => void] }>;

/**
 * Accept drops. `accepts` maps each kind to the words shown while it hovers and
 * a function to run when it is dropped. The first kind carried wins.
 */
export function useDropZone(accepts: Accepts, { over, leave }: { over?: (event: DragEvent, kind: Kind) => void; leave?: () => void } = {}) {
  const [label, setLabel] = useState<string | null>(null);
  const latest = useRef(accepts);
  latest.current = accepts;

  const kindOf = (event: DragEvent) =>
    (Object.keys(latest.current) as Kind[]).find((kind) => event.dataTransfer.types.includes(TYPES[kind]));
  const done = useCallback(() => {
    setLabel(null);
    leave?.();
  }, [leave]);

  return {
    className: `drop-zone${label ? " dropping" : ""}`,
    "data-drop": label ?? undefined,
    onDragOver: (event: DragEvent) => {
      const kind = kindOf(event);
      if (!kind) return;
      event.preventDefault();
      event.stopPropagation(); // an inner place wins over the one around it
      setLabel(latest.current[kind]![0]);
      over?.(event, kind);
    },
    onDragLeave: (event: DragEvent) => {
      if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) done();
    },
    onDrop: (event: DragEvent) => {
      const kind = kindOf(event);
      if (!kind) return;
      event.preventDefault();
      event.stopPropagation();
      const value = kind === "files" ? [...event.dataTransfer.files] : event.dataTransfer.getData(TYPES[kind]);
      (latest.current[kind]![1] as (v: unknown, e: DragEvent) => void)(value, event);
      done();
    },
  };
}

/** A file dropped in the wrong place must not replace the operator screen. */
export function guardFileDrops() {
  const stop = (event: Event) => {
    const drag = event as unknown as DragEvent;
    if (!drag.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "dragover") drag.dataTransfer.dropEffect = "none";
  };
  document.addEventListener("dragover", stop);
  document.addEventListener("drop", stop);
  return () => {
    document.removeEventListener("dragover", stop);
    document.removeEventListener("drop", stop);
  };
}
