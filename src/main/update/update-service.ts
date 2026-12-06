import { app } from "electron";
import electronUpdater, { type ProgressInfo, type UpdateInfo } from "electron-updater";
import { RELEASES_URL } from "@shared/app-links.js";
import type { UpdateState } from "@shared/app-update.js";

const { autoUpdater } = electronUpdater;

/** 켜 둔 동안 시작하고 조금 뒤 한 번, 그 뒤로 이 간격마다 확인한다 */
const FIRST_CHECK_MS = 10_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * GitHub Releases 에서 새 판을 받아 둔다(설계서 13절). 받은 판은 다음에 앱을 끌 때 설치된다.
 * 서명 없는 macOS 는 자동 설치가 안 되므로 새 판이 있다는 것과 받을 곳만 알린다.
 * 설치본이 아니면(개발 실행·시험) 아무것도 하지 않는다 — 앱이 네트워크를 쓰는 유일한 곳이라 시험에서 나가지 않게.
 */
export class UpdateService {
  private state: UpdateState;
  private firstTimer: NodeJS.Timeout | undefined;
  private intervalTimer: NodeJS.Timeout | undefined;
  /** 사용자가 누른 확인이면 실패를 보인다. 저절로 한 확인의 실패(오프라인 등)는 조용히 넘긴다 */
  private manual = false;

  constructor(private readonly publish: (state: UpdateState) => void) {
    this.state = UpdateService.supported() ? { kind: "idle" } : { kind: "unsupported" };
    if (this.state.kind === "unsupported") return;
    autoUpdater.autoDownload = process.platform !== "darwin";
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("checking-for-update", () => this.set({ kind: "checking" }));
    autoUpdater.on("update-not-available", () => this.set({ kind: "latest" }));
    autoUpdater.on("update-available", (info: UpdateInfo) => {
      if (autoUpdater.autoDownload) this.set({ kind: "downloading", version: info.version, percent: 0 });
      else this.set({ kind: "available", version: info.version, url: `${RELEASES_URL}/tag/v${info.version}` });
    });
    autoUpdater.on("download-progress", (progress: ProgressInfo) => {
      if (this.state.kind === "downloading") this.set({ ...this.state, percent: Math.round(progress.percent) });
    });
    autoUpdater.on("update-downloaded", (info: UpdateInfo) => this.set({ kind: "ready", version: info.version, needsPassword: UpdateService.needsPassword() }));
    autoUpdater.on("error", (error: Error) => {
      // 이미 받아 둔 판이 있으면 그 상태를 지킨다
      if (this.state.kind === "ready") return;
      this.set(this.manual ? { kind: "error", message: error.message } : { kind: "idle" });
    });
  }

  /** Linux 패키지(deb)는 시스템에 설치하므로 설치할 때 관리자 비밀번호를 묻는다. AppImage 는 파일만 바꿔 묻지 않는다 */
  private static needsPassword(): boolean {
    return process.platform === "linux" && process.env["APPIMAGE"] === undefined;
  }

  private static supported(): boolean {
    return app.isPackaged && process.env["DEVNOTE_USER_DATA"] === undefined;
  }

  current(): UpdateState {
    return this.state;
  }

  /** 자동 업데이트 설정을 따른다. 끄면 예약한 확인을 모두 멈춘다 */
  setAutomatic(on: boolean): void {
    this.stopSchedule();
    if (!on || this.state.kind === "unsupported") return;
    this.firstTimer = setTimeout(() => void this.run(false), FIRST_CHECK_MS);
    this.intervalTimer = setInterval(() => void this.run(false), CHECK_INTERVAL_MS);
  }

  check(): Promise<void> {
    return this.run(true);
  }

  /** 받아 둔 판을 설치하고 다시 띄운다. 설치 창 없이 조용히 설치한다(Windows 의 일반 설치 창이 업데이트 때 뜨지 않게) */
  install(): void {
    if (this.state.kind === "ready") autoUpdater.quitAndInstall(true, true);
  }

  dispose(): void {
    this.stopSchedule();
  }

  private async run(manual: boolean): Promise<void> {
    const busy = this.state.kind === "checking" || this.state.kind === "downloading" || this.state.kind === "ready";
    if (this.state.kind === "unsupported" || busy) return;
    this.manual = manual;
    try {
      await autoUpdater.checkForUpdates();
    } catch {
      // error 이벤트가 상태를 정한다
    }
  }

  private stopSchedule(): void {
    clearTimeout(this.firstTimer);
    clearInterval(this.intervalTimer);
  }

  private set(state: UpdateState): void {
    this.state = state;
    this.publish(state);
  }
}
