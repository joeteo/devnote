import { app } from "electron";
import { appSettings, updateAppSettings } from "@main/app-settings.js";

/** "0.2.5" 가 "0.2.4" 이상인가. 숫자 부분(a.b.c)만 본다 */
export function versionAtLeast(version: string, base: string): boolean {
  const parts = (value: string): number[] => (value.split("-")[0] ?? value).split(".").map((part) => Number(part) || 0);
  const [left, right] = [parts(version), parts(base)];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

/** AI 도구가 DevNote 를 써서 끌 때 설치를 미룬 판(설계서 13절). 다음 실행에 알린다 */
export function deferredVersion(): string | null {
  return appSettings().updateDeferredVersion;
}

export async function rememberDeferred(version: string): Promise<void> {
  await updateAppSettings({ updateDeferredVersion: version });
}

/** 켤 때 한 번. 미룬 판이 이미 깔렸으면 지운다 */
export async function forgetInstalledDeferral(): Promise<void> {
  const deferred = deferredVersion();
  if (deferred !== null && versionAtLeast(app.getVersion(), deferred)) await updateAppSettings({ updateDeferredVersion: null });
}
