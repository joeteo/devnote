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
import { followExpandedFolders } from "../tree/expanded-memory.js";
import { LeftPanel } from "./LeftPanel.js";
import { loadLeftWidth } from "./left-width.js";
import { useNoteNavigation } from "./navigation.js";
import { useSettingsStore } from "./settings-store.js";
import { SidePanel } from "./SidePanel.js";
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

  useEffect(() => {
    const unregister = [
      registerCommand({ id: "palette.notes", title: "빠른 열기", shortcut: "Ctrl+P", run: () => usePaletteStore.getState().show("notes") }),
      registerCommand({ id: "palette.commands", title: "명령 팔레트", shortcut: "Ctrl+Shift+P", run: () => usePaletteStore.getState().show("commands") }),
      registerCommand({ id: "app.settings", title: "설정", shortcut: "Ctrl+,", run: () => setSettingsOpen(true) }),
      registerCommand({ id: "app.shortcuts", title: "단축키 목록", shortcut: "Ctrl+/", run: () => setShortcutsOpen((open) => !open) }),
      registerCommand({ id: "app.toggleOutline", title: "목차 패널 접기·펼치기", run: () => setSidePanelOpen((open) => !open) }),
      registerCommand({ id: "app.trash", title: "휴지통", run: () => useHistoryDialogs.getState().showTrash() }),
      registerCommand({
        id: "search.rebuild",
        title: "검색 색인 다시 만들기",
        run: () => {
          reportNotice({ level: "info", text: "검색 색인을 다시 만들고 있습니다" });
          window.devnote.search.rebuild().then(
            () => reportNotice({ level: "info", text: "검색 색인을 다시 만들었습니다" }),
            (cause: unknown) => reportError("검색 색인을 다시 만들지 못했습니다", cause),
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
    let stopExpanded: (() => void) | null = null;
    let closed = false;
    void window.devnote.vault.info().then((info) => {
      setVaultName(lastSegmentOf(info.root));
      if (closed) return;
      stopExpanded = followExpandedFolders(info.root);
      stopLastNote = followLastNote(info.root);
    });
    void useSettingsStore.getState().load();
    const stopBeforeClose = window.devnote.app.onBeforeClose(prepareAllToClose);
    const stopUpdates = watchUpdates();
    const stopUnreadable = watchUnreadable();
    return () => {
      closed = true;
      stopUpdates();
      stopUnreadable();
      stopLastNote?.();
      stopExpanded?.();
      stopBeforeClose();
    };
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} onOpenSettings={() => setSettingsOpen(true)} />
      <div className={sidePanelOpen ? "shell-body" : "shell-body side-collapsed"} style={{ "--left-width": `${leftWidth}px` } as CSSProperties}>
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
