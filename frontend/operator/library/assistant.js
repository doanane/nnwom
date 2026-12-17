// AI Assistant: ask an AI for slide-ready words and put them straight into a presentation.

import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, shared, toast } from "../core/common.js";
import { onTab } from "../core/tabs.js";
import { preview } from "../panels/preview.js";
import { refreshResults } from "./library.js";
import { openSettings } from "../dialogs/dialogs.js";
import { loadMessages } from "./messages.js";

const MODE_KEY = "nnwom-assistant-mode";
const HISTORY = 6;

let modes = [];
let mode = localStorage.getItem(MODE_KEY) || "find";
let turns = []; // [{role, content}] sent along so "make it shorter" works
let busy = false;
let presentations = [];
let providers = [];

/** Slides are separated by a blank line. */
export function slidesOf(text) {
  return text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length);
}

/** Is this key working? One tiny question to the service. */
export async function testKey(provider, key, model) {
  try {
    return await api("POST", "/assistant/check", { provider, key, model });
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

async function loadProviders() {
  if (providers.length) return providers;
  const status = await attempt(() => api("GET", "/assistant/status"));
  providers = status?.providers || [];
  return providers;
}

/** Fill a drop-down with the AI services. */
export async function fillProviders(select, current) {
  const list = await loadProviders();
  fill(select, ...list.map((p) => h("option", { value: p.id }, p.label)));
  select.value = list.some((p) => p.id === current) ? current : "gemini";
}

// "Find a song" is not the AI: an AI cannot know the real words of a song, and invents
// them. It searches the same lyrics sites as the Online tab and gives the real song.
const FIND = { id: "find", label: "Find a song", hint: "Song and singer, e.g. Mo by Piesie Esther" };
const WANTS_LYRICS = /\blyrics?\b|\bwords of (this|the) song\b/i;

/** "can i get the lyrics of this song faith by kweku smoke" → "faith by kweku smoke". */
export function songQuery(text) {
  return text
    .replace(/\b(can|could) (i|you) (please )?(get|have|find|see)\b/gi, " ")
    .replace(/\b(i|we) (want|need|would like)\b/gi, " ")
    .replace(/\b(please|look around|search|online|the website|website|for me|lyrics?|words)\b/gi, " ")
    .replace(/\b(of|for|to) (this|the|a) (song|hymn)\b/gi, " ")
    .replace(/\b(this|the) song\b/gi, " ")
    .replace(/\s+by\s+/gi, " ") // the lyrics search wants "title singer", not "title by singer"
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a) /i, "") || text.trim();
}

