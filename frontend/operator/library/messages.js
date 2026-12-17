// The Messages tab: presentations made for a sermon, and the templates to start one.

import { icon } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, live, shared, toast } from "../core/common.js";
import { draggable } from "../core/drag.js";
import { openMenu, openMenuAt } from "../core/menu.js";
import { isTabOpen, onTab } from "../core/tabs.js";
import { preview } from "../panels/preview.js";
import { songDetails, thumbnail } from "../panels/thumbs.js";

let messages = [];

export async function loadMessages() {
  const loaded = await attempt(() => api("GET", "/messages"));
  if (!loaded) return;
  messages = loaded;
  if (isTabOpen("messages")) render();
}

const showOnScreen = (message) => {
  preview(message.id, 0);
  live("goto", { song_id: message.id, slide_index: 0 });
};

function download(message, data) {
  const name = message.title.replace(/[\/:*?"<>|]+/g, " ").trim() || "presentation";
  const link = h("a", {
    href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })),
    download: `${name}.nnwom-message`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function remove(message) {
  if (!confirm(`Delete the presentation “${message.title}”?`)) return;
  attempt(async () => {
    await api("DELETE", `/songs/${message.id}`);
    toast("Presentation deleted.");
  });
}

function menu(message) {
  return [
    { label: "Show on screen", icon: "send", action: () => showOnScreen(message) },
    { label: "Add to schedule", icon: "queue", action: () => shared.addToSetlist(message.id) },
    { label: "Edit presentation…", icon: "edit", action: () => shared.openMessageEditor(message.id) },
    {
      label: "Save as a file",
      icon: "upload",
      action: () =>
        attempt(async () => download(message, await api("GET", `/messages/${message.id}/export`))),
    },
    { label: "Delete", icon: "trash", action: () => remove(message) },
  ];
}

function render() {
  if (!messages.length) {
    fill(
      $("message-grid"),
      h(
        "div",
        { class: "empty" },
        icon("queue"),
        h("span", {}, "No presentations yet."),
        h("button", { type: "button", class: "primary", onclick: openTemplates }, "New presentation from a template"),
      ),
    );
    return;
  }
  fill(
    $("message-grid"),
    ...messages.map((message) => {
      const picture = h("button", {
        type: "button",
        class: "picture",
        title: "Click to look at it. Double-click to show it.",
        onclick: () => preview(message.id, 0),
        ondblclick: () => showOnScreen(message),
      });
      songDetails(message.id).then(
        (song) => song && picture.append(thumbnail(song.theme, song.slides[0]?.lines, song.slides[0]?.decor)),
      );
      const box = h(
        "div",
        {
          class: "tile",
          oncontextmenu: (event) => {
            event.preventDefault();
            openMenu(event.clientX, event.clientY, menu(message));
          },
        },
        picture,
        h(
          "div",
          { class: "caption" },
          icon("queue"),
          h("span", { class: "name", title: message.title }, message.title),
          h(
            "button",
            {
              type: "button",
              class: "more",
              "data-menu": "",
              title: "Options",
              "aria-label": `Options for ${message.title}`,
              onclick: (event) => openMenuAt(event.currentTarget, menu(message)),
            },
            icon("more"),
          ),
        ),
      );
      draggable(box, { song: message.id }, message.title, "queue");
      return box;
    }),
  );
}

// ---- starting a new message

async function openTemplates() {
  const templates = await attempt(() => api("GET", "/message-templates"));
  if (!templates) return;
  $("message-title").value = "";
  fill(
    $("template-grid"),
    ...templates.map((template) =>
      h(
        "button",
        {
          type: "button",
          class: "template",
          onclick: () => create(template),
        },
        h("span", {
          class: "swatch",
          style: `background: linear-gradient(${template.colors[0]}, ${template.colors[1]})`,
        }),
        h("span", { class: "name" }, template.name),
        h("span", { class: "about" }, `${template.description} · ${template.slides} slides`),
      ),
    ),
  );
  $("message-templates").showModal();
  $("message-title").focus();
}

async function create(template) {
  const title = $("message-title").value.trim() || template.name;
  $("message-templates").close();
  const made = await attempt(() => api("POST", "/messages", { template_id: template.id, title }));
  if (!made) return;
  await loadMessages();
  shared.openMessageEditor(made.id);
}

async function importFile(file) {
  const text = await file.text();
  const made = await attempt(() => api("POST", "/messages/import", { text }));
  if (!made) return;
  toast(`Opened “${made.title}”.`);
  loadMessages();
}

export function setUpMessages() {
  onTab("messages", () => {
    render();
    loadMessages();
  });
  // The only list there is, so tapping it just refreshes it.
  $("message-all").addEventListener("click", loadMessages);
  $("message-new").addEventListener("click", openTemplates);
  $("message-new-side").addEventListener("click", openTemplates);
  $("message-import").addEventListener("click", () => $("message-file").click());
  $("message-file").addEventListener("change", (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) importFile(file);
  });
  loadMessages();
}
