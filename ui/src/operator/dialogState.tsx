import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type DialogName = "settings" | "countdown" | "remote" | "log" | "help" | "tour" | "bibles" | "verse";

type DialogApi = {
  current: DialogName | null;
  /** `page` picks the page of Settings that opens first. */
  open: (name: DialogName, page?: string) => void;
  page: string | null;
  close: () => void;
  /** Bumped whenever Settings closes, so tabs that show the AI key can look again. */
  settingsVersion: number;
  /** Bumped when a Bible is added or removed, so the Bible tab looks again. */
  biblesVersion: number;
  bumpBibles: () => void;
};

const Context = createContext<DialogApi | null>(null);
export const useDialogs = () => useContext(Context)!;

/** Which of the small dialogs is open. Only one is at a time. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<DialogName | null>(null);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [biblesVersion, setBiblesVersion] = useState(0);
  const bumpBibles = useCallback(() => setBiblesVersion((v) => v + 1), []);
  const [page, setPage] = useState<string | null>(null);
  const open = useCallback((name: DialogName, to?: string) => {
    setPage(to ?? null);
    setCurrent(name);
  }, []);
  const close = useCallback(() => {
    setCurrent((was) => {
      if (was === "settings") setSettingsVersion((v) => v + 1);
      return null;
    });
  }, []);
  const value = useMemo(
    () => ({ current, open, close, page, settingsVersion, biblesVersion, bumpBibles }),
    [current, open, close, page, settingsVersion, biblesVersion, bumpBibles],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
