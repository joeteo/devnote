import { createWriteStream } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { RELEASES_URL } from "@shared/app-links.js";
import { updateText } from "./messages/index.js";

/**
 * macOS 새 판 받기(설계서 13절). 서명이 없어 앱이 스스로 바꿔 끼울 수 없으므로, 이 Mac 에 맞는 dmg 를 받아 열어 준다.
 * 사용자는 열린 창에서 응용 프로그램 폴더로 끌어 놓기만 하면 된다
 */

/** 릴리스의 dmg 주소. 파일 이름은 electron-builder.yml 의 dmg.artifactName 과 같다 */
export function macInstallerUrl(version: string, arch: string): string {
  const name = macInstallerName(version, arch);
  return `${RELEASES_URL}/download/v${version}/${name}`;
}

export function macInstallerName(version: string, arch: string): string {
  return `DevNote-${version}-macos-${arch === "arm64" ? "arm64" : "x64"}.dmg`;
}

/** 받는 중인 파일 이름을 따로 두었다가 다 받으면 바꾼다(반쯤 받은 dmg 를 열지 않게). 받은 파일 경로를 돌려준다 */
export async function downloadMacInstaller(version: string, arch: string, folder: string, onProgress: (percent: number) => void): Promise<string> {
  const target = join(folder, macInstallerName(version, arch));
  const partial = `${target}.download`;
  const response = await fetch(macInstallerUrl(version, arch));
  if (!response.ok || response.body === null) throw new Error(updateText().installerDownloadFailed(response.status));
  const total = Number(response.headers.get("content-length") ?? 0);
  let received = 0;
  let reported = -1;
  const body = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>);
  body.on("data", (chunk: Buffer) => {
    received += chunk.length;
    const percent = total > 0 ? Math.floor((received / total) * 100) : 0;
    if (percent !== reported) {
      reported = percent;
      onProgress(percent);
    }
  });
  try {
    await pipeline(body, createWriteStream(partial));
  } catch (cause) {
    await rm(partial, { force: true });
    throw cause;
  }
  await rm(target, { force: true });
  await rename(partial, target);
  return target;
}
