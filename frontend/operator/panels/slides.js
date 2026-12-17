// A song's slides as numbered rows, used by Preview and Live.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";

export function slideRows(slides, { title, onclick, ondblclick }) {
  return slides.map((slide) => {
    const first = slide.first_line === 0;
    const key = first && slide.section_index < 9;
    return h(
      "button",
      {
        type: "button",
        class: `slide-row section-${slide.section_type}${slide.in_order ? "" : " unused"}`,
        "data-index": slide.index,
        title: slide.in_order ? title : "Not in the song order, but you can still show it",
        onclick: () => onclick(slide.index),
        ondblclick: () => ondblclick?.(slide.index),
      },
      h(
        "span",
        { class: "number" },
        String(slide.index + 1),
        icon("screen"),
      ),
      h(
        "span",
        { class: "tag" },
        h("span", {}, first ? slide.section_label : ""),
        key &&
          h(
            "kbd",
            { title: `Press ${slide.section_index + 1} to jump here` },
            String(slide.section_index + 1),
          ),
      ),
      h(
        "span",
        { class: "words" },
        ...slide.lines.map((line) => h("div", {}, line)),
      ),
    );
  });
}
