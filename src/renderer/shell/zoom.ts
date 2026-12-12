import { useEffect, type RefObject } from "react";
import { steppedZoom } from "@shared/app-settings.js";
import { registerCommand } from "./commands.js";
import { shellText } from "./messages/index.js";
import { useSettingsStore } from "./settings-store.js";
import { useZoomStatusStore } from "./zoom-status-store.js";

/** 앱 전체 확대(main 이 창 배율로 그린다) */
export function stepAppZoom(direction: 1 | -1): void {
  const { app, updateApp } = useSettingsStore.getState();
  void updateApp({ appZoom: steppedZoom(app.appZoom, direction) });
  useZoomStatusStore.getState().show(["app"]);
}

/** 노트 본문 확대 */
export function stepBodyZoom(direction: 1 | -1): void {
  const { app, updateApp } = useSettingsStore.getState();
  void updateApp({ bodyZoom: steppedZoom(app.bodyZoom, direction) });
  useZoomStatusStore.getState().show(["body"]);
}

export function resetZoom(): void {
  void useSettingsStore.getState().updateApp({ appZoom: 100, bodyZoom: 100 });
  useZoomStatusStore.getState().show(["app", "body"]);
}

/** 확대 명령과 단축키(VS Code 와 같다). App 에서 한 번 부른다 */
export function useZoomCommands(): void {
  useEffect(() => {
    const text = shellText();
    const stops = [
      registerCommand({ id: "view.zoomIn", title: text.zoomIn, shortcut: "Ctrl+=", run: () => stepAppZoom(1) }),
      registerCommand({ id: "view.zoomOut", title: text.zoomOut, shortcut: "Ctrl+-", run: () => stepAppZoom(-1) }),
      registerCommand({ id: "view.zoomReset", title: text.resetZoom, shortcut: "Ctrl+0", run: resetZoom }),
      registerCommand({ id: "view.bodyZoomIn", title: text.bodyZoomIn, run: () => stepBodyZoom(1) }),
      registerCommand({ id: "view.bodyZoomOut", title: text.bodyZoomOut, run: () => stepBodyZoom(-1) }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
}

/** 휠 한 칸(Windows 100px)마다 한 단계. 터치패드의 잘게 나뉜 휠은 모아서 센다 */
const WHEEL_NOTCH = 100;

/** 본문 위 Ctrl+휠로 본문만 확대한다. 보던 자리가 화면에 남게 스크롤도 같은 비율로 옮긴다 */
export function useBodyZoomWheel(scrollRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller === null) return;
    let pending = 0;
    const onWheel = (event: WheelEvent): void => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      pending += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_NOTCH;
      if (Math.abs(pending) < WHEEL_NOTCH) return;
      const direction = pending < 0 ? 1 : -1;
      pending = 0;
      const before = useSettingsStore.getState().app.bodyZoom;
      const after = steppedZoom(before, direction);
      if (after === before) return;
      const top = scroller.scrollTop;
      stepBodyZoom(direction);
      scroller.scrollTop = (top * after) / before;
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [scrollRef]);
}
