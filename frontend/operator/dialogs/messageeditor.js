// The message editor: slides for a sermon, with a background, colours and shapes
// on each. A slide list on the left, the slide in the middle (drag its shapes),
// and what can be changed on the right.

import { shapeNode, SlideView } from "/static/shared/slideview.js";
import { fill, h } from "/static/shared/ui.js";
import { $, api, attempt, live, shared, toast } from "../core/common.js";
import { loadMessages } from "../library/messages.js";
import { reloadPreview } from "../panels/preview.js";
import { forgetSongs, thumbnail } from "../panels/thumbs.js";

const SHAPES = [
  ["rectangle", "Box", 30, 20],
  ["rounded", "Rounded box", 30, 20],
  ["ellipse", "Circle", 14, 25],
  ["triangle", "Triangle", 14, 25],
  ["diamond", "Diamond", 14, 25],
  ["line", "Line", 30, 1],
  ["arrow", "Arrow", 22, 14],
  ["cross", "Cross", 8, 18],
  ["star", "Star", 12, 21],
  ["heart", "Heart", 12, 21],
];
const PER_SLIDE = 5; // messages show up to five lines on a slide
const USUAL = { text_color: "#ffffff" };

let message = null; // { id, title, slides: [{ label, lines, design }] }
let index = 0;
let chosen = null; // id of the selected shape
let media = [];
let view = null;
let changed = false;
let saving = false;
let drawTimer;

const slide = () => message.slides[index];
const design = () => (slide().design ??= { ...USUAL, shapes: [] });
const shapes = () => (design().shapes ??= []);
const texts = () => (design().texts ??= []);
const picked = () => shapes().find((shape) => shape.id === chosen);
const pickedText = () => texts().find((text) => text.id === chosen);
const MAIN = "main"; // the slide's own words, which can be moved like a box
const USUAL_BOX = { x: 5, y: 6, w: 90, h: 88 };
const mainBox = () => design().text_box ?? USUAL_BOX;
const baseTheme = () => shared.themes.find((t) => t.is_default) ?? {};

/** The look sent to the screen: pictures and videos get their address. */
function decorOf(look = {}) {
  const back = look.background && { ...look.background };
  if (back) {
    const item = media.find((m) => m.id === back.media_id);
    back.url = item && item.kind === back.type ? item.url : null;
    if (back.type !== "color" && !back.url) back.type = "color";
  }
  return { ...look, ...(back ? { background: back } : {}) };
}

function touch() {
  changed = true;
  $("me-status").textContent = "Not saved";
}

// ---- drawing

function paint() {
  view.show({
    theme: baseTheme(),
    lines: slide().lines,
    decor: decorOf(design()),
    settings: shared.settings ?? {},
  });
}

function drawCanvas() {
  paint();
  drawHandles();
}

/** Put a shape's box where the shape is, without rebuilding the boxes. */
function place(box, shape) {
  box.style.left = `${shape.x}%`;
  box.style.top = `${shape.y}%`;
  box.style.width = `${shape.w}%`;
  box.style.height = `${Math.max(shape.h, 1.5)}%`;
}

function markChosen() {
  $("me-handles").querySelectorAll(".handle").forEach((box) => {
    box.classList.toggle("on", box.dataset.id === chosen);
  });
}

function drawHandles() {
  const make = (id, item, extra = "") => {
    const box = h(
      "div",
      {
        class: `handle${extra}${id === chosen ? " on" : ""}`,
        "data-id": id,
        title: "Drag to move. Double-click to type.",
        onpointerdown: (event) => begin(event, id, "move", box),
        ondblclick: () => typeIn(id),
      },
      h("span", { class: "grip", onpointerdown: (event) => begin(event, id, "size", box) }),
    );
    place(box, item);
    return box;
  };
  fill(
    $("me-handles"),
    make(MAIN, mainBox(), " main"),
    ...shapes().map((shape) => make(shape.id, shape, " shape")),
    ...texts().map((text) => make(text.id, text, " text")),
  );
}

