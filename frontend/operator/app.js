// Operator screen: start every part, then keep them in step with the server.

import { decorate } from "/static/shared/icons.js";
import { connect } from "/static/shared/socket.js";
import { $, shared } from "./core/common.js";
import { setUpDialogs } from "./dialogs/dialogs.js";
import { setUpDragging } from "./core/drag.js";
import { openEditor, setUpEditor } from "./dialogs/editor.js";
import { setUpFinder } from "./library/finder.js";
import { setUpImporting } from "./library/importing.js";
import { setUpLetterKeys } from "./core/letters.js";
import { refreshResults, setUpLibrary } from "./library/library.js";
import { highlightLive, renderLive, setUpLiveView } from "./panels/liveview.js";
import { setUpLiveType } from "./dialogs/livetype.js";
import { loadMedia, setUpMedia } from "./library/media.js";
import { setUpAssistant } from "./library/assistant.js";
import { loadMessages, setUpMessages } from "./library/messages.js";
import { setUpMessageEditor } from "./dialogs/messageeditor.js";
import { setUpMenu } from "./core/menu.js";
import { setUpMenuBar } from "./core/menubar.js";
import {
  preview,
  previewed,
  previewMedia,
  refreshPreviewTools,
  reloadPreview,
  setUpPreview,
} from "./panels/preview.js";
import { addToSetlist, loadSetlists, markScheduleItems, setUpSetlist } from "./panels/setlist.js";
import { remoteAuto, setUpFollow } from "./panels/follow.js";
import { setUpLayout } from "./core/layout.js";
import { setUpScheduleFiles } from "./dialogs/schedulefile.js";
import { setUpSyncSong } from "./dialogs/syncsong.js";
import { setUpTour } from "./dialogs/tour.js";
import { setUpViewSizes } from "./core/viewsize.js";
import { setUpShortcuts } from "./core/shortcuts.js";
import { setUpTabs } from "./core/tabs.js";
import { decorateToolbar } from "./core/toolicons.js";
import { setUpDropTargets } from "./core/targets.js";
import { loadThemes, setUpThemes } from "./library/themes.js";

let libraryTimer;

function onState(state) {
  const first = shared.live === null;
  shared.live = state;
  renderLive();
  markScheduleItems();
  // After a restart, show in Preview what was on screen.
  if (first && state.media) previewMedia(state.media);
  else if (first && state.song_id && !previewed()) {
    preview(state.song_id, state.slide_index);
  } else if (first) refreshPreviewTools();
  const shown = previewed();
  if (shown?.id === state.song_id && state.song_updated_at !== shown.updated_at) {
    reloadPreview();
  }
}

function onMessage(message) {
  if (message.type === "state") onState(message);
  if (message.type === "remote_auto") remoteAuto(message.action);
  if (message.type === "highlight") highlightLive(message);
  if (message.type === "settings") {
    const resplit =
      shared.settings && shared.settings.lines_per_slide !== message.lines_per_slide;
    shared.settings = message;
    renderLive();
    refreshPreviewTools();
    if (resplit) reloadPreview();
  }
  if (message.type === "themes") {
    loadThemes().then(reloadPreview);
    loadSetlists(); // its small pictures use the themes
  }
  if (message.type === "media") {
    loadMedia();
    loadSetlists(); // deleted media leaves the schedule
  }
  if (message.type === "songs") {
    // Live typing sends many of these in a row.
    clearTimeout(libraryTimer);
    libraryTimer = setTimeout(() => {
      refreshResults({ keepSelection: true });
      loadSetlists();
      loadMessages();
    }, 400);
  }
}

/** Warn when the files on disk are newer than the copy that is running. */
async function checkVersion() {
  try {
    const response = await fetch("/api/version");
    const copy = response.ok ? await response.json() : null;
    const old = response.status === 404 || (copy && copy.running !== copy.installed);
    $("restart-needed").hidden = !old;
  } catch {
    // Not reachable: the connection warning already says so.
  }
}

decorate();
decorateToolbar();
shared.openEditor = openEditor;
shared.addToSetlist = addToSetlist;
setUpTabs();
setUpMenu();
setUpMenuBar();
setUpDragging();
setUpPreview();
setUpLiveView();
setUpLibrary();
setUpSetlist();
setUpEditor();
setUpLiveType();
setUpFinder();
setUpDialogs();
setUpImporting();
setUpMedia();
setUpThemes();
setUpMessages();
setUpAssistant();
setUpMessageEditor();
setUpDropTargets();
setUpLetterKeys();
setUpShortcuts();
setUpFollow();
setUpLayout();
setUpViewSizes();
setUpScheduleFiles();
setUpTour();
// Closing the main window closes the projector window with it, without a wait.
addEventListener("pagehide", () => navigator.sendBeacon("/api/system/leaving"));
setUpSyncSong();
loadThemes();
checkVersion();
setInterval(checkVersion, 60_000);

let wasOffline = false;
connect(onMessage, (online) => {
  $("connection").textContent = online ? "Connected" : "Reconnecting…";
  $("connection").title = online ? "Connected" : "Not connected";
  $("connection").classList.toggle("offline", !online);
  if (online) checkVersion();
  if (online && wasOffline) {
    refreshResults({ keepSelection: true });
    loadSetlists();
    loadThemes().then(reloadPreview);
  }
  wasOffline = !online;
}, "operator");
