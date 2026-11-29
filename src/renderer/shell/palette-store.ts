import { create } from "zustand";

/** 빠른 열기와 명령 팔레트. 한 위젯이고, 입력이 > 로 시작하면 명령 모드다(설계서 9.3절). */
export const COMMAND_PREFIX = ">";

interface PaletteState {
  readonly open: boolean;
  readonly input: string;
  /** Ctrl+P: 빈 칸, Ctrl+Shift+P: ">" 가 든 칸 */
  show(mode: "notes" | "commands"): void;
  hide(): void;
  setInput(input: string): void;
}

export const usePaletteStore = create<PaletteState>()((set) => ({
  open: false,
  input: "",
  show: (mode) => set({ open: true, input: mode === "commands" ? COMMAND_PREFIX : "" }),
  hide: () => set({ open: false }),
  setInput: (input) => set({ input }),
}));
