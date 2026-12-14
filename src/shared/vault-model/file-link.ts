import { splitCategoryPath } from "./paths.js";

/** 파일 링크(설계서 4.5절)의 경로 계산. data-file 은 Vault 루트 기준 상대 경로나 OS 절대 경로다. */

const WINDOWS_DRIVE_PATH = /^[A-Za-z]:[\\/]/;
const UNC_PATH = /^\\\\[^\\/]+[\\/][^\\/]+/;
const POSIX_ABSOLUTE_PATH = /^\/(?!\/)/;
const CONTROL_CHARACTERS = /[\x00-\x1f\x7f]/;
const MAX_FILE_LINK_LENGTH = 1024;

export function isUncPath(path: string): boolean {
  return UNC_PATH.test(path);
}

export function isAbsoluteFilePath(path: string): boolean {
  return WINDOWS_DRIVE_PATH.test(path) || UNC_PATH.test(path) || POSIX_ABSOLUTE_PATH.test(path);
}

/** Vault 루트 기준 상대 경로: "/" 로 나누고 빈 칸·"."·".." 이 없다. */
export function isVaultFilePath(path: string): boolean {
  if (path === "" || path.includes("\\") || path.includes(":") || path.startsWith("/")) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** 저장 형식이 받는 data-file 값인가. */
export function isValidFileLink(dataFile: string): boolean {
  if (dataFile.length > MAX_FILE_LINK_LENGTH || CONTROL_CHARACTERS.test(dataFile)) return false;
  return isAbsoluteFilePath(dataFile) || isVaultFilePath(dataFile);
}

/** 파일 링크의 href 로 쓰이는 꼴: file:// 주소나 scheme 없는 상대 경로. */
export function isFileLinkHref(href: string): boolean {
  if (/^file:\/\//i.test(href)) return true;
  return href !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("//") && !href.startsWith("#");
}

function trimTrailingSeparator(path: string): string {
  if (/^[A-Za-z]:[\\/]$/.test(path) || path === "/") return path;
  return path.replace(/[\\/]+$/, "");
}

/** file:// 주소 → OS 경로. 읽을 수 없으면 null. */
export function filePathFromUrl(url: string): string | null {
  const match = /^file:\/\/([^/]*)(\/.*)?$/i.exec(url);
  if (match === null) return null;
  const host = match[1] ?? "";
  let path: string;
  try {
    path = decodeURIComponent(match[2] ?? "");
  } catch {
    return null;
  }
  if (host !== "" && host.toLowerCase() !== "localhost") {
    return trimTrailingSeparator(`\\\\${host}${path.replace(/\//g, "\\")}`);
  }
  if (/^\/[A-Za-z]:(\/|$)/.test(path)) return trimTrailingSeparator(`${path.slice(1, 3)}\\${path.slice(4).replace(/\//g, "\\")}`);
  return path === "" ? null : trimTrailingSeparator(path);
}

/**
 * 사람이 붙인 경로를 OS 경로로 바꾼다. 경로가 아니면 null.
 * 탐색기 "경로로 복사" 의 따옴표, file:// 주소, 공백 든 경로를 받는다.
 */
export function filePathFromInput(input: string): string | null {
  let text = input.trim();
  if (/^(["']).*\1$/s.test(text) && text.length >= 2) text = text.slice(1, -1).trim();
  if (text === "" || CONTROL_CHARACTERS.test(text)) return null;
  if (/^file:\/\//i.test(text)) return filePathFromUrl(text);
  return isAbsoluteFilePath(text) ? trimTrailingSeparator(text) : null;
}

function encodeSegments(segments: readonly string[]): string {
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

/** OS 절대 경로 → file:// 주소. */
export function fileUrlOf(path: string): string {
  if (UNC_PATH.test(path)) {
    const [host = "", ...rest] = path.slice(2).split(/[\\/]/).filter((segment) => segment !== "");
    return `file://${host}/${encodeSegments(rest)}`;
  }
  if (WINDOWS_DRIVE_PATH.test(path)) {
    const rest = path.slice(3).split(/[\\/]/).filter((segment) => segment !== "");
    return `file:///${path.slice(0, 2)}/${encodeSegments(rest)}`;
  }
  return `file:///${encodeSegments(path.split("/").filter((segment) => segment !== ""))}`;
}

/** 저장할 href. Vault 안은 노트 파일 기준 상대 경로, 밖은 file:// 주소. */
export function fileLinkHref(dataFile: string, categoryPath: string): string {
  if (isAbsoluteFilePath(dataFile)) return fileUrlOf(dataFile);
  const up = "../".repeat(1 + splitCategoryPath(categoryPath).length);
  return `${up}${encodeSegments(dataFile.split("/"))}`;
}

function separatorOf(root: string): "\\" | "/" {
  return WINDOWS_DRIVE_PATH.test(root) || UNC_PATH.test(root) || root.includes("\\") ? "\\" : "/";
}

/** OS 경로 → data-file. Vault 안이면 루트 기준 상대 경로, 밖이면 그대로. */
export function fileLinkOf(path: string, vaultRoot: string): string {
  const windows = separatorOf(vaultRoot) === "\\";
  const comparable = (value: string): string => {
    const slashed = trimTrailingSeparator(value).replace(/\\/g, "/");
    return windows ? slashed.toLowerCase() : slashed;
  };
  const root = comparable(vaultRoot);
  const target = comparable(path);
  if (!target.startsWith(`${root}/`)) return path;
  const relative = trimTrailingSeparator(path).replace(/\\/g, "/").slice(root.length + 1);
  return isVaultFilePath(relative) ? relative : path;
}

/** data-file → OS 절대 경로. */
export function absoluteFileOf(dataFile: string, vaultRoot: string): string {
  if (isAbsoluteFilePath(dataFile)) return dataFile;
  const separator = separatorOf(vaultRoot);
  return [trimTrailingSeparator(vaultRoot), ...dataFile.split("/")].join(separator);
}

/** 경로의 마지막 이름. 링크 글자로 쓴다. */
export function fileNameOf(path: string): string {
  const trimmed = trimTrailingSeparator(path);
  const name = trimmed.split(/[\\/]/).pop() ?? "";
  return name === "" ? trimmed : name;
}
