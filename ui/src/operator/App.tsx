import { useEffect, useState } from "react";
import { guardFileDrops } from "./dnd";
import { Live } from "./Live";
import { MenuBar } from "./MenuBar";
import { MenuProvider } from "./Menu";
import { Preview } from "./Preview";
import { useProjector } from "./projector";
import { Resources, type TabName } from "./Resources";
import { Schedule } from "./Schedule";
import { useShortcuts } from "./shortcuts";
import { OperatorProvider, useOp } from "./store";
import { ToastProvider } from "./Toast";
import { Toolbar } from "./Toolbar";
import { LayoutProvider, Workspace } from "./Workspace";

function Screen() {
  const op = useOp();
  const [tab, setTab] = useState<TabName>("songs");
  const projector = useProjector();
  useShortcuts(op);
  useEffect(() => guardFileDrops(), []);

  // The editors come with the next parts of this screen.
  const noEditor = () => alert("Editing songs is not in the new screen yet.");
  const askToLeave = async () => true;

  return (
    <>
      <MenuBar online={op.online} onTab={(name) => setTab(name as TabName)} onProjector={() => void projector.toggle()} onEdit={noEditor} />
      <Toolbar projectorOpen={projector.open} onProjector={() => void projector.toggle()} />
      {op.restartNeeded && (
        <div id="restart-needed" role="alert">
          Nnwom was updated. Close the black window, then run <strong>start.bat</strong> again.
        </div>
      )}
      <Workspace>
        <Schedule onNew={askToLeave} onOpenEditor={noEditor} onOpenMessageEditor={noEditor} />
        <Preview onEdit={noEditor} />
        <Live />
      </Workspace>
      <Resources tab={tab} onTab={setTab} />
    </>
  );
}

export function App() {
  return (
    <ToastProvider>
      <MenuProvider>
        <OperatorProvider>
          <LayoutProvider>
            <Screen />
          </LayoutProvider>
        </OperatorProvider>
      </MenuProvider>
    </ToastProvider>
  );
}
