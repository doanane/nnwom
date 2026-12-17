// The large coloured pictures on the toolbar buttons, drawn here as SVG.

const screen = (inside) =>
  `<rect x="3" y="5" width="26" height="20" rx="1" fill="#f4f4f4" stroke="#2f2f2f"/>` +
  `<path d="M11 29h10l-2-4h-6z" fill="#d0d0d0"/>${inside}`;

const DRAWINGS = {
  new:
    `<path d="M8 3h12l6 6v20H8z" fill="#f7f7f7" stroke="#555"/>` +
    `<path d="M20 3v6h6" fill="#cfcfcf" stroke="#555"/>` +
    `<circle cx="10" cy="22" r="7" fill="#3f9d46" stroke="#fff"/>` +
    `<path d="M10 18.5v7M6.5 22h7" stroke="#fff" stroke-width="2"/>`,
  save:
    `<path d="M5 4h19l3 3v21H5z" fill="#5f6b7a" stroke="#2b333d"/>` +
    `<rect x="9" y="4" width="13" height="8" fill="#e9edf2" stroke="#2b333d"/>` +
    `<rect x="18" y="5.500" width="3" height="5" fill="#5f6b7a"/>` +
    `<rect x="9" y="17" width="14" height="11" fill="#f4f4f4" stroke="#2b333d"/>`,
  import:
    `<path d="M3 7h10l3 3h12v17H3z" fill="#4b86bd" stroke="#24486b"/>` +
    `<path d="M3 27l5-13h23l-5 13z" fill="#93c1ea" stroke="#24486b"/>`,
  web:
    `<circle cx="16" cy="16" r="12.5" fill="#2f84c9" stroke="#e8f3fc"/>` +
    `<path d="M3.5 16h25M16 3.5c-9 7-9 18 0 25M16 3.5c9 7 9 18 0 25" ` +
    `fill="none" stroke="#e8f3fc" stroke-width="1.5"/>`,
  listen:
    `<rect x="11.5" y="3" width="9" height="17" rx="4.5" fill="#f1f1f1" stroke="#333"/>` +
    `<path d="M8 15a8 8 0 0 0 16 0M16 23v5M10 28.500h12" fill="none" stroke="#f1f1f1" stroke-width="2.200"/>` +
    `<path d="M12 8h4M12 11h4M12 14h4" stroke="#777"/>`,
  follow:
    `<rect x="2.500" y="6" width="27" height="20" rx="3" fill="#2f84c9" stroke="#e8f3fc"/>` +
    `<path d="M9 11l6 5-6 5M17 11l6 5-6 5" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`,
  type:
    `<rect x="2" y="8" width="28" height="17" rx="2" fill="#ececec" stroke="#333"/>` +
    `<path d="M6 12.500h3M11 12.500h3M16 12.500h3M21 12.500h5M6 16.500h3M11 16.500h3M16 16.500h3M21 16.500h5M9 21h14" ` +
    `stroke="#3d3d3d" stroke-width="2.200"/>`,
  timer:
    `<circle cx="16" cy="17" r="11.500" fill="#f7f7f7" stroke="#333" stroke-width="1.500"/>` +
    `<path d="M13 3h6M16 3v3" stroke="#f7f7f7" stroke-width="2.500"/>` +
    `<path d="M16 17V9.500" stroke="#c23b3b" stroke-width="2"/>` +
    `<path d="M16 17l5 3" stroke="#333" stroke-width="2"/>`,
  stage:
    `<circle cx="11" cy="10" r="5" fill="#f1f1f1" stroke="#333"/>` +
    `<path d="M2 28c0-7 4-11 9-11s9 4 9 11z" fill="#f1f1f1" stroke="#333"/>` +
    `<circle cx="22" cy="11" r="4" fill="#b9d6f0" stroke="#333"/>` +
    `<path d="M20 18c6-2 10 2 10 9h-8c0-4-.500-6-2-9z" fill="#b9d6f0" stroke="#333"/>`,
  remote:
    `<rect x="9" y="3" width="14" height="26" rx="2.500" fill="#2b2b2b" stroke="#f1f1f1" stroke-width="1.500"/>` +
    `<rect x="11.500" y="7" width="9" height="16" fill="#8fc3ee"/>` +
    `<circle cx="16" cy="26" r="1.300" fill="#f1f1f1"/>`,
  settings:
    `<path fill="#e9e9e9" stroke="#333" d="M14 3h4l.700 3.700 2.600 1.100 3.100-2.100 2.900 2.900-2.100 3.100 ` +
    `1.100 2.600 3.700.700v4l-3.700.700-1.100 2.600 2.100 3.100-2.900 2.900-3.100-2.100-2.600 1.100L18 31h-4l-.700-3.700` +
    `-2.600-1.100-3.100 2.100-2.900-2.900 2.100-3.100-1.100-2.600L2 19v-4l3.700-.700 1.100-2.600-2.100-3.100 ` +
    `2.900-2.900 3.100 2.100 2.600-1.100z" transform="translate(1.600 1.200) scale(.9)"/>` +
    `<circle cx="16" cy="16.500" r="4.500" fill="#5c5c5c" stroke="#333"/>`,
  golive:
    `<rect x="3" y="5" width="26" height="22" rx="2" fill="#f4f4f4" stroke="#2f2f2f"/>` +
    `<rect x="5.500" y="7.500" width="21" height="17" fill="#35984a"/>` +
    `<path d="M9 13.500h7V10l8 6-8 6v-3.500H9z" fill="#fff"/>`,
  logo: screen(
    `<path d="M16 8.500l2.100 4.300 4.700.700-3.400 3.300.8 4.700-4.200-2.200-4.200 2.200.8-4.700-3.400-3.300 4.700-.700z" fill="#2f78c4"/>`,
  ),
  black: screen(`<path d="M5.500 22.500L26.500 7.500v15z" fill="#111"/>`),
  clear: screen(`<path d="M7 11h13M7 15h18M7 19h9" stroke="#b6b6b6" stroke-width="1.800"/>`),
  live:
    `<rect x="3" y="5" width="26" height="20" fill="#111" stroke="#f1f1f1" stroke-width="1.500"/>` +
    ["#e8e8e8", "#e6d634", "#35c6d0", "#43b649", "#c445b4", "#d63b3b", "#3552c8"]
      .map((colour, i) => `<rect x="${4.5 + i * 3.3}" y="6.5" width="3.4" height="13" fill="${colour}"/>`)
      .join("") +
    `<path d="M11 29h10l-2-4h-6z" fill="#d0d0d0"/>`,
};

/** Put the picture named in data-tool at the top of each marked button. */
export function decorateToolbar(root = document) {
  for (const button of root.querySelectorAll("[data-tool]")) {
    const template = document.createElement("template");
    template.innerHTML =
      `<svg class="tool-icon" viewBox="0 0 32 32" aria-hidden="true">` +
      `${DRAWINGS[button.dataset.tool]}</svg>`;
    button.prepend(template.content);
  }
}
