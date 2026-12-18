import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";
import { dragProps } from "./dnd";
import { Icon } from "./icons";
import { useMenu } from "./Menu";
import { useOp } from "./store";
import { Thumb } from "./Thumb";
import { useToast } from "./Toast";
import { useSongDetails } from "./songCache";

type Message = { id: string; title: string };
type Template = { id: string; name: string; description: string; slides: number; colors: [string, string] };

function Picture({ message, onShow }: { message: Message; onShow: () => void }) {
  const op = useOp();
  const song = useSongDetails(message.id, op.songsVersion);
  const first = song?.slides[0];
  return (
    <button type="button" className="picture" title="Click to look at it. Double-click to show it." onClick={() => void op.previewSong(message.id, 0)} onDoubleClick={onShow}>
      {song && <Thumb theme={song.theme} lines={first?.lines} decor={first?.decor} settings={op.settings} />}
    </button>
  );
}

/** The Presentations tab: slides made for a sermon, and the templates to start one. */
export function MessagesTab({ onEdit }: { onEdit: (id: string) => void }) {
  const op = useOp();
  const { toast, attempt } = useToast();
  const { openMenu, openMenuAt } = useMenu();
  const [messages, setMessages] = useState<Message[]>([]);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [title, setTitle] = useState("");

  const load = useCallback(async () => {
    const loaded = await attempt(() => api<Message[]>("GET", "/messages"));
    if (loaded) setMessages(loaded);
  }, [attempt]);

  // A presentation can be added or removed from elsewhere (the AI Assistant, a schedule file).
  useEffect(() => {
    void load();
  }, [load, op.songsVersion, op.libraryVersion]);

  const showOnScreen = (message: Message) => {
    void op.previewSong(message.id, 0);
    void op.liveCommand("goto", { song_id: message.id, slide_index: 0 });
  };

  const download = (message: Message, data: unknown) => {
    const name = message.title.replace(/[/\\:*?"<>|]+/g, " ").trim() || "presentation";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    link.download = `${name}.nnwom-message`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const remove = (message: Message) => {
    if (!confirm(`Delete the presentation “${message.title}”?`)) return;
    void attempt(async () => {
      await api("DELETE", `/songs/${message.id}`);
      toast("Presentation deleted.");
      op.bumpSongs();
      op.bumpLibrary();
      await load();
    });
  };

  const menu = (message: Message) => [
    { label: "Show on screen", icon: "send", action: () => showOnScreen(message) },
    { label: "Add to schedule", icon: "queue", action: () => void op.schedule([{ song_id: message.id }]) },
    { label: "Edit presentation…", icon: "edit", action: () => onEdit(message.id) },
    { label: "Save as a file", icon: "upload", action: () => void attempt(async () => download(message, await api("GET", `/messages/${message.id}/export`))) },
    { label: "Delete", icon: "trash", action: () => remove(message) },
  ];

  const openTemplates = async () => {
    const list = await attempt(() => api<Template[]>("GET", "/message-templates"));
    if (!list) return;
    setTitle("");
    setTemplates(list);
  };

  const create = async (template: Template) => {
    const name = title.trim() || template.name;
    setTemplates(null);
    const made = await attempt(() => api<Message>("POST", "/messages", { template_id: template.id, title: name }));
    if (!made) return;
    await load();
    onEdit(made.id);
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    const made = await attempt(() => api<Message>("POST", "/messages/import", { text }));
    if (!made) return;
    toast(`Opened “${made.title}”.`);
    await load();
  };

  return (
    <div id="tab-messages" className="tab">
      <aside className="tree">
        <h3>Presentations</h3>
        <button id="message-all" type="button" className="active" onClick={() => void load()}><Icon name="queue" />All presentations</button>
        <button id="message-new-side" type="button" onClick={() => void openTemplates()}><Icon name="plus" />New presentation…</button>
        <p className="help side-help">Slides for what is preached: points, scripture, prayer points. Type them while the pastor speaks.</p>
      </aside>
      <div className="content">
        <div id="message-grid" className="gallery">
          {messages.length === 0 ? (
            <div className="empty">
              <Icon name="queue" />
              <span>No presentations yet.</span>
              <button type="button" className="primary" onClick={() => void openTemplates()}>New presentation from a template</button>
            </div>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className="tile"
                onContextMenu={(event) => {
                  event.preventDefault();
                  openMenu(event.clientX, event.clientY, menu(message));
                }}
                {...dragProps({ song: message.id }, message.title, "queue")}
              >
                <Picture message={message} onShow={() => showOnScreen(message)} />
                <div className="caption">
                  <Icon name="queue" />
                  <span className="name" title={message.title}>{message.title}</span>
                  <button type="button" className="more" data-menu="" title="Options" aria-label={`Options for ${message.title}`} onClick={(event) => openMenuAt(event.currentTarget, menu(message))}>
                    <Icon name="more" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="library-footer">
          <button id="message-new" type="button" className="compact" title="New presentation from a template" aria-label="New presentation" onClick={() => void openTemplates()}><Icon name="plus" /></button>
          <button id="message-import" type="button" className="compact" title="Open a presentation file" aria-label="Open a presentation file" onClick={() => document.getElementById("message-file")?.click()}><Icon name="import" /></button>
          <span id="message-status" role="status" />
        </div>
        <input
          id="message-file"
          type="file"
          accept=".json,.nnwom-message,application/json"
          hidden
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>
      <Dialog id="message-templates" open={templates !== null} onClose={() => setTemplates(null)}>
        <h2>New presentation</h2>
        <label className="stack">Title
          <input id="message-title" type="text" maxLength={200} placeholder="For example: Faith that moves" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div id="template-grid" className="gallery">
          {templates?.map((template) => (
            <button key={template.id} type="button" className="template" onClick={() => void create(template)}>
              <span className="swatch" style={{ background: `linear-gradient(${template.colors[0]}, ${template.colors[1]})` }} />
              <span className="name">{template.name}</span>
              <span className="about">{`${template.description} · ${template.slides} slides`}</span>
            </button>
          ))}
        </div>
        <div className="bar">
          <span className="spacer" />
          <button type="button" onClick={() => setTemplates(null)}>Cancel</button>
        </div>
      </Dialog>
    </div>
  );
}
