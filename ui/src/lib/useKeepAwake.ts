import { useEffect } from "react";

/** Keeps the phone's screen from sleeping, where the browser allows it. */
export function useKeepAwake() {
  useEffect(() => {
    const request = () => void navigator.wakeLock?.request("screen").catch(() => {});
    const again = () => {
      if (!document.hidden) request();
    };
    request();
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, []);
}
