import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { TabName } from "./Resources";

type Ui = { tab: TabName; setTab: (tab: TabName) => void; liveType: boolean; setLiveType: (open: boolean) => void };
const Context = createContext<Ui | null>(null);
export const useUi = () => useContext(Context)!;

/** Which library tab is open, and whether the Live type bar is shown. */
export function UiProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<TabName>("songs");
  const [liveType, setLiveType] = useState(false);
  const value = useMemo(() => ({ tab, setTab, liveType, setLiveType }), [tab, liveType]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
