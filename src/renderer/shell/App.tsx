import { useEffect, useState, type CSSProperties } from "react";
import { NoteEditor } from "../editor/NoteEditor.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { SettingsDialog } from "./SettingsDialog.js";
import { registerCommand, useCommandShortcuts } from "./commands.js";
import { CommandPalette } from "./CommandPalette.js";
import { ShortcutSheet } from "./ShortcutSheet.js";
import { reportError, reportNotice } from "./notice-store.js";
import { usePaletteStore } from "./palette-store.js";
import { followLastNote } from "./last-note.js";
import { followOpenNoteRequests } from "./open-note-request.js";
import { followExpandedFolders } from "../tree/expanded-memory.js";
import { followExternalImageChanges } from "../editor/asset-versions.js";
import { LeftPanel } from "./LeftPanel.js";
import { loadLeftWidth } from "./left-width.js";
import { useNoteNavigation } from "./navigation.js";
import { useSettingsStore } from "./settings-store.js";
import { SidePanel } from "./SidePanel.js";
import { followWhatsNew, showLatestWhatsNew, useWhatsNewStore } from "./whats-new-store.js";
import { ExportDialog } from "../export/ExportDialog.js";
import { useExportCommands } from "../export/export-commands.js";
import { StatusBar } from "./StatusBar.js";
import { watchUpdates } from "./update-store.js";
import { watchUnreadable } from "./unreadable-store.js";
import { UnreadableNotesDialog } from "./UnreadableNotesDialog.js";
import { TopBar } from "./TopBar.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { VersionHistoryDialog } from "../history/VersionHistoryDialog.js";
import { TrashDialog } from "../history/TrashDialog.js";
import { useHistoryDialogs } from "../history/history-store.js";
import { shellText } from "./messages/index.js";
import "./shell.css";

function lastSegmentOf(path: string): string {
  const segments = path.split(/[\\/]/).filter((segment) => segment !== "");
  return segments[segments.length - 1] ?? path;
}

export function App() {
  const [vaultName, setVaultName] = useState("");
  const [sidePanelOpen, setSidePanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(loadLeftWidth);
  useCommandShortcuts();
  useNoteNavigation();
  useExportCommands();
  const paletteOpen = usePaletteStore((state) => state.open);
  const whatsNewShown = useWhatsNewStore((state) => state.notes !== null);

  useEffect(() => {
    const text = shellText();
    const unregister = [
      registerCommand({ id: "palette.notes", title: text.quickOpen, shortcut: "Ctrl+P", run: () => usePaletteStore.getState().show("notes") }),
      registerCommand({ id: "palette.commands", title: text.commandPalette, shortcut: "Ctrl+Shift+P", run: () => usePaletteStore.getState().show("commands") }),
      registerCommand({ id: "app.settings", title: text.settings, shortcut: "Ctrl+,", run: () => setSettingsOpen(true) }),
      registerCommand({ id: "app.shortcuts", title: text.keyboardShortcutsCommand, shortcut: "Ctrl+/", run: () => setShortcutsOpen((open) => !open) }),
      registerCommand({ id: "app.toggleOutline", title: text.toggleOutline, run: () => setSidePanelOpen((open) => !open) }),
      registerCommand({ id: "app.whatsNew", title: text.showWhatsNewCommand, run: () => void showLatestWhatsNew() }),
      registerCommand({ id: "app.trash", title: text.trash, run: () => useHistoryDialogs.getState().showTrash() }),
      registerCommand({
        id: "search.rebuild",
        title: text.rebuildSearchIndex,
        run: () => {
          reportNotice({ level: "info", text: text.rebuildingSearchIndex });
          window.devnote.search.rebuild().then(
            () => reportNotice({ level: "info", text: text.rebuiltSearchIndex }),
            (cause: unknown) => reportError(text.couldNotRebuildSearchIndex, cause),
          );
        },
      }),
    ];
    return () => {
      for (const stop of unregister) stop();
    };
  }, []);

  useEffect(() => {
    let stopLastNote: (() => void) | null = null;
    let stopOpenRequests: (() => void) | null = null;
    let stopExpanded: (() => void) | null = null;
    let stopWhatsNew: (() => void) | null = null;
    let closed = false;
    void window.devnote.vault.info().then((info) => {
      setVaultName(lastSegmentOf(info.root));
      if (closed) return;
      stopExpanded = followExpandedFolders(info.root);
      // 새 기능 안내는 지난 노트를 다시 연 뒤에 띄운다. 그 뒤로 다른 노트를 열면 닫힌다
      stopLastNote = followLastNote(info.root, () => {
        if (!closed && stopWhatsNew === null) stopWhatsNew = followWhatsNew();
      });
      stopOpenRequests = followOpenNoteRequests();
    });
    void useSettingsStore.getState().load();
    const stopBeforeClose = window.devnote.app.onBeforeClose(prepareAllToClose);
    const stopUpdates = watchUpdates();
    const stopUnreadable = watchUnreadable();
    const stopImageChanges = followExternalImageChanges();
    return () => {
      closed = true;
      stopImageChanges();
      stopUpdates();
      stopUnreadable();
      stopLastNote?.();
      stopOpenRequests?.();
      stopExpanded?.();
      stopWhatsNew?.();
      stopBeforeClose();
    };
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} onOpenSettings={() => setSettingsOpen(true)} />
      <div className={sidePanelOpen || whatsNewShown ? "shell-body" : "shell-body side-collapsed"} style={{ "--left-width": `${leftWidth}px` } as CSSProperties}>
        <LeftPanel width={leftWidth} onResize={setLeftWidth} />
        <main className="shell-center">
          <NoteEditor />
          <StatusBar />
        </main>
        <SidePanel open={sidePanelOpen} onToggle={() => setSidePanelOpen((open) => !open)} />
      </div>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {paletteOpen && <CommandPalette />}
      {shortcutsOpen && <ShortcutSheet onClose={() => setShortcutsOpen(false)} />}
      <ExportDialog />
      <VersionHistoryDialog />
      <TrashDialog />
      <UnreadableNotesDialog />
      <ConfirmDialog />
    </div>
  );
}
