import { resolve } from "node:path";

/** Windows 기본 경로 한계. */
export const WINDOWS_MAX_PATH = 260;

/** 한계에 얼마나 가까워지면 경고할지. 노트 파일명이 더 붙을 여지를 남긴다. */
export const PATH_WARNING_THRESHOLD = 200;

export type PathLengthStatus = "ok" | "warn" | "tooLong";

export function pathLengthStatus(absolutePath: string): PathLengthStatus {
  const length = absolutePath.length;
  if (WINDOWS_MAX_PATH <= length) return "tooLong";
  if (PATH_WARNING_THRESHOLD <= length) return "warn";
  return "ok";
}

/**
 * Windows 에서 260자 한계를 넘기기 위한 접두사를 붙인다.
 * 다른 플랫폼에서는 그대로 돌려준다.
 */
export function toLongPath(absolutePath: string): string {
  if ("win32" !== process.platform) return absolutePath;
  if (absolutePath.startsWith("\\\\?\\")) return absolutePath;

  const normalized = resolve(absolutePath);
  if (normalized.startsWith("\\\\")) {
    return `\\\\?\\UNC\\${normalized.slice(2)}`;
  }
  return `\\\\?\\${normalized}`;
}

export interface PathLengthReport {
  readonly status: PathLengthStatus;
  readonly length: number;
  readonly limit: number;
  readonly path: string;
}

export function reportPathLength(absolutePath: string): PathLengthReport {
  return {
    status: pathLengthStatus(absolutePath),
    length: absolutePath.length,
    limit: WINDOWS_MAX_PATH,
    path: absolutePath,
  };
}
