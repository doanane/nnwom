import { useEffect, useRef, useState } from "react";
import type { ServerMessage } from "./types";

// Live updates from the laptop. Reconnects by itself and asks for the current
// state every time it connects.
const PING_EVERY = 5000;
const PONG_WITHIN = 8000;

/** Returns whether the laptop is connected; `onMessage` gets every update. */
export function useLiveSocket(onMessage: (message: ServerMessage) => void, role = ""): boolean {
  const [online, setOnline] = useState(true);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    let socket: WebSocket;
    let delay = 500;
    let retry: number | undefined;
    let waitingSince: number | null = null; // when the unanswered ping was sent
    let stopped = false;

    const send = (message: object) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };

    function open() {
      window.clearTimeout(retry);
      waitingSince = null;
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${scheme}://${location.host}/ws${role ? `?role=${role}` : ""}`);
      socket.onopen = () => {
        delay = 500;
        send({ type: "get_state" });
        setOnline(true);
      };
      socket.onmessage = (event) => {
        waitingSince = null;
        const message = JSON.parse(event.data as string) as ServerMessage;
        if (message.type !== "pong") handler.current(message);
      };
      socket.onclose = () => {
        setOnline(false);
        if (stopped) return;
        retry = window.setTimeout(open, delay);
        delay = Math.min(delay * 2, 5000);
      };
    }

    function ping() {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (waitingSince && Date.now() - waitingSince > PONG_WITHIN) {
        // The connection is dead but the browser has not noticed.
        socket.onclose = socket.onmessage = null;
        socket.close();
        setOnline(false);
        open();
        return;
      }
      waitingSince ??= Date.now();
      send({ type: "ping" });
    }

    // A phone waking from sleep should catch up at once.
    function woke() {
      if (document.hidden) return;
      if (socket.readyState === WebSocket.CLOSED) open();
      else {
        send({ type: "get_state" });
        ping();
      }
    }

    const timer = window.setInterval(ping, PING_EVERY);
    document.addEventListener("visibilitychange", woke);
    open();
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(retry);
      document.removeEventListener("visibilitychange", woke);
      socket.onclose = null;
      socket.close();
    };
  }, [role]);

  return online;
}
