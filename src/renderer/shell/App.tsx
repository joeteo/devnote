import { useEffect, useState, type CSSProperties } from "react";
import { EditorPanes } from "../editor/EditorPanes.js";
import { useWorkspaceStore } from "./workspace-store.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { registerCommand, useCommandShortcuts } from "./commands.js";
import { useZoomCommands } from "./zoom.js";
import { CommandPalette } from "./CommandPalette.js";
import { ShortcutSheet } from "./ShortcutSheet.js";
import { reportError, reportNotice } from "./notice-store.js";
import { usePaletteStore } from "./palette-store.js";
import { followLastNote } from "./last-note.js";
import { followOpenNoteRequests } from "./open-note-request.js";
import { followExpandedFolders } from "../tree/expanded-memory.js";
import { followExternalImageChanges } from "../editor/asset-versions.js";
import { LeftPanel } from "./LeftPanel.js";
import { LEFT_PANEL, MIN_CENTER_WIDTH, RIGHT_PANEL, loadPanelWidth, loadRightPanelOpen, saveRightPanelOpen } from "./panel-layout.js";
import { PanelResizer } from "./PanelResizer.js";
import { useNoteNavigation } from "./navigation.js";
import { followSettingsChanges, useSettingsStore } from "./settings-store.js";
import { followNoteWindowRequests } from "./note-window-requests.js";
import { SidePanel } from "./SidePanel.js";
import { followWhatsNew, showLatestWhatsNew, useWhatsNewStore } from "./whats-new-store.js";
import { warmUpRenderers } from "./warm-up.js";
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

/** 접은 오른쪽 패널(펼치기 단추만 남은 띠)의 폭 */
const COLLAPSED_RIGHT_WIDTH = 40;

function lastSegmentOf(path: string): string {
  const segments = path.split(/[\\/]/).filter((segment) => segment !== "");
  return segments[segments.length - 1] ?? path;
}

export function App() {
  const [vaultName, setVaultName] = useState("");
  const [sidePanelOpen, setSidePanelOpen] = useState(loadRightPanelOpen);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(() => loadPanelWidth(LEFT_PANEL));
  const [rightWidth, setRightWidth] = useState(() => loadPanelWidth(RIGHT_PANEL));
  useCommandShortcuts();
  useNoteNavigation();
  useExportCommands();
  useZoomCommands();
  const paletteOpen = usePaletteStore((state) => state.open);
  const whatsNewShown = useWhatsNewStore((state) => state.notes !== null);
  // 새 기능 안내가 잠깐 펼친 것은 넣지 않는다. 사용자가 접고 편 것만 남긴다
  useEffect(() => saveRightPanelOpen(sidePanelOpen), [sidePanelOpen]);
  useEffect(() => warmUpRenderers(), []);
  const rightShown = sidePanelOpen || whatsNewShown;
  const rightColumn = rightShown ? rightWidth : COLLAPSED_RIGHT_WIDTH;

  useEffect(() => {
    const text = shellText();
    const unregister = [
      registerCommand({ id: "palette.notes", title: text.quickOpen, shortcut: "Ctrl+P", run: () => usePaletteStore.getState().show("notes") }),
      registerCommand({ id: "palette.commands", title: text.commandPalette, shortcut: "Ctrl+Shift+P", run: () => usePaletteStore.getState().show("commands") }),
      registerCommand({ id: "app.settings", title: text.settings, shortcut: "Ctrl+,", run: () => void window.devnote.app.openSettings() }),
      registerCommand({ id: "app.help", title: text.help, shortcut: "F1", run: () => void window.devnote.app.openSettings("help") }),
      registerCommand({ id: "app.shortcuts", title: text.keyboardShortcutsCommand, shortcut: "Ctrl+/", run: () => setShortcutsOpen((open) => !open) }),
      registerCommand({ id: "app.toggleOutline", title: text.toggleOutline, run: () => setSidePanelOpen((open) => !open) }),
      registerCommand({ id: "app.whatsNew", title: text.showWhatsNewCommand, run: () => void showLatestWhatsNew() }),
      registerCommand({ id: "app.trash", title: text.trash, run: () => useHistoryDialogs.getState().showTrash() }),
      registerCommand({
        id: "split.close",
        title: text.closeSplit,
        available: () => useWorkspaceStore.getState().split !== null,
        run: () => useWorkspaceStore.getState().closeSplit(),
      }),
      registerCommand({
        id: "split.toggleDirection",
        title: text.toggleSplitDirection,
        available: () => useWorkspaceStore.getState().split !== null,
        run: () => useWorkspaceStore.getState().toggleSplitDirection(),
      }),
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
    const stopSettings = followSettingsChanges();
    const stopNoteWindowRequests = followNoteWindowRequests();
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
      stopSettings();
      stopNoteWindowRequests();
    };
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} onOpenSettings={() => void window.devnote.app.openSettings()} onOpenHelp={() => void window.devnote.app.openSettings("help")} />
      <div className="shell-body" style={{ "--left-width": `${leftWidth}px`, "--right-width": `${rightColumn}px` } as CSSProperties}>
        <LeftPanel />
        <PanelResizer
          rule={LEFT_PANEL}
          side="left"
          label={shellText().leftPanelWidth}
          width={leftWidth}
          room={() => window.innerWidth - rightColumn - MIN_CENTER_WIDTH}
          onResize={setLeftWidth}
        />
        <main className="shell-center">
          <EditorPanes />
          <StatusBar />
        </main>
        {rightShown && (
          <PanelResizer
            rule={RIGHT_PANEL}
            side="right"
            label={shellText().rightPanelWidth}
            width={rightWidth}
            room={() => window.innerWidth - leftWidth - MIN_CENTER_WIDTH}
            onResize={setRightWidth}
          />
        )}
        <SidePanel open={sidePanelOpen} onToggle={() => setSidePanelOpen((open) => !open)} />
      </div>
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
