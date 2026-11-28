import { useEffect, useState } from "react";
import { NoteEditor } from "../editor/NoteEditor.js";
import { flushAllPendingSaves } from "../editor/pending-saves.js";
import { CategoryTree } from "../tree/CategoryTree.js";
import { SidePanel } from "./SidePanel.js";
import { StatusBar } from "./StatusBar.js";
import { TopBar } from "./TopBar.js";
import "./shell.css";

function lastSegmentOf(path: string): string {
  const segments = path.split(/[\\/]/).filter((segment) => segment !== "");
  return segments[segments.length - 1] ?? path;
}

export function App() {
  const [vaultName, setVaultName] = useState("");
  const [sidePanelOpen, setSidePanelOpen] = useState(true);

  useEffect(() => {
    void window.devnote.vault.info().then((info) => setVaultName(lastSegmentOf(info.root)));
    return window.devnote.app.onBeforeClose(flushAllPendingSaves);
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} />
      <div className={sidePanelOpen ? "shell-body" : "shell-body side-collapsed"}>
        <CategoryTree />
        <main className="shell-center">
          <NoteEditor />
          <StatusBar />
        </main>
        <SidePanel open={sidePanelOpen} onToggle={() => setSidePanelOpen((open) => !open)} />
      </div>
    </div>
  );
}
