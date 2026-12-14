import type { FileLinkState } from "@shared/ipc/contract.js";
import { absoluteFileOf, fileLinkOf, fileUrlOf, isAbsoluteFilePath } from "@shared/vault-model/index.js";

/**
 * 파일 링크가 가리키는 것의 상태(있음·폴더·없음)와 Vault 루트. 편집기 여럿이 함께 쓴다.
 * 있는지는 main 이 보고, 여기서는 받은 결과를 기억해 표시를 다시 그리게 알린다.
 */
const states = new Map<string, FileLinkState>();
const listeners = new Set<() => void>();
let vaultRoot: string | null = null;
let rootLoading: Promise<string> | null = null;

function notify(): void {
  for (const listener of listeners) listener();
}

export function loadVaultRoot(): Promise<string> {
  rootLoading ??= window.devnote.vault.info().then((info) => {
    vaultRoot = info.root;
    notify();
    return info.root;
  });
  return rootLoading;
}

/** 아직 보지 않았으면 undefined */
export function fileLinkState(dataFile: string): FileLinkState | undefined {
  return states.get(dataFile);
}

/** 사람에게 보이는 전체 경로. 루트를 읽기 전이면 data-file 그대로 */
export function absolutePathOfLink(dataFile: string): string {
  return vaultRoot === null ? dataFile : absoluteFileOf(dataFile, vaultRoot);
}

/** 내보내기·마크다운에 쓰는 절대 file:// 주소 */
export function fileUrlOfLink(dataFile: string): string {
  const path = absolutePathOfLink(dataFile);
  return isAbsoluteFilePath(path) ? fileUrlOf(path) : encodeURI(path);
}

/** OS 경로 → data-file. Vault 안이면 루트 기준 상대 경로 */
export async function fileLinkFromPath(path: string): Promise<string> {
  return fileLinkOf(path, await loadVaultRoot());
}

/** 있는지 다시 본다. 결과가 오면 표시를 다시 그리게 알린다 */
export async function inspectFileLinks(dataFiles: readonly string[]): Promise<void> {
  const wanted = [...new Set(dataFiles)];
  if (wanted.length === 0) return;
  const result = await window.devnote.files.inspect(wanted);
  for (const [dataFile, state] of Object.entries(result)) states.set(dataFile, state);
  notify();
}

export function onFileLinkStates(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
