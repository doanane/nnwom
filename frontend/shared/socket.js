// Live updates from the server. Reconnects by itself, and asks for the current
// state every time it connects.

const PING_EVERY = 5000;
const PONG_WITHIN = 8000;

export function connect(onMessage, onStatus = () => {}, role = "") {
  let socket;
  let delay = 500;
  let retry;
  let waitingSince = null; // when the unanswered ping was sent

  function send(message) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function open() {
    clearTimeout(retry);
    waitingSince = null;
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    socket = new WebSocket(`${scheme}://${location.host}/ws${role ? `?role=${role}` : ""}`);
    socket.onopen = () => {
      delay = 500;
      send({ type: "get_state" });
      onStatus(true);
    };
    socket.onmessage = (event) => {
      waitingSince = null;
      const message = JSON.parse(event.data);
      if (message.type !== "pong") onMessage(message);
    };
    socket.onclose = () => {
      onStatus(false);
      retry = setTimeout(open, delay);
      delay = Math.min(delay * 2, 5000);
    };
  }

  function ping() {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (waitingSince && Date.now() - waitingSince > PONG_WITHIN) {
      // The connection is dead but the browser has not noticed.
      socket.onclose = socket.onmessage = null;
      socket.close();
      onStatus(false);
      open();
      return;
    }
    waitingSince ??= Date.now();
    send({ type: "ping" });
  }

  setInterval(ping, PING_EVERY);
  // A phone waking from sleep should catch up at once.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (socket.readyState === WebSocket.CLOSED) open();
    else {
      send({ type: "get_state" });
      ping();
    }
  });
  open();
}
