import { app, ipcMain } from "electron";
import { APP_CHANNEL } from "@shared/ipc/contract.js";
import { activeLocale } from "@shared/i18n/index.js";
import { coreVersion, parseReleaseNotes, shouldAnnounce, type VersionNotes } from "@shared/release-notes.js";
import { appSettings, settingsExistedAtStart, updateAppSettings } from "@main/app-settings.js";

/** 앱에 묶은 이번 판의 릴리스 노트(release-notes/<버전>/<언어>.md). 인터넷 없이 보인다 */
const sources = import.meta.glob<string>("../../release-notes/*/*.md", { query: "?raw", import: "default", eager: true });

/** 화면 언어의 노트. 그 언어로 쓰지 않았으면 영어. 지금 버전의 노트가 아니면 null */
function currentNotes(): VersionNotes | null {
  const version = coreVersion(app.getVersion());
  const markdown = sources[`../../release-notes/${version}/${activeLocale()}.md`] ?? sources[`../../release-notes/${version}/en.md`];
  return markdown === undefined ? null : { version, notes: parseReleaseNotes(markdown) };
}

let pending = false;

/**
 * 업데이트 뒤 첫 실행인지 보고, 이번 버전을 적어 둔다(설계서 13.1절). loadAppSettings 뒤에 부른다.
 * 개발 실행이 평소 프로필을 쓸 때는 정하지도 적지도 않는다 — 설치판과 같은 프로필이라 설치판의 안내를 먹어 버린다
 */
export async function noteLaunch(): Promise<void> {
  if (!app.isPackaged && process.env["DEVNOTE_USER_DATA"] === undefined) return;
  const currentVersion = app.getVersion();
  const settings = appSettings();
  pending = settings.showWhatsNew && shouldAnnounce({ settingsExisted: settingsExistedAtStart(), lastRunVersion: settings.lastRunVersion, currentVersion }, currentNotes());
  if (settings.lastRunVersion !== currentVersion) await updateAppSettings({ lastRunVersion: currentVersion });
}

export function registerWhatsNewChannel(): () => void {
  // 한 번만 내준다. 창을 다시 읽어도(언어 바꾸기) 다시 뜨지 않는다
  ipcMain.handle(APP_CHANNEL.takeWhatsNew, () => {
    const taken = pending ? currentNotes() : null;
    pending = false;
    return taken;
  });
  ipcMain.handle(APP_CHANNEL.currentReleaseNotes, () => {
    const notes = currentNotes();
    return notes !== null && notes.notes.highlights.length + notes.notes.fixes.length > 0 ? notes : null;
  });
  return () => {
    ipcMain.removeHandler(APP_CHANNEL.takeWhatsNew);
    ipcMain.removeHandler(APP_CHANNEL.currentReleaseNotes);
  };
}
