// The phone remote: a strip of every slide to jump to, the schedule, a song
// search and the automatic slides, all protected by the PIN.

import { connect } from "/static/shared/socket.js";
import { fill, h, keepAwake, showLines } from "/static/shared/ui.js";

const $ = (id) => document.getElementById(id);
const PIN_KEY = "nnwom-pin";
const SEARCH_DELAY = 250;
let pin = localStorage.getItem(PIN_KEY) ?? "";
let state = null; // the latest live state
let songId = null; // the song whose slides are in the strip
let songStamp = null; // its version, so edits reload the strip
let slides = [];
let tab = "slides";
let searchTimer = null;

async function call(method, path, body) {
  const response = await fetch(`/api/remote/${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Pin": pin },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  if (response.ok) return response.json();
  const detail = await response.json().catch(() => ({}));
  const error = new Error(detail.detail ?? "Something went wrong.");
  error.status = response.status;
  throw error;
}

const post = (path, body) => call("POST", path, body);
const get = (path) => call("GET", path);

function showLogin(message = "") {
  $("login").hidden = false;
  $("controls").hidden = true;
  $("login-error").textContent = message;
  $("pin").value = "";
}

function showControls() {
  $("login").hidden = true;
  $("controls").hidden = false;
}

async function checkPin() {
  try {
    await post("check");
    localStorage.setItem(PIN_KEY, pin);
    showControls();
    if (state) render(state);
    loadSlides();
  } catch (error) {
    if (error.status) showLogin(error.message);
    else showLogin("Cannot reach the laptop. Check the Wi-Fi.");
  }
}

let queue = Promise.resolve();

/** Send taps one after another, so slow Wi-Fi cannot swap their order. */
function tap(action, extra = {}) {
  navigator.vibrate?.(25);
  queue = queue.then(() => send(action, extra));
}

async function send(action, extra) {
  $("error").textContent = "";
  try {
    await post("command", { action, ...extra });
  } catch (error) {
    if (error.status === 401) showLogin("The PIN has changed. Enter the new one.");
    else if (error.status) $("error").textContent = error.message;
    else $("error").textContent = "Not sent. Check the Wi-Fi.";
  }
}

// ---- the slides of the song on screen

async function loadSlides() {
  try {
    const answer = await get("slides");
    slides = answer.slides;
    songId = answer.song_id;
    showFollow(answer.follow);
    renderStrip();
  } catch (error) {
    if (error.status === 401) showLogin("The PIN has changed. Enter the new one.");
  }
}

function renderStrip() {
  const live = state?.slide_index ?? -1;
  fill(
    $("strip"),
    ...slides.map((slide) =>
      h(
        "div",
        {
          role: "button",
          class: `thumb${slide.index === live ? " live" : ""}${
            slide.index < live ? " done" : ""
          }${slide.in_order ? "" : " extra"}`,
          onclick: () => tap("goto", { slide_index: slide.index }),
        },
        h("span", { class: "number" }, String(slide.index + 1)),
        h(
          "span",
          { class: "card" },
          h("div", { class: "section" }, slide.section_label),
          h("div", { class: "words" }, ...slide.lines.map((line) => h("div", {}, line))),
        ),
      ),
    ),
  );
  $("strip").querySelector(".live")?.scrollIntoView({ block: "center" });
}

function render(next) {
  state = next;
  $("title").textContent = state.media?.name ?? state.title ?? "Nothing is on screen";
  $("position").textContent = state.media
    ? "Picture or video on screen"
    : state.current
      ? `${state.current.section_label} · slide ${state.slide_index + 1} of ${state.slide_count}`
      : "";
  showLines($("now"), state.media ? [] : (state.current?.lines ?? []));
  const following = !state.media && state.next;
  showLines($("next"), following ? ["Next:", ...following.lines] : []);
  for (const name of ["black", "clear", "logo"]) {
    $(name).classList.toggle("on", Boolean(state[name]));
  }
  $("black").textContent = state.black ? "Black is ON" : "Black";
  $("clear").textContent = state.clear ? "Words hidden" : "Clear";
  $("logo").textContent = state.logo ? "Logo is ON" : "Logo";
  const stamp = `${state.song_id}|${state.song_updated_at}`;
  if (!$("controls").hidden && stamp !== songStamp) {
    songStamp = stamp;
    loadSlides();
  } else renderStrip();
  if (tab === "schedule") markSchedule();
}

// ---- the schedule

let scheduleItems = [];

async function loadSchedule() {
  try {
    const answer = await get("schedule");
    $("schedule-name").textContent = answer.id
      ? `${answer.name} · ${answer.service_date}`
      : "";
    scheduleItems = answer.items;
    fill(
      $("schedule"),
      ...(scheduleItems.length
        ? scheduleItems.map(scheduleRow)
        : [h("li", { class: "empty" }, "Nothing in the schedule yet.")]),
    );
    markSchedule();
  } catch (error) {
    if (error.status === 401) showLogin("The PIN has changed. Enter the new one.");
  }
}

function scheduleRow(item) {
  return h(
    "li",
    {
      "data-song": item.song_id ?? "",
      "data-media": item.media_id ?? "",
      class: item.sung ? "sung" : "",
      onclick: () => tap("item", { item_id: item.id }),
    },
    h("span", { class: "title" }, item.title),
    item.kind !== "song" && h("span", { class: "kind" }, item.kind),
  );
}

function markSchedule() {
  for (const row of $("schedule").querySelectorAll("li[data-song]")) {
    const live =
      (row.dataset.song && row.dataset.song === state?.song_id) ||
      (row.dataset.media && row.dataset.media === state?.media?.id);
    row.classList.toggle("live", Boolean(live));
  }
}

// ---- finding a song

async function search() {
  const text = $("search").value.trim();
  if (!text) return fill($("results"));
  try {
    const found = await get(`search?q=${encodeURIComponent(text)}`);
    fill(
      $("results"),
      ...(found.length
        ? found.map((song) =>
            h(
              "li",
              { onclick: () => showSong(song.song_id) },
              h(
                "span",
                {},
                h("span", { class: "title" }, song.title),
                song.artist && h("span", { class: "meta" }, song.artist),
              ),
            ),
          )
        : [h("li", { class: "empty" }, "No song found.")]),
    );
  } catch (error) {
    if (error.status === 401) showLogin("The PIN has changed. Enter the new one.");
  }
}

function showSong(id) {
  tap("song", { song_id: id });
  setTab("slides");
}

// ---- automatic slides, run by the laptop

function showFollow(status) {
  const on = Boolean(status?.on);
  $("auto-status").textContent = on
    ? status.text || "Automatic slides are on."
    : "Automatic slides are off.";
  $("auto").textContent = on ? "Stop automatic slides" : "Start automatic slides";
  $("auto").classList.toggle("on", on);
  $("auto-pause").textContent = status?.paused ? "Resume" : "Pause";
  for (const id of ["auto-pause", "auto-sync", "auto-back", "auto-forward"]) {
    $(id).disabled = !on;
  }
}

// ---- the tabs

function setTab(name) {
  tab = name;
  for (const button of $("tabs").children) {
    button.classList.toggle("on", button.dataset.tab === name);
  }
  for (const section of document.querySelectorAll(".tab")) {
    section.hidden = section.id !== `tab-${name}`;
  }
  $("view").hidden = name !== "slides";
  if (name === "schedule") loadSchedule();
  if (name === "songs") $("search").focus();
  if (name === "slides") renderStrip();
}

$("tabs").addEventListener("click", (event) => {
  const name = event.target.closest("button")?.dataset.tab;
  if (name) setTab(name);
});
$("login").addEventListener("submit", (event) => {
  event.preventDefault();
  pin = $("pin").value.trim();
  checkPin();
});
// Show both the slides and the buttons, only the slides, or only the buttons.
function setView(name) {
  localStorage.setItem("nnwom-remote-view", name);
  $("tab-slides").dataset.view = name;
  for (const button of $("view").children) {
    button.classList.toggle("on-view", button.dataset.view === name);
  }
  $("strip").querySelector(".live")?.scrollIntoView({ block: "center" });
}
$("view").addEventListener("click", (event) => {
  if (event.target.dataset.view) setView(event.target.dataset.view);
});
setView(localStorage.getItem("nnwom-remote-view") ?? "both");

$("forward").addEventListener("click", () => tap("next"));
$("prev").addEventListener("click", () => tap("prev"));
for (const action of ["black", "clear", "logo"]) {
  $(action).addEventListener("click", () => tap(action));
}
$("auto").addEventListener("click", () => tap("auto"));
$("auto-pause").addEventListener("click", () => tap("auto_pause"));
$("auto-sync").addEventListener("click", () => tap("auto_sync"));
$("auto-back").addEventListener("click", () => tap("auto_back"));
$("auto-forward").addEventListener("click", () => tap("auto_forward"));
$("search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(search, SEARCH_DELAY);
});

connect(
  (message) => {
    if (message.type === "state") render(message);
    else if (message.type === "follow") showFollow(message);
    else if (message.type === "songs" && tab === "schedule") loadSchedule();
  },
  (online) => {
    $("banner").hidden = online;
  },
);

if (pin) checkPin();
else showLogin();
keepAwake();
