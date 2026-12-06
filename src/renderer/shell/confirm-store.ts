import { create } from "zustand";

/** 확인 창 하나. 앱 어디서든 askConfirm·askChoice 로 띄우고 답을 기다린다 */
export interface ConfirmRequest {
  readonly title: string;
  readonly body?: string;
  /** 확인 단추 글. 예: "휴지통으로 옮기기" */
  readonly confirmLabel: string;
  /** 되돌릴 수 없는 일이면 빨간 단추 */
  readonly danger?: boolean;
  /** 확인과 다른 길로 진행하는 둘째 단추 글(askChoice). 없으면 확인·취소 둘이다 */
  readonly alternativeLabel?: string;
}

/** confirm: 확인 단추, alternative: 둘째 단추, cancel: 취소·Esc·바깥 누르기 */
export type ConfirmAnswer = "confirm" | "alternative" | "cancel";

interface ConfirmState {
  readonly request: ConfirmRequest | null;
  readonly answer: ((choice: ConfirmAnswer) => void) | null;
}

export const useConfirmStore = create<ConfirmState>()(() => ({ request: null, answer: null }));

/** 두 갈래 중 하나를 고르게 한다. 취소하면 "cancel" */
export function askChoice(request: ConfirmRequest & { readonly alternativeLabel: string }): Promise<ConfirmAnswer> {
  useConfirmStore.getState().answer?.("cancel");
  return new Promise((resolve) => {
    useConfirmStore.setState({
      request,
      answer: (choice) => {
        useConfirmStore.setState({ request: null, answer: null });
        resolve(choice);
      },
    });
  });
}

export async function askConfirm(request: ConfirmRequest): Promise<boolean> {
  const { alternativeLabel: _ignored, ...plain } = request;
  useConfirmStore.getState().answer?.("cancel");
  return new Promise((resolve) => {
    useConfirmStore.setState({
      request: plain,
      answer: (choice) => {
        useConfirmStore.setState({ request: null, answer: null });
        resolve(choice === "confirm");
      },
    });
  });
}
