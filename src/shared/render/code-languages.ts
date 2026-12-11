import type { LanguageRegistration } from "shiki/core";
import { renderText } from "./messages/index.js";

type LanguageModule = { readonly default: LanguageRegistration[] };

export interface CodeLanguage {
  /** 저장 형식의 data-lang 값. */
  readonly id: string;
  /** 고유 이름(Bash·C 등). 화면 언어를 따르는 이름(일반 텍스트)은 없고 codeLanguageName 이 준다 */
  readonly name?: string;
  /** 하이라이팅 문법. 없으면 색을 입히지 않는다. 쓸 때만 불러온다. */
  readonly load?: () => Promise<LanguageModule>;
}

/** 일반 텍스트. 저장된 코드블록에 언어가 없을 때 쓴다. */
export const PLAIN_TEXT = "text";

/** 새 코드블록의 언어. 코드블록을 넣는다는 것은 코드를 쓴다는 뜻이고, 개발 노트에서 가장 흔한 것은 명령줄이다. */
export const DEFAULT_CODE_LANGUAGE = "bash";

/** 개발 노트에 자주 쓰는 언어만 둔다. 목록 순서가 선택판 순서다. */
export const CODE_LANGUAGES: readonly CodeLanguage[] = [
  { id: "bash", name: "Bash", load: () => import("shiki/langs/bash.mjs") },
  { id: "powershell", name: "PowerShell", load: () => import("shiki/langs/powershell.mjs") },
  { id: "bat", name: "Batch", load: () => import("shiki/langs/bat.mjs") },
  { id: "c", name: "C", load: () => import("shiki/langs/c.mjs") },
  { id: "cpp", name: "C++", load: () => import("shiki/langs/cpp.mjs") },
  { id: "csharp", name: "C#", load: () => import("shiki/langs/csharp.mjs") },
  { id: "asm", name: "Assembly", load: () => import("shiki/langs/asm.mjs") },
  { id: "verilog", name: "Verilog", load: () => import("shiki/langs/verilog.mjs") },
  { id: "python", name: "Python", load: () => import("shiki/langs/python.mjs") },
  { id: "javascript", name: "JavaScript", load: () => import("shiki/langs/javascript.mjs") },
  { id: "typescript", name: "TypeScript", load: () => import("shiki/langs/typescript.mjs") },
  { id: "java", name: "Java", load: () => import("shiki/langs/java.mjs") },
  { id: "kotlin", name: "Kotlin", load: () => import("shiki/langs/kotlin.mjs") },
  { id: "go", name: "Go", load: () => import("shiki/langs/go.mjs") },
  { id: "rust", name: "Rust", load: () => import("shiki/langs/rust.mjs") },
  { id: "lua", name: "Lua", load: () => import("shiki/langs/lua.mjs") },
  { id: "sql", name: "SQL", load: () => import("shiki/langs/sql.mjs") },
  { id: "json", name: "JSON", load: () => import("shiki/langs/json.mjs") },
  { id: "yaml", name: "YAML", load: () => import("shiki/langs/yaml.mjs") },
  { id: "toml", name: "TOML", load: () => import("shiki/langs/toml.mjs") },
  { id: "ini", name: "INI", load: () => import("shiki/langs/ini.mjs") },
  { id: "xml", name: "XML", load: () => import("shiki/langs/xml.mjs") },
  { id: "html", name: "HTML", load: () => import("shiki/langs/html.mjs") },
  { id: "css", name: "CSS", load: () => import("shiki/langs/css.mjs") },
  { id: "makefile", name: "Makefile", load: () => import("shiki/langs/makefile.mjs") },
  { id: "cmake", name: "CMake", load: () => import("shiki/langs/cmake.mjs") },
  { id: "dockerfile", name: "Dockerfile", load: () => import("shiki/langs/dockerfile.mjs") },
  { id: "diff", name: "Diff", load: () => import("shiki/langs/diff.mjs") },
  { id: "markdown", name: "Markdown", load: () => import("shiki/langs/markdown.mjs") },
  { id: PLAIN_TEXT },
];

/** 마크다운 펜스·VS Code 클립보드에 흔히 쓰는 다른 이름. 예: sh, js, shellscript */
const ALIASES: Readonly<Record<string, string>> = {
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  zsh: "bash",
  ps1: "powershell",
  cmd: "bat",
  "c++": "cpp",
  cs: "csharp",
  py: "python",
  js: "javascript",
  ts: "typescript",
  jsonc: "json",
  yml: "yaml",
  docker: "dockerfile",
  make: "makefile",
  md: "markdown",
  plaintext: PLAIN_TEXT,
  txt: PLAIN_TEXT,
};

/** 저장 형식이 받는 언어 이름 모양. shared/schema 의 CODE_LANGUAGE_PATTERN 과 같다. */
const STORABLE_LANGUAGE = /^[a-z0-9+#.-]{1,24}$/;

/**
 * 입력·붙여넣기·파일에서 온 언어 이름을 id 로. 흔한 다른 이름은 목록의 id 로 바꾸고,
 * 목록에 없어도 저장할 수 있는 이름이면 그대로 둔다(색만 안 입힌다). 그 밖은 일반 텍스트.
 */
export function resolveCodeLanguage(name: string | null | undefined): string {
  const key = (name ?? "").trim().toLowerCase();
  const id = ALIASES[key] ?? key;
  return STORABLE_LANGUAGE.test(id) ? id : PLAIN_TEXT;
}

/** 화면에 보일 언어 이름. 목록에 없으면 id 그대로 */
export function codeLanguageName(id: string): string {
  if (id === PLAIN_TEXT) return renderText().plainText;
  return CODE_LANGUAGES.find((language) => language.id === id)?.name ?? id;
}