function drawList() {
  fill(
    $("me-list"),
    ...message.slides.map((item, number) => {
      const row = h(
        "li",
        { class: number === index ? "on" : "" },
        h(
          "button",
          {
            type: "button",
            onclick: () => go(number),
            title: item.label,
          },
          h("span", { class: "number" }, String(number + 1)),
          h("span", { class: "pic" }, thumbnail(baseTheme(), item.lines, decorOf(item.design))),
          h("span", { class: "label" }, item.label),
        ),
      );
      return row;
    }),
  );
}

/** Redraw the small pictures a moment after the last change. */
function later() {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(drawList, 350);
}

function showFields() {
  const look = design();
  $("me-label").value = slide().label;
  $("me-lines").value = slide().lines.join("\n");
  $("me-text-color").value = look.text_color ?? "#ffffff";
  $("me-text-size").value = look.text_size ?? 100;
  for (const button of $("me-align").children) {
    button.classList.toggle("on", (look.align ?? "center") === button.dataset.align);
  }
  for (const button of $("me-position").children) {
    button.classList.toggle("on", (look.position ?? "center") === button.dataset.position);
  }
  const back = look.background ?? { type: "color", color: "#000000" };
  $("me-bg-type").value = back.type;
  $("me-bg-color").value = back.color ?? "#000000";
  $("me-bg-color2").value = back.color2 ?? back.color ?? "#000000";
  $("me-bg-dim").value = back.dim ?? 30;
  $("me-dim-row").hidden = back.type === "color";
  drawMedia(back);
  showShapeTools();
}

function drawMedia(back) {
  const items = media.filter((m) => m.kind === back.type);
  $("me-media").hidden = back.type === "color";
  fill(
    $("me-media"),
    ...(items.length
      ? items.map((item) =>
          h(
            "button",
            {
              type: "button",
              class: item.id === back.media_id ? "pick on" : "pick",
              title: item.name,
              onclick: () => setBackground({ media_id: item.id }),
            },
            item.kind === "image"
              ? h("img", { src: item.url, alt: item.name, draggable: "false" })
              : h("video", { src: `${item.url}#t=0.5`, muted: true, preload: "metadata" }),
          ),
        )
      : [h("p", { class: "help" }, "Add pictures or videos in the Media tab first.")]),
  );
}

function showShapeTools() {
  const text = pickedText();
  $("me-text-tools").hidden = !text;
  $("me-main-tools").hidden = chosen !== MAIN;
  if (text) {
    $("me-tx-color").value = text.color;
    $("me-tx-size").value = text.size;
    for (const button of $("me-tx-align").children) {
      button.classList.toggle("on", text.align === button.dataset.align);
    }
    $("me-tx-bold").classList.toggle("on", text.bold !== false);
    $("me-tx-italic").classList.toggle("on", Boolean(text.italic));
  }
  const shape = picked();
  $("me-shape-tools").hidden = !shape;
  if (!shape) return;
  $("me-sh-fill").value = shape.fill || "#ffffff";
  $("me-sh-stroke").value = shape.stroke || "#ffffff";
  $("me-sh-width").value = shape.stroke_width ?? 0;
  $("me-sh-opacity").value = Math.round((shape.opacity ?? 1) * 100);
  $("me-sh-rotate").value = shape.rotate ?? 0;
}

function refresh({ fields = true } = {}) {
  drawCanvas();
  later();
  if (fields) showFields();
}

// ---- changing the slide

function go(number) {
  index = Math.max(0, Math.min(number, message.slides.length - 1));
  chosen = null;
  drawList();
  refresh();
}

function setBackground(values) {
  const back = { type: "color", color: "#000000", ...design().background, ...values };
  design().background = back;
  touch();
  refresh();
}

function addShape(kind) {
  const [, , w, h] = SHAPES.find((s) => s[0] === kind);
  const shape = {
    id: `s${Date.now().toString(36)}`,
    kind,
    x: 50 - w / 2,
    y: 50 - h / 2,
    w,
    h,
    fill: "#ffd36b",
    stroke: "",
    stroke_width: 0,
    opacity: 1,
    rotate: 0,
  };
  shapes().push(shape);
  chosen = shape.id;
  touch();
  refresh();
}

