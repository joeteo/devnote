import { useEffect, useState } from "react";
import { NoteEditor } from "../editor/NoteEditor.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { CategoryTree } from "../tree/CategoryTree.js";
import { SettingsDialog } from "./SettingsDialog.js";
import { useSettingsStore } from "./settings-store.js";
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
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    void window.devnote.vault.info().then((info) => setVaultName(lastSegmentOf(info.root)));
    void useSettingsStore.getState().load();
    return window.devnote.app.onBeforeClose(prepareAllToClose);
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} onOpenSettings={() => setSettingsOpen(true)} />
      <div className={sidePanelOpen ? "shell-body" : "shell-body side-collapsed"}>
        <CategoryTree />
        <main className="shell-center">
          <NoteEditor />
          <StatusBar />
        </main>
        <SidePanel open={sidePanelOpen} onToggle={() => setSidePanelOpen((open) => !open)} />
      </div>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
