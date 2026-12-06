import { app, shell } from "electron";
import electronUpdater, { type ProgressInfo, type UpdateInfo } from "electron-updater";
import { RELEASES_URL } from "@shared/app-links.js";
import type { UpdateState } from "@shared/app-update.js";
import { downloadMacInstaller } from "./mac-installer.js";
import { updateText } from "./messages/index.js";

const { autoUpdater } = electronUpdater;

/** 켜 둔 동안 시작하고 조금 뒤 한 번, 그 뒤로 이 간격마다 확인한다 */
const FIRST_CHECK_MS = 10_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * GitHub Releases 에서 새 판을 받아 둔다(설계서 13절). 받은 판은 다음에 앱을 끌 때 설치된다.
 * 서명 없는 macOS 는 자동 설치가 안 되므로 새 판을 알리고, [받기] 를 누르면 이 Mac 에 맞는 dmg 를 받아 열어 준다.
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
      // macOS 는 이 Mac 에 맞는 dmg 를 앱이 직접 받아 둔다
      else void this.fetchMacInstaller(info.version);
    });
    autoUpdater.on("download-progress", (progress: ProgressInfo) => {
      if (this.state.kind === "downloading") this.set({ ...this.state, percent: Math.round(progress.percent) });
    });
    autoUpdater.on("update-downloaded", (info: UpdateInfo) => this.set({ kind: "ready", version: info.version, needsPassword: UpdateService.needsPassword(), installer: null }));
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

  /**
   * 단추 하나로 다음 단계로 간다.
   * - ready: 받아 둔 판을 설치하고 다시 띄운다. 설치 창 없이 조용히 설치한다(Windows 의 일반 설치 창이 업데이트 때 뜨지 않게).
   *   macOS 는 받아 둔 dmg 를 열어 끌어 놓게 한다(handoff)
   * - available(macOS, 받다가 실패한 뒤): 다시 받는다
   * - handoff(macOS): 끌어 놓을 수 있게 DevNote 를 끝낸다(실행 중인 앱은 대치되지 않는다)
   */
  install(): void {
    const state = this.state;
    if (state.kind === "ready" && state.installer !== null) void this.openMacInstaller(state.version, state.installer);
    else if (state.kind === "ready") autoUpdater.quitAndInstall(true, true);
    else if (state.kind === "available") void this.fetchMacInstaller(state.version);
    else if (state.kind === "handoff") app.quit();
  }

  /** dmg 를 받아 둔다. 실패하면 [받기] 로 다시 받거나 릴리스 페이지에서 받을 수 있게 남긴다 */
  private async fetchMacInstaller(version: string): Promise<void> {
    this.set({ kind: "downloading", version, percent: 0 });
    try {
      const installer = await downloadMacInstaller(version, process.arch, app.getPath("downloads"), (percent) => this.set({ kind: "downloading", version, percent }));
      this.set({ kind: "ready", version, needsPassword: false, installer });
    } catch {
      this.set({ kind: "available", version, url: `${RELEASES_URL}/tag/v${version}` });
    }
  }

  private async openMacInstaller(version: string, path: string): Promise<void> {
    const failed = await shell.openPath(path);
    this.set(failed === "" ? { kind: "handoff", version, path } : { kind: "error", message: updateText().installerOpenFailed(failed) });
  }

  dispose(): void {
    this.stopSchedule();
  }

  private async run(manual: boolean): Promise<void> {
    const busy = this.state.kind === "checking" || this.state.kind === "downloading" || this.state.kind === "ready" || this.state.kind === "handoff";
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
