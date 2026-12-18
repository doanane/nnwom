import { useAudio, useFinder } from "./audio";
import { dragProps } from "./dnd";
import { Icon } from "./icons";
import { keyOf, type Result } from "./finder";
import { EmptyState } from "./SlideRows";

const CONFIDENCE = { recording: "Recording", strong: "Strong", possible: "Possible", weak: "Check" };

function Marked({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const letters = Array.from(text);
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], i) => {
    parts.push(letters.slice(at, start).join(""));
    parts.push(<mark key={i}>{letters.slice(start, end).join("")}</mark>);
    at = end;
  });
  parts.push(letters.slice(at).join(""));
  return <>{parts}</>;
}

/** Online & Listen: search by typing or by listening, check the words, then show the song. */
export function OnlineTab() {
  const { finder, finderInput, closeFinder } = useAudio();
  const view = useFinder();
  const picked = view.chosen;
  const saved = Boolean(picked?.song_id) && picked?.source === "Your songs";

  return (
    <div id="tab-online" className="tab" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); closeFinder(); } }}>
      <div id="finder">
        <div className="finder-left">
          <div className="bar">
            <div className="searchbox">
              <Icon name="globe" />
              <input
                id="finder-input"
                ref={finderInput}
                type="search"
                placeholder="Title, singer, or a line from the song"
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    // Enter searches; Enter again on the same words shows the chosen song.
                    const same = event.currentTarget.value.trim() === finder.searchedText;
                    if (event.ctrlKey || (same && picked)) {
                      if (picked) void finder.use(picked, { show: true });
                    } else void finder.searchTyped(event.currentTarget.value);
                  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    finder.move(event.key === "ArrowDown" ? 1 : -1);
                  }
                }}
              />
            </div>
            <button id="finder-search" type="button" className="primary" onClick={() => void finder.searchTyped(finderInput.current?.value ?? "")}>
              <Icon name="search" /><span className="label">Search</span>
            </button>
            <button id="finder-listen" type="button" className={view.listening ? "on" : ""} title="Listen (M)" onClick={() => void finder.toggleListening()}>
              <Icon name={view.listening ? "stop" : "mic"} /><span className="label">{view.listening ? "Stop" : "Listen"}</span>
            </button>
          </div>
          <div id="finder-mic" className="bar" hidden={!view.micShown}>
            <span id="finder-engine" className="badge">{view.engine}</span>
            <select id="finder-device" aria-label="Microphone" title="Microphone" value={view.micValue} onChange={(e) => void finder.changeMicrophone(e.target.value)}>
              {view.mics.map((m) => <option key={m.value || "default"} value={m.value}>{m.label}</option>)}
            </select>
            <meter id="finder-level" min={0} max={1} low={0.05} optimum={0.5} value={view.level} />
          </div>
          <p id="finder-status" role="status">{view.status}</p>
          <p id="finder-heard">{view.heard}</p>
          <button id="finder-audd" type="button" title="Uses one request from your AudD account" hidden={!view.auddButton} disabled={view.auddDisabled} onClick={() => void finder.askAudd()}>Ask AudD (uses 1 request)</button>
          <button id="finder-other" type="button" title="Gospel songs only, unless you ask" hidden={!view.otherButton} disabled={view.otherDisabled} onClick={() => void finder.searchOthers()}>Show other songs</button>
          <ul id="finder-results">
            {view.results.map((result: Result) => (
              <li
                key={keyOf(result)}
                className={result === picked ? "result selected" : "result"}
                ref={(el) => { if (result === picked) el?.scrollIntoView({ block: "nearest" }); }}
                onClick={() => finder.choose(result)}
                onDoubleClick={() => void finder.addToSchedule(result)}
                {...dragProps(result.song_id ? { song: result.song_id } : { online: keyOf(result) }, result.title, "music")}
              >
                <div className="name">
                  {result.title}
                  <span className={`confidence ${result.confidence}`}>{CONFIDENCE[result.confidence]}</span>
                </div>
                <div className="match">
                  {`${result.artist || "Unknown singer"} · ${result.source}`}
                  {result.line ? " · " : ""}
                  {result.line && <Marked text={result.line} ranges={result.highlights} />}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div id="finder-chosen">
          {!picked ? (
            <EmptyState icon="search" words="Lyrics appear here" />
          ) : (
            <>
              <div className="bar">
                <button type="button" className="primary" onClick={() => void finder.use(picked, { show: true })}><Icon name="send" />Show</button>
                {!picked.song_id && <button type="button" onClick={() => void finder.use(picked, { save: true })}><Icon name="save" />Save</button>}
                {(saved || picked.song_id) && <span className="badge ok">Saved</span>}
              </div>
              <h3>{picked.title}</h3>
              <div className="lyrics">{picked.lyrics}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
