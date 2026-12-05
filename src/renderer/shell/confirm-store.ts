import { create } from "zustand";

/** 확인 창 하나. 앱 어디서든 askConfirm 으로 띄우고 답을 기다린다 */
export interface ConfirmRequest {
  readonly title: string;
  readonly body?: string;
  /** 확인 단추 글. 예: "휴지통으로 옮기기" */
  readonly confirmLabel: string;
  /** 되돌릴 수 없는 일이면 빨간 단추 */
  readonly danger?: boolean;
}

interface ConfirmState {
  readonly request: ConfirmRequest | null;
  readonly answer: ((confirmed: boolean) => void) | null;
}

export const useConfirmStore = create<ConfirmState>()(() => ({ request: null, answer: null }));

export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  useConfirmStore.getState().answer?.(false);
  return new Promise((resolve) => {
    useConfirmStore.setState({
      request,
      answer: (confirmed) => {
        useConfirmStore.setState({ request: null, answer: null });
        resolve(confirmed);
      },
    });
  });
}