const firstLines = (lyrics) =>
  (lyrics || "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^\[.*\]$/.test(line))
    .slice(0, 3);

/** Show a found song on the screen now, or keep it and add it to the schedule. */
async function useSong(result, how) {
  const keep = how === "schedule" || Boolean(shared.settings?.auto_save_online);
  let song;
  if (result.song_id) {
    song = await attempt(() => api("GET", `/songs/${result.song_id}`));
  } else {
    const { title, artist, lyrics, source } = result;
    song = await attempt(() =>
      api("POST", "/online/use", { title, artist, lyrics, source, show: how === "show", save: keep }),
    );
  }
  if (!song) return;
  if (how === "show" && result.song_id) {
    await attempt(() => api("POST", "/live", { action: "goto", song_id: song.id, slide_index: 0 }));
  }
  if (how === "schedule") await shared.addToSetlist(song.id);
  preview(song.id, how === "show" ? null : 0);
  if (keep) refreshResults({ keepSelection: true });
  toast(how === "show" ? `Showing “${song.title}”.` : `Added “${song.title}” to the schedule.`);
}

async function findSong(question) {
  const text = songQuery(question);
  const parts = card(question);
  parts.box.classList.add("waiting");
  const started = performance.now();
  let answer = null;
  try {
    answer = await api("POST", "/online/search", { text, source: "all" });
  } catch (error) {
    parts.box.classList.add("bad");
    fill(parts.slides, h("div", { class: "ai-slide" }, error.message));
  }
  parts.box.classList.remove("waiting");
  if (!answer) return;
  const found = answer.results.filter((r) => r.lyrics || r.song_id).slice(0, 5);
  const seconds = (performance.now() - started) / 1000;
  if (!found.length) {
    fill(
      parts.slides,
      h("div", { class: "ai-slide" }, "No real lyrics found for that. Try the title and the singer, or use Import."),
    );
    return;
  }
  parts.slides.classList.add("ai-songs");
  fill(
    parts.slides,
    ...found.map((result) =>
      h(
        "div",
        { class: "ai-song" },
        h("strong", {}, result.title),
        h("span", { class: "ai-by" }, [result.artist, result.song_id ? "Saved" : result.source].filter(Boolean).join(" · ")),
        ...firstLines(result.lyrics).map((line) => h("div", {}, line)),
        h(
          "div",
          { class: "ai-actions" },
          h("button", { type: "button", class: "primary", onclick: () => useSong(result, "show") }, "Show now"),
          h("button", { type: "button", onclick: () => useSong(result, "schedule") }, "Add to schedule"),
        ),
      ),
    ),
  );
  fill(parts.actions, h("span", { class: "ai-time" }, `${seconds.toFixed(1)} s`));
}

function showModes() {
  fill(
    $("ai-modes"),
    ...[FIND, ...modes].map((m) =>
      h(
        "button",
        {
          type: "button",
          class: m.id === mode ? "active" : "",
          title: m.hint,
          onclick: () => chooseMode(m.id),
        },
        m.label,
      ),
    ),
  );
  const chosen = [FIND, ...modes].find((m) => m.id === mode);
  $("ai-prompt").placeholder = chosen?.hint || "Ask the assistant…";
}

function chooseMode(id) {
  mode = id;
  localStorage.setItem(MODE_KEY, id);
  showModes();
  $("ai-prompt").focus();
}

async function refreshStatus() {
  const status = await attempt(() => api("GET", "/assistant/status"));
  if (!status) return;
  modes = status.modes;
  if (mode !== "find" && !modes.some((m) => m.id === mode)) mode = "ask";
  providers = status.providers;
  const name = providers.find((p) => p.id === status.provider)?.label;
  $("ai-change-key").textContent = status.ready ? `AI key · ${name}` : "AI key…";
  showSetup(!status.ready, status.provider);
  showModes();
}

function showSetup(open, provider) {
  $("ai-setup").hidden = !open;
  $("ai-form").hidden = open;
  $("ai-thread").hidden = open;
  if (open) {
    fillProviders($("ai-provider"), provider);
    $("ai-key-result").textContent = "";
    $("ai-key").focus();
  }
}

async function loadPresentations() {
  presentations = (await attempt(() => api("GET", "/messages"))) || [];
}

function card(question) {
  const slides = h("div", { class: "ai-slides" });
  const actions = h("div", { class: "ai-actions" });
  const box = h("div", { class: "ai-answer" }, slides, actions);
  $("ai-thread").append(h("div", { class: "ai-question" }, question), box);
  $("ai-thread").scrollTop = $("ai-thread").scrollHeight;
  return { slides, actions, box };
}

function showSlides(target, text) {
  fill(
    target,
    ...slidesOf(text).map((lines) =>
      h("div", { class: "ai-slide" }, ...lines.map((line) => h("div", {}, line))),
    ),
  );
}

async function insert(text, into) {
  const slides = slidesOf(text);
  if (!slides.length) return;
  const made = await attempt(() => api("POST", "/assistant/insert", { slides, into: into || null }));
  if (!made) return;
  await shared.addToSetlist(made.id);
  preview(made.id, 0);
  loadMessages();
  loadPresentations();
  toast(`Added to the schedule: “${made.title}”. Double-click it to show it.`);
}

function finish(parts, text, seconds) {
  const picker = h(
    "select",
    { title: "Where to put it" },
    h("option", { value: "" }, "New presentation"),
    ...presentations.map((p) => h("option", { value: p.id }, `Add to ${p.title}`)),
  );
  fill(
    parts.actions,
    h("button", { type: "button", class: "primary", onclick: () => insert(text, picker.value) }, "Insert"),
    picker,
    h(
      "button",
      {
        type: "button",
        onclick: async () => {
          await navigator.clipboard.writeText(text).catch(() => {});
          toast("Copied.");
        },
      },
      "Copy",
    ),
    seconds == null ? null : h("span", { class: "ai-time", title: "Time until the first words" }, `${seconds.toFixed(1)} s`),
  );
}

async function ask(prompt) {
  if (mode === "find" || (["ask", "songs"].includes(mode) && WANTS_LYRICS.test(prompt))) {
    busy = true;
    $("ai-send").disabled = true;
    try {
      await findSong(prompt);
    } finally {
      busy = false;
      $("ai-send").disabled = false;
      $("ai-prompt").focus();
    }
    return;
  }
  const parts = card(prompt);
  parts.box.classList.add("waiting");
  let text = "";
  let seconds = null;
  const started = performance.now();
  busy = true;
  $("ai-send").disabled = true;
  try {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, prompt, history: turns.slice(-HISTORY) }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(typeof data?.detail === "string" ? data.detail : "The assistant could not answer.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      seconds ??= (performance.now() - started) / 1000;
      text += decoder.decode(value, { stream: true });
      parts.box.classList.remove("waiting");
      showSlides(parts.slides, text);
      $("ai-thread").scrollTop = $("ai-thread").scrollHeight;
    }
    text = text.trim();
    turns.push({ role: "user", content: prompt }, { role: "assistant", content: text });
    turns = turns.slice(-HISTORY);
    await loadPresentations();
    finish(parts, text, seconds);
  } catch (error) {
    parts.box.classList.remove("waiting");
    parts.box.classList.add("bad");
    fill(parts.slides, h("div", { class: "ai-slide" }, error.message));
  } finally {
    busy = false;
    $("ai-send").disabled = false;
    $("ai-prompt").focus();
  }
}

export function setUpAssistant() {
  onTab("assistant", () => {
    refreshStatus();
    loadPresentations();
    $("ai-prompt").focus();
  });
  $("ai-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const prompt = $("ai-prompt").value.trim();
    if (!prompt || busy) return;
    $("ai-prompt").value = "";
    ask(prompt);
  });
  $("ai-prompt").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      $("ai-form").requestSubmit();
    }
  });
  // The key lives in Settings, so the same one shows here and there.
  $("ai-change-key").addEventListener("click", async () => {
    await openSettings();
    const field = $("set-ai-key");
    field.scrollIntoView({ block: "center" });
    field.focus();
  });
  $("settings").addEventListener("close", refreshStatus);
  $("ai-key-save").addEventListener("click", async () => {
    const key = $("ai-key").value.trim();
    const result = $("ai-key-result");
    if (!key) {
      result.textContent = "Paste the key first.";
      return;
    }
    const provider = $("ai-provider").value;
    result.className = "";
    result.textContent = "Testing the key…";
    const checked = await testKey(provider, key, "");
    if (!checked.ok) {
      result.className = "bad";
      result.textContent = checked.message;
      return;
    }
    const saved = await attempt(() =>
      api("PATCH", "/settings", { ai_provider: provider, ai_key: key, ai_model: "" }),
    );
    if (!saved) return;
    $("ai-key").value = "";
    toast("The key works and is saved.");
    refreshStatus();
  });
}