/** The thing a handle stands for: a shape, a text box, or the slide's words. */
function target(id) {
  if (id === MAIN) return (design().text_box ??= { ...USUAL_BOX });
  return shapes().find((shape) => shape.id === id) ?? texts().find((text) => text.id === id);
}

/** Drag to move, or drag the corner to resize. */
function begin(event, id, how, box) {
  event.preventDefault();
  event.stopPropagation();
  chosen = id;
  const item = target(id);
  if (!item) return;
  const canvas = $("me-canvas").getBoundingClientRect();
  const from = { pointerX: event.clientX, pointerY: event.clientY, ...item };
  const grabbed = event.currentTarget;
  grabbed.setPointerCapture(event.pointerId);
  const move = (at) => {
    const dx = ((at.clientX - from.pointerX) / canvas.width) * 100;
    const dy = ((at.clientY - from.pointerY) / canvas.height) * 100;
    if (how === "move") {
      item.x = round(from.x + dx);
      item.y = round(from.y + dy);
    } else {
      item.w = Math.max(3, round(from.w + dx));
      item.h = Math.max(id === MAIN || texts().includes(item) ? 3 : 0, round(from.h + dy));
    }
    touch();
    place(box, item);
    paint(); // the boxes stay, or the pointer would lose the one it holds
  };
  const end = () => {
    grabbed.removeEventListener("pointermove", move);
    grabbed.removeEventListener("pointerup", end);
    showShapeTools();
    later();
  };
  grabbed.addEventListener("pointermove", move);
  grabbed.addEventListener("pointerup", end);
  showShapeTools();
  markChosen();
}

/** Double-click: type straight into the box. */
function typeIn(id) {
  const item = target(id);
  const area = $("me-canvas").getBoundingClientRect();
  const box = $("me-handles").querySelector(`[data-id="${id}"]`);
  if (!item || !box) return;
  const rect = box.getBoundingClientRect();
  const input = h("textarea", {
    class: "me-inline",
    spellcheck: "true",
    style: `left:${rect.left - area.left}px;top:${rect.top - area.top}px;width:${Math.max(rect.width, 200)}px;height:${Math.max(rect.height, 70)}px`,
    onpointerdown: (event) => event.stopPropagation(),
    ondblclick: (event) => event.stopPropagation(),
  });
  input.value = id === MAIN ? slide().lines.join("\n") : item.text;
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    if (keep) {
      if (id === MAIN) {
        slide().lines = input.value.split("\n").map((l) => l.trim()).filter(Boolean);
      } else {
        item.text = input.value;
      }
      touch();
    }
    input.remove();
    refresh();
  };
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") finish(false);
    else if (event.key === "Enter" && event.ctrlKey) finish(true);
  });
  $("me-canvas").append(input);
  input.focus();
  input.select();
}

function addText() {
  const text = {
    id: `t${Date.now().toString(36)}`,
    text: "Double click to edit",
    x: 20,
    y: 42,
    w: 60,
    h: 16,
    color: design().text_color ?? "#ffffff",
    size: 60,
    align: "center",
    bold: true,
    italic: false,
  };
  texts().push(text);
  chosen = text.id;
  touch();
  refresh();
  typeIn(text.id);
}

const round = (number) => Math.round(number * 10) / 10;

function newSlide(copy) {
  const from = slide();
  const look = JSON.parse(JSON.stringify(from.design ?? { ...USUAL, shapes: [] }));
  if (!copy) {
    look.shapes = [];
    look.texts = [];
    delete look.text_box;
  }
  message.slides.splice(index + 1, 0, {
    label: copy ? `${from.label} 2` : `Slide ${message.slides.length + 1}`,
    lines: copy ? [...from.lines] : ["Type here"],
    design: look,
  });
  touch();
  go(index + 1);
}

