import { liveContent, SlideView } from "/static/shared/slideview.js";
import { connect } from "/static/shared/socket.js";
import { keepAwake } from "/static/shared/ui.js";

const options = new URLSearchParams(location.search);
document.documentElement.classList.toggle(
  "transparent",
  options.get("transparent") === "1",
);
const hint = document.getElementById("hint");
const overlay = options.get("mode") === "overlay";
const view = new SlideView(document.getElementById("screen"), {
  overlay,
  sound: !overlay,
  // Browsers allow sound only after someone has clicked the page.
  onBlocked: () => {
    hint.textContent = "Click this screen to turn the sound on";
    hint.classList.remove("gone");
    document.addEventListener(
      "click",
      () => {
        hint.classList.add("gone");
        render();
      },
      { once: true },
    );
  },
});
let settings = {};
let state = null;

function render() {
  if (state) view.show(liveContent(state, settings));
}

let closing;

// While disconnected the last slide stays up: never blank a live screen.
connect((message) => {
  if (message.type === "highlight") {
    // Only for the slide on screen: a late message for another slide is ignored.
    if (state?.song_id === message.song_id && state.slide_index === message.slide_index) {
      view.highlight(message.line, message.word);
    }
    return;
  }
  if (message.type === "settings") settings = message;
  if (message.type === "state") state = message;
  if (message.type === "settings" || message.type === "state") render();
}, (online) => {
  // Nnwom was closed: close this window too, after a pause in case it is only
  // restarting. The last slide stays up until then.
  // (Each failed reconnect says "offline" again: that must not restart the wait.)
  if (online) {
    clearTimeout(closing);
    closing = null;
  } else {
    closing ??= setTimeout(() => window.close(), 12000);
  }
});

// The Live button of the main window asks whether this screen is open, and can close it.
if (!overlay && "BroadcastChannel" in window) {
  const channel = new BroadcastChannel("nnwom-projector");
  channel.onmessage = (event) => {
    if (event.data === "ping") channel.postMessage("here");
    else if (event.data === "close") window.close();
  };
}

document.addEventListener("dblclick", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
});

let mouseTimer;
function mouseMoved() {
  document.body.classList.remove("idle-mouse");
  clearTimeout(mouseTimer);
  mouseTimer = setTimeout(() => document.body.classList.add("idle-mouse"), 2000);
}
document.addEventListener("mousemove", mouseMoved);
mouseMoved();
setTimeout(() => hint.classList.add("gone"), 6000);
keepAwake();
