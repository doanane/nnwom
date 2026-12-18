import { useState } from "react";

/** A string kept in this phone's storage. */
export function useStored(key: string, fallback: string) {
  const [value, set] = useState(() => localStorage.getItem(key) ?? fallback);
  const save = (next: string) => {
    localStorage.setItem(key, next);
    set(next);
  };
  return [value, save] as const;
}
