import { useEffect } from "react";
import { useTreeStore } from "./tree-store.js";

/** 처음 한 번 읽고, 외부 변경(AI·탐색기)이 오면 다시 읽는다. */
export function useTreeSync(): void {
  useEffect(() => {
    const { reload } = useTreeStore.getState();
    void reload();
    return window.devnote.vault.onExternalChange(() => void reload());
  }, []);
}
