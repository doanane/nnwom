// The welcome screen and quick tour: cards that turn in 3D. It opens by itself the
// first time Nnwom is used on a laptop, and again from Help > Quick tour.

import { icon } from "/static/shared/icons.js";
import { fill, h } from "/static/shared/ui.js";
import { $ } from "../core/common.js";

const SEEN = "nnwom-tour-done";

const STEPS = [
  {
    icon: "music",
    title: "Welcome to Nnwom",
    lines: ["Songs, pictures and videos on your projector.", "A short tour shows where everything is."],
  },
  {
    icon: "search",
    title: "Find any song",
    lines: [
      "Type a title, a singer, or one line you remember.",
      "Spelling mistakes are forgiven.",
      "Press F to look on the internet.",
    ],
  },
  {
    icon: "queue",
    title: "Build the Schedule",
    lines: [
      "Drag songs, pictures and videos in.",
      "Right-click an item to rename it or add a note.",
      "Ctrl+S saves it as a .nnwom file.",
    ],
  },
  {
    icon: "send",
    title: "Preview, then Go Live",
    lines: [
      "Check it in Preview. Press Go Live (Enter).",
      "Click Live to open the projector screen.",
      "Black, Clear and Logo are always one click away.",
    ],
  },
  {
    icon: "timer",
    title: "Slides that move by themselves",
    lines: [
      "Press Auto when the song starts.",
      "−5s, +5s and Sync keep it in line.",
      "You can always press Next yourself.",
    ],
  },
  {
    icon: "edit",
    title: "Presentations for the sermon",
    lines: [
      "Choose a template in the Presentations tab.",
      "Add text boxes, shapes, pictures or a video.",
      "Prayer points are ready to use.",
    ],
  },
  {
    icon: "phone",
    title: "Your phone is a remote",
    lines: [
      "Click Remote, scan the code, type the PIN.",
      "Tap any slide to jump to it, like PowerPoint.",
      "See the schedule and start Auto from the phone.",
    ],
  },
  {
    icon: "check",
    title: "Before service",
    lines: [
      "Settings > Gospel library > Download lyrics, once.",
      "Windows key + P, then Extend, for the projector.",
      "Help > Quick tour shows this again.",
    ],
  },
];

let at = 0;
let cards = [];

function build() {
  cards = STEPS.map((step, number) =>
    h(
      "article",
      { class: "tour-card", "data-n": number, onclick: () => go(number) },
      h("div", { class: "tour-art" }, icon(step.icon)),
      h("h3", {}, step.title),
      h("ul", {}, ...step.lines.map((line) => h("li", {}, line))),
    ),
  );
  fill($("tour-stage"), ...cards);
  fill(
    $("tour-dots"),
    ...STEPS.map((step, number) =>
      h("button", {
        type: "button",
        class: "dot",
        title: step.title,
        "aria-label": `${number + 1}: ${step.title}`,
        onclick: () => go(number),
      }),
    ),
  );
}

function go(number) {
  at = Math.max(0, Math.min(number, STEPS.length - 1));
  cards.forEach((card, n) => {
    const offset = n - at;
    const far = Math.abs(offset);
    card.style.setProperty("--o", offset);
    card.classList.toggle("here", offset === 0);
    card.style.visibility = far > 2 ? "hidden" : "visible";
    card.style.zIndex = String(10 - far);
    card.style.transform = [
      `translateX(${offset * 58}%)`,
      `translateZ(${-far * 150}px)`,
      `rotateY(${Math.max(-1, Math.min(1, offset)) * -38}deg)`,
      `scale(${1 - far * 0.06})`,
    ].join(" ");
    card.style.opacity = String(far === 0 ? 1 : far === 1 ? 0.55 : 0.25);
  });
  [...$("tour-dots").children].forEach((dot, n) => dot.classList.toggle("on", n === at));
  $("tour-back").disabled = at === 0;
  $("tour-next").textContent = at === STEPS.length - 1 ? "Start using Nnwom" : "Next";
}

function finish() {
  localStorage.setItem(SEEN, "yes");
  $("tour").close();
}

export function openTour(number = 0) {
  if (!cards.length) build();
  go(number);
  $("tour").showModal();
  $("tour-next").focus();
}

export function setUpTour() {
  $("tour-next").addEventListener("click", () => {
    if (at === STEPS.length - 1) finish();
    else go(at + 1);
  });
  $("tour-back").addEventListener("click", () => go(at - 1));
  $("tour-skip").addEventListener("click", finish);
  $("tour").addEventListener("cancel", (event) => {
    event.preventDefault();
    finish();
  });
  $("tour").addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") go(at + 1);
    if (event.key === "ArrowLeft") go(at - 1);
  });
  // The front card leans toward the pointer.
  $("tour-stage").addEventListener("pointermove", (event) => {
    const card = cards[at];
    const box = $("tour-stage").getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    card?.style.setProperty("--lean", `rotateX(${(-y * 8).toFixed(1)}deg) rotateY(${(x * 10).toFixed(1)}deg)`);
  });
  $("tour-stage").addEventListener("pointerleave", () => cards[at]?.style.removeProperty("--lean"));
  $("tour-again").addEventListener("click", () => {
    $("help").close();
    openTour(0);
  });
  // Only the first time this laptop is used.
  if (!localStorage.getItem(SEEN) && !new URLSearchParams(location.search).get("open")) {
    setTimeout(() => openTour(0), 600);
  }
}
