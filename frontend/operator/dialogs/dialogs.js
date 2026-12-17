// Settings, countdown, phone remote, service log, help and the projector window.

import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, live, shared, toast } from "../core/common.js";
import { fillProviders, testKey } from "../library/assistant.js";
import { loadMedia } from "../library/media.js";
import { today } from "../panels/setlist.js";

const NUMBERS = ["lines_per_slide", "font_min", "follow_seconds"];
const TEXTS = [
  "logo_media",
  "church_name",
  "listen_engine",
  "whisper_language",
  "follow_mode",
];

// ---- settings

export async function openSettings() {
  await attempt(async () => {
    const [settings, media] = await Promise.all([
      api("GET", "/settings"),
      loadMedia(),
    ]);
    const form = $("settings-form").elements;
    form.logo_media.replaceChildren(
      h("option", { value: "" }, "None (church name)"),
      ...media
        .filter((m) => m.kind === "image")
        .map((m) => h("option", { value: m.id }, m.name)),
    );
    for (const name of [...NUMBERS, ...TEXTS]) form[name].value = settings[name];
    form.three_as_e.checked = settings.three_as_e;
    form.auto_save_online.checked = settings.auto_save_online;
    form.same_size.checked = settings.same_size;
    form.highlight_words.checked = settings.highlight_words;
    form.highlight_color.value = settings.highlight_color;
    form.audd_token.value = settings.audd_token;
    form.ai_key.value = settings.ai_key;
    form.ai_model.value = settings.ai_model;
    $("set-ai-result").textContent = "";
    fillProviders(form.ai_provider, settings.ai_provider);
    $("obs-url").textContent = `${location.origin}/display?mode=overlay&transparent=1`;
    $("settings-error").textContent = "";
    $("settings").showModal();
    clearTimeout(gospelTimer);
    showGospel();
  });
}

async function saveSettings(event) {
  event.preventDefault();
  const form = $("settings-form").elements;
  const changes = {
    three_as_e: form.three_as_e.checked,
    auto_save_online: form.auto_save_online.checked,
    same_size: form.same_size.checked,
    highlight_words: form.highlight_words.checked,
    highlight_color: form.highlight_color.value,
    audd_token: form.audd_token.value.trim(),
    ai_provider: form.ai_provider.value,
    ai_key: form.ai_key.value.trim(),
    ai_model: form.ai_model.value.trim(),
  };
  for (const name of NUMBERS) changes[name] = Number(form[name].value);
  for (const name of TEXTS) changes[name] = form[name].value.trim();
  try {
    await api("PATCH", "/settings", changes);
    $("settings").close();
    toast("Settings saved.");
  } catch (error) {
    $("settings-error").textContent = error.message;
  }
}

// ---- gospel library

let gospelTimer = null;

async function showGospel() {
  const button = $("gospel-button");
  try {
    const g = await api("GET", "/gospel/status");
    const progress = g.running
      ? ` · getting ${g.done} of ${g.total}`
      : g.message
        ? ` · ${g.message}`
        : "";
    $("gospel-status").textContent = g.listed
      ? `${g.saved} of ${g.listed} gospel songs saved${progress}`
      : "Gospel list not found";
    button.textContent = g.running ? "Stop" : g.saved >= g.listed ? "Check again" : "Download lyrics";
    button.disabled = !g.listed;
    button.dataset.running = g.running ? "1" : "";
    if (g.running && $("settings").open) gospelTimer = setTimeout(showGospel, 2000);
  } catch {
    $("gospel-status").textContent = "Gospel songs saved";
  }
}

async function toggleGospel() {
  const running = $("gospel-button").dataset.running === "1";
  clearTimeout(gospelTimer);
  await attempt(() => api("POST", running ? "/gospel/stop" : "/gospel/download"));
  setTimeout(showGospel, 400);
}

// ---- countdown

function secondsUntil(time) {
  const [hours, minutes] = time.split(":").map(Number);
  const target = new Date();
  target.setHours(hours, minutes, 0, 0);
  return Math.round((target - Date.now()) / 1000);
}

function startCountdown(event) {
  event.preventDefault();
  const time = $("cd-time").value;
  const seconds = time ? secondsUntil(time) : Number($("cd-minutes").value) * 60;
  if (!(seconds > 0)) {
    $("countdown-error").textContent = time
      ? "That time has already passed today."
      : "Enter how many minutes.";
    return;
  }
  live("countdown", { seconds, label: $("cd-label").value.trim() });
  $("countdown").close();
}

// ---- phone remote

async function openRemote() {
  await attempt(async () => {
    const [network, settings] = await Promise.all([
      api("GET", "/network"),
      api("GET", "/settings"),
    ]);
    $("remote-pin").textContent = settings.remote_pin;
    $("new-pin").value = "";
    showAddress(network.remote_urls, 0);
    $("remote").showModal();
  });
}

