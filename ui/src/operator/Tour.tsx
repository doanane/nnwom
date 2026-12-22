import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";
import { useDialogs } from "./dialogState";
import { Icon } from "./icons";

const SEEN = "nnwom-tour-done";

const STEPS = [
  { icon: "music", title: "Welcome to Nnwom", lines: ["Songs, pictures and videos on your projector.", "A short tour shows where everything is."] },
  { icon: "search", title: "Find any song", lines: ["Type a title, a singer, or one line you remember.", "Spelling mistakes are forgiven.", "Press F to look on the internet."] },
  { icon: "book", title: "Scripture in seconds", lines: ["Open the Bible tab and type John 3:16.", "Click verses to choose them, then press Show.", "King James and Basic English are included."] },
  { icon: "queue", title: "Build the Schedule", lines: ["Drag songs, pictures and videos in.", "Right-click an item to rename it or add a note.", "Ctrl+S saves it as a .nnwom file."] },
  { icon: "send", title: "Preview, then Go Live", lines: ["Check it in Preview. Press Go Live (Enter).", "Click Live to open the projector screen.", "Black, Clear and Logo are always one click away."] },
  { icon: "timer", title: "Slides that move by themselves", lines: ["Press Auto when the song starts.", "−5s, +5s and Sync keep it in line.", "You can always press Next yourself."] },
  { icon: "edit", title: "Presentations for the sermon", lines: ["Choose a template in the Presentations tab.", "Add text boxes, shapes, pictures or a video.", "Prayer points are ready to use."] },
  { icon: "phone", title: "Your phone is a remote", lines: ["Click Remote, scan the code, type the PIN.", "Tap any slide to jump to it, like PowerPoint.", "See the schedule and start Auto from the phone."] },
  { icon: "check", title: "Before service", lines: ["Settings > Song library > Download lyrics, and Listening > Download, once.", "Windows key + P, then Extend, for the projector.", "Help > Show Getting Started brings this back."] },
];

/** The welcome screen and quick tour: cards that turn in 3D. It opens by itself the first time Nnwom is used on a laptop. */
export function Tour() {
  const dialogs = useDialogs();
  const open = dialogs.current === "tour";
  const [at, setAt] = useState(0);
  const [lean, setLean] = useState("");

  useEffect(() => {
    if (open) setAt(0);
  }, [open]);

  // Only the first time this laptop is used.
  useEffect(() => {
    if (localStorage.getItem(SEEN) || new URLSearchParams(location.search).get("open")) return;
    const timer = setTimeout(() => dialogs.open("tour"), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (n: number) => setAt(Math.max(0, Math.min(n, STEPS.length - 1)));
  const finish = () => {
    localStorage.setItem(SEEN, "yes");
    dialogs.close();
  };
  const last = at === STEPS.length - 1;

  return (
    <Dialog id="tour" open={open} onClose={finish}>
      <div
        style={{ display: "contents" }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") go(at + 1);
          if (event.key === "ArrowLeft") go(at - 1);
        }}
      >
        <div
          id="tour-stage"
          className="tour-stage"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width - 0.5;
            const y = (event.clientY - box.top) / box.height - 0.5;
            setLean(`rotateX(${(-y * 8).toFixed(1)}deg) rotateY(${(x * 10).toFixed(1)}deg)`);
          }}
          onPointerLeave={() => setLean("")}
        >
          {STEPS.map((step, n) => {
            const offset = n - at;
            const far = Math.abs(offset);
            return (
              <article
                key={step.title}
                className={`tour-card${offset === 0 ? " here" : ""}`}
                data-n={n}
                onClick={() => go(n)}
                style={
                  {
                    "--o": offset,
                    ...(offset === 0 && lean ? { "--lean": lean } : {}),
                    visibility: far > 2 ? "hidden" : "visible",
                    zIndex: 10 - far,
                    transform: `translateX(${offset * 58}%) translateZ(${-far * 150}px) rotateY(${Math.max(-1, Math.min(1, offset)) * -38}deg) scale(${1 - far * 0.06})`,
                    opacity: far === 0 ? 1 : far === 1 ? 0.55 : 0.25,
                  } as React.CSSProperties
                }
              >
                <div className="tour-art"><Icon name={step.icon} /></div>
                <h3>{step.title}</h3>
                <ul>{step.lines.map((line) => <li key={line}>{line}</li>)}</ul>
              </article>
            );
          })}
        </div>
        <div className="tour-bar">
          <button id="tour-skip" type="button" onClick={finish}>Skip</button>
          <div id="tour-dots" className="tour-dots">
            {STEPS.map((step, n) => (
              <button key={step.title} type="button" className={`dot${n === at ? " on" : ""}`} title={step.title} aria-label={`${n + 1}: ${step.title}`} onClick={() => go(n)} />
            ))}
          </div>
          <button id="tour-back" type="button" disabled={at === 0} onClick={() => go(at - 1)}>Back</button>
          <button id="tour-next" type="button" className="primary" autoFocus onClick={() => (last ? finish() : go(at + 1))}>{last ? "Start using Nnwom" : "Next"}</button>
        </div>
      </div>
    </Dialog>
  );
}
