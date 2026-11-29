import { useEffect, useState } from "react";
import { NoteEditor } from "../editor/NoteEditor.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { SettingsDialog } from "./SettingsDialog.js";
import { useCommandShortcuts } from "./commands.js";
import { followLastNote } from "./last-note.js";
import { LeftPanel } from "./LeftPanel.js";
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
  useCommandShortcuts();

  useEffect(() => {
    let stopLastNote: (() => void) | null = null;
    let closed = false;
    void window.devnote.vault.info().then((info) => {
      setVaultName(lastSegmentOf(info.root));
      if (!closed) stopLastNote = followLastNote(info.root);
    });
    void useSettingsStore.getState().load();
    const stopBeforeClose = window.devnote.app.onBeforeClose(prepareAllToClose);
    return () => {
      closed = true;
      stopLastNote?.();
      stopBeforeClose();
    };
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} onOpenSettings={() => setSettingsOpen(true)} />
      <div className={sidePanelOpen ? "shell-body" : "shell-body side-collapsed"}>
        <LeftPanel />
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
