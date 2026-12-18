import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type DialogName = "settings" | "countdown" | "remote" | "log" | "help" | "tour";

type DialogApi = {
  current: DialogName | null;
  open: (name: DialogName) => void;
  close: () => void;
  /** Bumped whenever Settings closes, so tabs that show the AI key can look again. */
  settingsVersion: number;
};

const Context = createContext<DialogApi | null>(null);
export const useDialogs = () => useContext(Context)!;

/** Which of the small dialogs is open. Only one is at a time. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<DialogName | null>(null);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const open = useCallback((name: DialogName) => setCurrent(name), []);
  const close = useCallback(() => {
    setCurrent((was) => {
      if (was === "settings") setSettingsVersion((v) => v + 1);
      return null;
    });
  }, []);
  const value = useMemo(() => ({ current, open, close, settingsVersion }), [current, open, close, settingsVersion]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
