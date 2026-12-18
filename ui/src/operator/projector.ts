import { useCallback, useEffect, useState } from "react";
import { useToast } from "./Toast";

/** Is the projector window open? It answers a call on a channel between windows. */
function projectorIsOpen(): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = new BroadcastChannel("nnwom-projector");
    const done = (open: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(open);
    };
    const timer = setTimeout(() => done(false), 250);
    channel.onmessage = (event) => event.data === "here" && done(true);
    channel.postMessage("ping");
  });
}

/** As in EasyWorship: Live shows the projector window, and again takes it away. */
export function useProjector() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  // The Live button stays pressed while the projector window is open.
  useEffect(() => {
    const check = () => void projectorIsOpen().then(setOpen);
    check();
    const timer = window.setInterval(check, 2000);
    return () => window.clearInterval(timer);
  }, []);

  const toggle = useCallback(async () => {
    if (await projectorIsOpen()) {
      const channel = new BroadcastChannel("nnwom-projector");
      channel.postMessage("close");
      channel.close();
      setOpen(false);
      toast("The live screen is closed.");
      return;
    }
    let features = "popup,width=960,height=540";
    try {
      // Chrome and Edge can place the window on the second screen themselves.
      const anyScreen = window.screen as Screen & { isExtended?: boolean };
      const ask = (window as unknown as { getScreenDetails?: () => Promise<{ screens: (Screen & { availLeft: number; availTop: number })[]; currentScreen: unknown }> }).getScreenDetails;
      if (anyScreen.isExtended && ask) {
        const details = await ask.call(window);
        const other = details.screens.find((s) => s !== details.currentScreen);
        if (other) {
          features = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
        }
      }
    } catch {
      // Permission refused: the operator drags the window across instead.
    }
    if (!window.open("/display", "nnwom-display", features)) {
      toast("The browser blocked the window. Allow pop-ups, then click again.", true);
      return;
    }
    setOpen(true);
    toast("Move the window to the projector, then double-click it. Press Live again to close it.");
  }, [toast]);

  return { open, toggle };
}
