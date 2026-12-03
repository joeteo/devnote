import { Component, type ReactNode } from "react";
import { reportError } from "../shell/notice-store.js";

/**
 * 따로 불러오는 화면(다이어그램 편집 화면 등)이 불러와지지 않거나 그리다 오류를 내도 앱 전체가 멈추지 않게 한다.
 * 오류를 상태바에 알리고 onFail 로 그 화면을 닫게 한다.
 */
export class ScreenBoundary extends Component<{ readonly failMessage: string; readonly onFail: () => void; readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    reportError(this.props.failMessage, error);
    this.props.onFail();
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
