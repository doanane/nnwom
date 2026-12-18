import { useEffect } from "react";

/** Double-click anywhere to go full screen, and again to leave it. */
export function useFullscreenToggle() {
  useEffect(() => {
    const toggle = () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    };
    document.addEventListener("dblclick", toggle);
    return () => document.removeEventListener("dblclick", toggle);
  }, []);
}
