import { connect } from "/static/shared/socket.js";
import { fitText, keepAwake, showLines } from "/static/shared/ui.js";

const $ = (id) => document.getElementById(id);
let state = null;
let connected = false;

function fit() {
  const h = window.innerHeight;
  if ($("now").childElementCount) fitText($("now-area"), $("now"), h * 0.05, h * 0.22);
  if ($("next").childElementCount) fitText($("next-area"), $("next"), h * 0.035, h * 0.09);
}

function notice() {
  let message = "";
  if (!connected) message = "Reconnecting…";
  else if (state?.black) message = "Projector is black";
  else if (state?.logo) message = "Projector shows the logo";
  else if (state?.countdown_end) message = "Projector shows a countdown";
  else if (state?.media && !state.clear) {
    message = `Projector shows a ${state.media.kind === "video" ? "video" : "picture"}`;
  }
  else if (state?.clear) message = "Words hidden on projector";
  $("notice").textContent = message;
  $("notice").hidden = !message;
}

// Singers keep seeing the words even when the projector is black.
function render() {
  $("title").textContent = state.title ?? "";
  $("section").textContent = state.current?.section_label ?? "";
  showLines($("now"), state.current?.lines ?? []);
  showLines($("next"), state.next?.lines ?? []);
  $("next-label").textContent = state.next
    ? `Next: ${state.next.section_label}`
    : state.current
      ? "End of song"
      : "";
  fit();
}

function tick() {
  $("clock").textContent = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

connect(
  (message) => {
    if (message.type !== "state") return;
    state = message;
    render();
    notice();
  },
  (online) => {
    connected = online;
    notice();
  },
);

tick();
setInterval(tick, 1000);
window.addEventListener("resize", fit);
document.fonts.load("700 48px 'Noto Sans'", "ɛɔŋ").then(fit);
document.addEventListener("dblclick", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
});
keepAwake();
