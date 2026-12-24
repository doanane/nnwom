import { useState } from "react";
import { safeStorage } from "./safeStorage";

/** A string kept in this phone's storage. */
export function useStored(key: string, fallback: string) {
  const [value, set] = useState(() => safeStorage.get(key) ?? fallback);
  const save = (next: string) => {
    safeStorage.set(key, next);
    set(next);
  };
  return [value, save] as const;
}