function removeSlide() {
  if (message.slides.length === 1) {
    toast("A presentation needs at least one slide.", true);
    return;
  }
  message.slides.splice(index, 1);
  touch();
  go(Math.min(index, message.slides.length - 1));
}

function moveSlide(step) {
  const to = index + step;
  if (to < 0 || to >= message.slides.length) return;
  const [item] = message.slides.splice(index, 1);
  message.slides.splice(to, 0, item);
  touch();
  go(to);
}

// ---- opening, saving, closing

function prepare(data) {
  for (const item of data.slides) {
    item.design ??= {};
    item.design.shapes ??= [];
    item.design.shapes.forEach((shape, n) => (shape.id ??= `s${n}`));
    item.design.texts ??= [];
    item.design.texts.forEach((text, n) => (text.id ??= `t${n}`));
    item.design.text_color ??= "#ffffff";
  }
  return data;
}

export async function openMessageEditor(id) {
  const [loaded, files] = await Promise.all([
    attempt(() => api("GET", `/messages/${id}`)),
    attempt(() => api("GET", "/media")),
  ]);
  if (!loaded) return;
  media = files ?? [];
  message = prepare(loaded);
  index = 0;
  chosen = null;
  changed = false;
  $("me-title").value = message.title;
  $("me-status").textContent = "";
  $("message-editor").showModal();
  view ??= new SlideView($("me-view"), { video: "still" });
  drawList();
  refresh();
}

async function save() {
  if (saving || !message) return false;
  saving = true;
  try {
    const title = $("me-title").value.trim() || message.title;
    message = prepare(
      await api("PUT", `/messages/${message.id}`, { title, slides: message.slides }),
    );
    index = Math.min(index, message.slides.length - 1);
    changed = false;
    $("me-status").textContent = "Saved";
    forgetSongs();
    loadMessages();
    reloadPreview();
    drawList();
    return true;
  } catch (error) {
    toast(error.message, true);
    return false;
  } finally {
    saving = false;
  }
}

/** The number of the first projector slide made from editor slide `number`. */
function projectorSlide(number) {
  return message.slides
    .slice(0, number)
    .reduce((sum, item) => sum + Math.max(1, Math.ceil(item.lines.length / PER_SLIDE)), 0);
}

async function showLive() {
  if (!(await save())) return;
  live("goto", { song_id: message.id, slide_index: projectorSlide(index) });
}

function close() {
  if (changed && !confirm("Close without saving your changes to this presentation?")) return;
  $("message-editor").close();
}

async function exportFile() {
  if (!(await save())) return;
  const data = await attempt(() => api("GET", `/messages/${message.id}/export`));
  if (!data) return;
  const name = message.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "presentation";
  const link = h("a", {
    href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })),
    download: `${name}.nnwom-message`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ---- wiring

function onInput(id, action, { fields = false } = {}) {
  $(id).addEventListener("input", (event) => {
    action(event.target.value, event.target);
    touch();
    refresh({ fields });
  });
}