function showAddress(urls, chosen) {
  const image = $("remote-qr");
  image.hidden = !urls.length;
  if (!urls.length) {
    $("remote-urls").replaceChildren(
      h("li", {}, "This laptop is not on a network. Connect it to Wi-Fi first."),
    );
    return;
  }
  image.src = `/api/qr.svg?address=${chosen}`;
  fill(
    $("remote-urls"),
    h("li", {}, h("strong", {}, urls[chosen])),
    urls.length > 1 &&
      h(
        "li",
        {},
        "If the phone cannot connect, try another address: ",
        ...urls.map((url, index) =>
          h(
            "button",
            {
              type: "button",
              class: index === chosen ? "selected" : "",
              onclick: () => showAddress(urls, index),
            },
            new URL(url).hostname,
          ),
        ),
      ),
  );
}

async function savePin(event) {
  event.preventDefault();
  await attempt(async () => {
    const settings = await api("PATCH", "/settings", { remote_pin: $("new-pin").value });
    $("remote-pin").textContent = settings.remote_pin;
    $("new-pin").value = "";
    toast("PIN changed.");
  });
}

// ---- service log

const EVENTS = {
  went_live: "Went live",
  slide_change: "Slide change",
  black: "Black",
  clear: "Clear",
  logo: "Logo",
  countdown: "Countdown",
};
let logRows = [];

async function loadLog() {
  await attempt(async () => {
    const day = $("log-date").value || today();
    const entries = await api("GET", `/log?day=${day}`);
    const all = $("log-all").checked;
    logRows = entries
      .filter((entry) => all || entry.event === "went_live")
      .map((entry) => [
        new Date(entry.timestamp).toLocaleTimeString(),
        entry.title ?? (entry.song_id ? "(deleted song)" : ""),
        EVENTS[entry.event] ?? entry.event,
        entry.source,
      ]);
    $("log-rows").replaceChildren(
      ...(logRows.length
        ? logRows.map((row) => h("tr", {}, ...row.map((cell) => h("td", {}, cell))))
        : [h("tr", {}, h("td", { colspan: "4" }, "Nothing was shown on this day."))]),
    );
  });
}

function downloadLog() {
  const cell = (value) => {
    // Stop a spreadsheet from running a song title as a formula.
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const table = [["Time", "Song", "Event", "From"], ...logRows];
  const csv = "﻿" + table.map((row) => row.map(cell).join(",")).join("\r\n");
  const link = h("a", {
    href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })),
    download: `service-log-${$("log-date").value}.csv`,
  });
  link.click();
  URL.revokeObjectURL(link.href);
}

// ---- projector window

/** Is the projector window open? It answers a call on a channel between windows. */
function projectorIsOpen() {
  return new Promise((resolve) => {
    const channel = new BroadcastChannel("nnwom-projector");
    const done = (open) => {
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
async function toggleProjector() {
  if (await projectorIsOpen()) {
    const channel = new BroadcastChannel("nnwom-projector");
    channel.postMessage("close");
    channel.close();
    $("open-projector").classList.remove("on");
    toast("The live screen is closed.");
    return;
  }
  await openProjector();
}

/** The Live button stays pressed while the projector window is open. */
function showProjectorState() {
  projectorIsOpen().then((open) => $("open-projector").classList.toggle("on", open));
}

async function openProjector() {
  let features = "popup,width=960,height=540";
  try {
    // Chrome and Edge can place the window on the second screen themselves.
    if (window.screen.isExtended && "getScreenDetails" in window) {
      const details = await window.getScreenDetails();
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
  $("open-projector").classList.add("on");
  toast("Move the window to the projector, then double-click it. Press Live again to close it.");
}

export function setUpDialogs() {
  $("open-settings").addEventListener("click", openSettings);
  $("settings-form").addEventListener("submit", saveSettings);
  $("set-ai-test").addEventListener("click", async () => {
    const form = $("settings-form").elements;
    $("set-ai-result").textContent = "Testing…";
    const result = await testKey(form.ai_provider.value, form.ai_key.value.trim(), form.ai_model.value.trim());
    $("set-ai-result").textContent = result.message;
    $("set-ai-result").className = result.ok ? "ok" : "bad";
  });
  $("gospel-button").addEventListener("click", toggleGospel);
  $("open-countdown").addEventListener("click", () => {
    $("countdown-error").textContent = "";
    $("cd-time").value = "";
    $("cd-stop").disabled = !shared.live?.countdown_end;
    $("countdown").showModal();
  });
  $("countdown-form").addEventListener("submit", startCountdown);
  $("cd-stop").addEventListener("click", () => {
    live("countdown", { value: false });
    $("countdown").close();
  });
  $("open-remote").addEventListener("click", openRemote);
  $("pin-form").addEventListener("submit", savePin);
  $("open-log").addEventListener("click", () => {
    $("log-date").value = today();
    loadLog();
    $("log").showModal();
  });
  $("log-date").addEventListener("change", loadLog);
  $("log-all").addEventListener("change", loadLog);
  $("log-download").addEventListener("click", downloadLog);
  $("open-help").addEventListener("click", () => $("help").showModal());
  $("open-projector").addEventListener("click", toggleProjector);
  setInterval(showProjectorState, 2000);
  showProjectorState();
  for (const button of document.querySelectorAll("[data-close]")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
}
