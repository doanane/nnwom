import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import { Dialog } from "./Dialog";

export type Offer = {
  current: string;
  latest: string;
  newer: boolean;
  show: boolean;
  notes: string;
  page: string;
  file: string;
  error: string;
};

type UpdatesApi = {
  offer: Offer | null;
  /** Ask GitHub now. Shows the box when there is a newer version. */
  check: (asked?: boolean, popup?: boolean) => Promise<Offer | null>;
};

const Context = createContext<UpdatesApi | null>(null);
export const useUpdates = () => useContext(Context)!;

/** Looks for a newer Nnwom a few seconds after it starts, and offers it in a box. */
export function UpdatesProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);

  const check = useCallback(async (asked = false, popup = true) => {
    try {
      const found = await api<Offer>("GET", `/update?asked=${asked}&fresh=${asked}`);
      setOffer(found);
      if (found.show && popup) {
        setStarted(false);
        setOpen(true);
      }
      return found;
    } catch {
      return null; // no internet is no reason to bother anyone
    }
  }, []);

  useEffect(() => {
    void check(false, false); // so Settings can say which version this is
    // A few seconds after Nnwom opens, offer the new version. If another box is open, or the
    // internet is not ready yet, try again a little later instead of giving up.
    let tries = 0;
    let wait = 0;
    const attempt = async () => {
      tries += 1;
      if (document.querySelector("dialog[open]")) {
        if (tries < 40) wait = window.setTimeout(attempt, 15000);
        return;
      }
      const found = await check(false);
      if ((!found || found.error) && tries < 6) wait = window.setTimeout(attempt, 30000);
    };
    wait = window.setTimeout(attempt, 6000);
    return () => window.clearTimeout(wait);
  }, [check]);

  const later = async () => {
    setOpen(false);
    await api("POST", "/update/later").catch(() => undefined);
  };
  const skip = async () => {
    setOpen(false);
    await api("POST", "/update/skip").catch(() => undefined);
  };

  const value = useMemo(() => ({ offer, check }), [offer, check]);

  return (
    <Context.Provider value={value}>
      {children}
      <Dialog id="update-dialog" className="update-window" open={open} onClose={later}>
        {offer && (
          <div className="update-body">
            <h2>Software Update</h2>
            <div className="update-head">
              <span className="update-mark" aria-hidden="true">N</span>
              <div>
                <p className="update-title">A new version of Nnwom is available!</p>
                <p>
                  Nnwom {offer.latest} is now available — you have {offer.current}.{" "}
                  {started ? "" : "Would you like to download it now?"}
                </p>
              </div>
            </div>
            {started ? (
              <p className="update-started" role="status">
                The download has started in your browser. When it finishes, close Nnwom, then open the file you downloaded to
                finish. Your songs and settings stay as they are.
              </p>
            ) : (
              <>
                <p className="update-label">Release notes:</p>
                <div className="update-notes" tabIndex={0}>
                  <Notes text={offer.notes} />
                </div>
              </>
            )}
            <div className="update-buttons">
              {started ? (
                <>
                  <span className="spacer" />
                  <button type="button" className="primary" onClick={() => setOpen(false)}>Close</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => void skip()}>Skip This Version</button>
                  <span className="spacer" />
                  <button type="button" onClick={() => void later()}>Remind Me Later</button>
                  <a
                    className="button primary"
                    href={offer.file || offer.page}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setStarted(true)}
                  >
                    Install Update
                  </a>
                </>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </Context.Provider>
  );
}

/** The release notes: headings, bullet lines and plain lines, without a markdown library. */
function Notes({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  if (!text.trim()) return <p className="update-none">This release has no notes.</p>;
  const out: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length) out.push(<ul key={`u${out.length}`}>{items.map((item, n) => <li key={n}>{inline(item)}</li>)}</ul>);
    items = [];
  };
  lines.forEach((raw) => {
    const line = raw.trim();
    const bullet = /^[-*]\s+(.*)/.exec(line);
    if (bullet) {
      items.push(bullet[1]);
      return;
    }
    flush();
    const heading = /^#{1,6}\s+(.*)/.exec(line);
    if (heading) out.push(<h3 key={out.length}>{heading[1]}</h3>);
    else if (line) out.push(<p key={out.length}>{inline(line)}</p>);
  });
  flush();
  return <>{out}</>;
}

/** **bold** only. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, n) => (part.startsWith("**") ? <strong key={n}>{part.slice(2, -2)}</strong> : part));
}
