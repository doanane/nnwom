import { useEffect, useState } from "react";
import { useAudio, useFollow } from "./audio";

/** The buttons beside the live title while slides move by themselves. */
export function FollowControls({ timingOpen, onTiming }: { timingOpen: boolean; onTiming: () => void }) {
  const { follower } = useAudio();
  const follow = useFollow();
  return (
    <span id="follow-controls" hidden={!follow.following}>
      <button id="follow-back" type="button" title="The slides are too early: hold them back 5 seconds" onClick={follower.back}>−5s</button>
      <button id="follow-forward" type="button" title="The slides are late: move on 5 seconds" onClick={follower.forward}>+5s</button>
      <button id="follow-sync" type="button" title="This slide's first line is being sung right now" onClick={follower.syncHere}>Sync</button>
      <button id="follow-pause" type="button" title="Stop the clock, then carry on" className={follow.paused ? "on" : ""} onClick={follower.togglePause}>{follow.paused ? "Resume" : "Pause"}</button>
      <button id="follow-timing" type="button" title="Set the seconds for this song" className={timingOpen ? "on" : ""} onClick={onTiming}>Timing</button>
    </span>
  );
}

/** The seconds for this song: the operator sets them. */
export function TimingPop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { follower, openSync } = useAudio();
  const follow = useFollow();
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest("#timing-pop, #follow-timing")) onClose();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, onClose]);
  return (
    <div id="timing-pop" hidden={!open || !follow.following}>
      <h3>Timing for this song</h3>
      <div className="row">
        <span>Slides move later by</span>
        <span className="stepper">
          <button id="delay-less" type="button" aria-label="Less delay" onClick={() => follower.changeDelay(-1)}>−</button>
          <output id="delay-value">{follow.delay}</output>
          <button id="delay-more" type="button" aria-label="More delay" onClick={() => follower.changeDelay(1)}>+</button>
        </span>
      </div>
      <div className="row">
        <span>Time for each line</span>
        <span className="stepper">
          <button id="perline-less" type="button" aria-label="Shorter lines" disabled={follow.perLineLocked} onClick={() => follower.changePerLine(-1)}>−</button>
          <output id="perline-value">{follow.perLine}</output>
          <button id="perline-more" type="button" aria-label="Longer lines" disabled={follow.perLineLocked} onClick={() => follower.changePerLine(1)}>+</button>
          <button id="perline-auto" type="button" title="Work it out from the words" disabled={follow.perLineLocked} onClick={follower.perLineAuto}>Auto</button>
        </span>
      </div>
      <p id="timing-note" className="help">{follow.note}</p>
      <div className="bar">
        <button id="timing-teach" type="button" title="Sing the song once and press Next as each slide starts" className={follow.teaching ? "on" : ""} onClick={follower.toggleTeaching}>{follow.teachLabel}</button>
        <button id="timing-recording" type="button" title="Play a recording and press Space as each slide starts" onClick={() => follow.song && openSync(follow.song)}>From a recording…</button>
        <span className="spacer" />
        <button id="timing-reset" type="button" title="Forget this song's timing and settings" onClick={() => void follower.resetTiming()}>Reset</button>
      </div>
    </div>
  );
}

export function useTimingPop() {
  const [open, setOpen] = useState(false);
  return { open, toggle: () => setOpen((o) => !o), close: () => setOpen(false) };
}