export function setUpMessageEditor() {
  shared.openMessageEditor = openMessageEditor;

  $("me-title").addEventListener("input", touch);
  onInput("me-label", (v) => (slide().label = v));
  onInput("me-lines", (v) => (slide().lines = v.split("\n").map((l) => l.trim()).filter(Boolean)));
  onInput("me-text-color", (v) => (design().text_color = v));
  onInput("me-text-size", (v) => (design().text_size = Number(v)));
  for (const button of $("me-align").children) {
    button.addEventListener("click", () => {
      design().align = button.dataset.align;
      touch();
      refresh();
    });
  }
  for (const button of $("me-position").children) {
    button.addEventListener("click", () => {
      design().position = button.dataset.position;
      touch();
      refresh();
    });
  }

  $("me-bg-type").addEventListener("change", (event) => {
    setBackground({ type: event.target.value });
  });
  onInput("me-bg-color", (v) => setBackground({ color: v }));
  onInput("me-bg-color2", (v) => setBackground({ color2: v }));
  onInput("me-bg-dim", (v) => setBackground({ dim: Number(v) }));
  $("me-bg-all").addEventListener("click", () => {
    const back = design().background;
    if (!back) return;
    for (const item of message.slides) (item.design ??= {}).background = { ...back };
    touch();
    refresh();
    toast("Every slide has this background now.");
  });

  fill(
    $("me-shapes"),
    ...SHAPES.map(([kind, name]) => {
      const holder = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      holder.setAttribute("viewBox", "0 0 100 100");
      holder.append(
        shapeNode({
          kind, x: 8, y: kind === "line" ? 50 : 8, w: 84, h: kind === "line" ? 0 : 84,
          fill: "#cfd6e4", stroke: "", stroke_width: 0, opacity: 1, rotate: 0,
        }),
      );
      return h(
        "button",
        { type: "button", class: "shape", title: name, "aria-label": name, onclick: () => addShape(kind) },
        holder,
      );
    }),
  );
  const edit = (id, key, convert = (v) => v) =>
    onInput(id, (v) => {
      const shape = picked();
      if (shape) shape[key] = convert(v);
    });
  edit("me-sh-fill", "fill");
  edit("me-sh-stroke", "stroke");
  edit("me-sh-width", "stroke_width", Number);
  edit("me-sh-opacity", "opacity", (v) => Number(v) / 100);
  edit("me-sh-rotate", "rotate", Number);
  $("me-sh-del").addEventListener("click", deleteShape);
  $("me-sh-front").addEventListener("click", () => reorder(1));
  $("me-sh-back").addEventListener("click", () => reorder(-1));

  $("me-canvas").addEventListener("pointerdown", () => {
    chosen = null;
    markChosen();
    showShapeTools();
  });
  $("me-add-text").addEventListener("click", addText);
  const editText = (id, key, convert = (v) => v) =>
    onInput(id, (v) => {
      const text = pickedText();
      if (text) text[key] = convert(v);
    });
  editText("me-tx-color", "color");
  editText("me-tx-size", "size", Number);
  for (const button of $("me-tx-align").children) {
    button.addEventListener("click", () => {
      const text = pickedText();
      if (!text) return;
      text.align = button.dataset.align;
      touch();
      refresh({ fields: false });
      showShapeTools();
    });
  }
  for (const [id, key] of [["me-tx-bold", "bold"], ["me-tx-italic", "italic"]]) {
    $(id).addEventListener("click", () => {
      const text = pickedText();
      if (!text) return;
      text[key] = key === "bold" ? text.bold === false : !text.italic;
      touch();
      refresh({ fields: false });
      showShapeTools();
    });
  }
  $("me-tx-del").addEventListener("click", deleteShape);
  $("me-main-reset").addEventListener("click", () => {
    delete design().text_box;
    touch();
    refresh({ fields: false });
    showShapeTools();
  });
  $("me-add").addEventListener("click", () => newSlide(false));
  $("me-dup").addEventListener("click", () => newSlide(true));
  $("me-del").addEventListener("click", removeSlide);
  $("me-up").addEventListener("click", () => moveSlide(-1));
  $("me-down").addEventListener("click", () => moveSlide(1));
  $("me-apply").addEventListener("click", save);
  $("me-live").addEventListener("click", showLive);
  $("me-close").addEventListener("click", close);
  $("me-export").addEventListener("click", exportFile);

  const dialog = $("message-editor");
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("keydown", (event) => {
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName);
    if (event.ctrlKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    } else if (!typing && chosen && ["Delete", "Backspace"].includes(event.key)) {
      event.preventDefault();
      deleteShape();
    }
  });
}

function deleteShape() {
  if (chosen === MAIN) return; // the slide's own words stay; "Reset" puts them back
  design().shapes = shapes().filter((shape) => shape.id !== chosen);
  design().texts = texts().filter((text) => text.id !== chosen);
  chosen = null;
  touch();
  refresh();
}

function reorder(step) {
  const list = shapes();
  const from = list.findIndex((shape) => shape.id === chosen);
  const to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return;
  const [shape] = list.splice(from, 1);
  list.splice(to, 0, shape);
  touch();
  refresh({ fields: false });
}
