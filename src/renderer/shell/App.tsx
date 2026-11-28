import { useEffect, useState } from "react";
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
  }, []);

  return (
    <div className="shell">
      <TopBar vaultName={vaultName} />
      <div className={sidePanelOpen ? "shell-body" : "shell-body side-collapsed"}>
        <CategoryTree />
        <main className="shell-center">
          <div className="editor-area">
            <p className="empty-state">트리에서 노트를 고르거나 새 노트를 만든다.</p>
          </div>
          <StatusBar />
        </main>
        <SidePanel open={sidePanelOpen} onToggle={() => setSidePanelOpen((open) => !open)} />
      </div>
    </div>
  );
}
