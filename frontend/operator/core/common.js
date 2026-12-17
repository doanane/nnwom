// Things every part of the operator screen uses.

import { icon } from "/static/shared/icons.js";
import { h } from "/static/shared/ui.js";

export const $ = (id) => document.getElementById(id);

export async function api(method, path, body) {
  const isFile = body instanceof Blob;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !isFile ? { "Content-Type": "application/json" } : {},
      body: isFile ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach Nnwom. Is its black window still open?");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  const detail = data?.detail;
  const message = Array.isArray(detail)
    ? detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join(". ")
    : detail;
  const error = new Error(message || `Something went wrong (${response.status}).`);
  error.status = response.status;
  throw error;
}

/** What an empty list shows: an icon and a few words. */
export function emptyState(iconName, words, tag = "div") {
  return h(tag, { class: "empty" }, icon(iconName), h("span", {}, words));
}

let toastTimer;
export function toast(message, bad = false) {
  const box = $("toast");
  box.textContent = message;
  box.classList.toggle("bad", bad);
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), bad ? 6000 : 2500);
}

/** Run an action; show any problem to the operator instead of failing silently. */
export async function attempt(action) {
  try {
    return await action();
  } catch (error) {
    toast(error.message, true);
    return undefined;
  }
}

let queue = Promise.resolve();
/** Send a live command. Commands arrive in the order the keys were pressed. */
export function live(action, extra = {}) {
  queue = queue.then(() => attempt(() => api("POST", "/live", { action, ...extra })));
  return queue;
}

/** What the parts of the screen share. */
export const shared = {
  live: null, // latest state from the server
  settings: null,
  themes: [],
  openEditor: null, // set at start-up, to avoid circular wiring
  addToSetlist: null,
};
