/**
 * 코드블록에 붙여 넣은 글의 언어 감지. 표시가 확실할 때만 언어 id 를, 아니면 null 을 준다.
 * 규칙과 까닭은 설계서 9절 "코드블록 언어 감지".
 */

const SHEBANG = /^#!\s*\/(?:usr\/)?bin\/(?:env\s+(?:-\S+\s+)*)?([\w.-]+)/;
const SHEBANG_LANGUAGES: Readonly<Record<string, string>> = {
  bash: "bash",
  sh: "bash",
  zsh: "bash",
  dash: "bash",
  python: "python",
  python3: "python",
  node: "javascript",
  pwsh: "powershell",
};

/** 전처리 줄. #define·#if 류는 # 바로 뒤에 붙은 것만 본다(셸 주석 "# define the path" 와 가른다) */
const C_PREPROCESSOR = /^[ \t]*(?:#[ \t]*include[ \t]*[<"]|#(?:define|undef|ifdef|ifndef)[ \t]+[A-Za-z_]|#(?:if|elif)[ \t]|#(?:else|endif)\b|#pragma[ \t]+\w)/m;
/** 함수 정의·선언 줄: [지정자] C 타입 [*] 이름( */
const C_FUNCTION =
  /^[ \t]*(?:(?:static|inline|extern|const|unsigned|signed|volatile|struct|enum|__weak|__STATIC_INLINE)[ \t]+)*(?:void|char|short|int|long|float|double|bool|_Bool|\w+_t|\w+TypeDef)[ \t]*\**[ \t]+\**[ \t]*[A-Za-z_]\w*[ \t]*\(/m;
const C_WORDS = /\bu?int(?:8|16|32|64)_t\b|\btypedef\b|\bvolatile\b|\bsizeof[ \t]*\(|\w->\w/;
/** C 계열 문법: ; 로 끝나는 줄, 괄호가 붙은 제어문 */
const C_SYNTAX = /;[ \t]*$|\b(?:if|for|while|switch)[ \t]*\(/m;
const CPP_WORDS = /\b(?:class|namespace|template[ \t]*<|virtual|nullptr|constexpr)\b|\w::\w|^[ \t]*(?:public|private|protected):/m;

/** 이 중 하나라도 있으면 C 로 보지 않는다(다른 언어·셸) */
const NOT_C: readonly RegExp[] = [
  /\b(?:function|func|fn|fun|def|val|local)[ \t]+\w/,
  /\blet[ \t]+\w|\b(?:var|const)[ \t]+\w+[ \t]*[=:]/,
  /=>|:=/,
  /^[ \t]*(?:import|export|package|from)[ \t]/m,
  /^[ \t]*use[ \t]+[\w:]+/m,
  /^[ \t]*using[ \t]+[\w.]+[ \t]*;/m,
  /^[ \t]*(?:public|private|protected)[ \t]+(?:(?:static|final|abstract|override|async|sealed)[ \t]+)*(?:class|interface|enum|void|[\w<>[\],]+[ \t]+\w+[ \t]*[(;=])/m,
  /\b(?:console|document|window|System|Console)\.\w|module\.exports|\brequire\(/,
  /^[ \t]*(?:if|elif|else|for|while|def|class|with|try|except)\b[^;{\n]*:[ \t]*$/m,
  /^[ \t]*(?:select[ \t]+[\w*]|insert[ \t]+into|update[ \t]+\w+[ \t]+set|delete[ \t]+from|create[ \t]+(?:table|index|view)|alter[ \t]+table|drop[ \t]+table)/im,
  /^[ \t]*(?:color|background|margin|padding|font|display|width|height|border|position)[\w-]*[ \t]*:/m,
  /\bendmodule\b|\balways[ \t]*@|^[ \t]*module[ \t]+\w+/m,
  /^[ \t]*end[ \t]*$/m,
  // 셸
  /\$[\w{(]/,
  /^[ \t]*(?:fi|done|esac|then)[ \t]*$|;[ \t]*(?:then|do)[ \t]*$|^[ \t]*echo\b/m,
];

/** 붙여 넣은 글의 언어 id. 확실하지 않으면 null */
export function detectCodeLanguage(text: string): string | null {
  const source = text.replace(/\r\n?/g, "\n");
  const trimmed = source.trim();
  if (trimmed === "") return null;
  const lines = source.split("\n");
  const first = lines.find((line) => line.trim() !== "")?.trim() ?? "";

  const shebang = SHEBANG.exec(first);
  if (shebang !== null) return SHEBANG_LANGUAGES[shebang[1] ?? ""] ?? null;
  if ((first.startsWith("{") || first.startsWith("[")) && parsesAsJson(trimmed)) return "json";
  if (/^<!doctype html/i.test(first)) return "html";
  if (first.startsWith("<?xml") || firstElementDeclaresNamespace(trimmed)) return "xml";
  if (first.startsWith("diff --git ") || hasUnifiedDiffHeader(lines)) return "diff";
  if (/^@?echo off\b/i.test(first)) return "bat";
  if (/^[ \t]*cmake_minimum_required[ \t]*\(/m.test(source)) return "cmake";
  if (first.startsWith("<")) return null;
  return detectCFamily(source);
}

function parsesAsJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function firstElementDeclaresNamespace(text: string): boolean {
  const tag = /^<[A-Za-z_][\w:.-]*[^>]*>/.exec(text)?.[0];
  return tag !== undefined && /\sxmlns(?::[\w.-]+)?\s*=/.test(tag);
}

function hasUnifiedDiffHeader(lines: readonly string[]): boolean {
  return lines.some(
    (line, index) => line.startsWith("--- ") && (lines[index + 1] ?? "").startsWith("+++ ") && (lines[index + 2] ?? "").startsWith("@@ "),
  );
}

/** C·C++. 문자열·주석을 지운 글에서 다른 언어 표시가 없고 C 표시가 있을 때만 */
function detectCFamily(source: string): string | null {
  const code = stripCommentsAndStrings(source);
  if (NOT_C.some((pattern) => pattern.test(code))) return null;
  const looksLikeC = C_PREPROCESSOR.test(code) || C_FUNCTION.test(code) || C_WORDS.test(code) || C_SYNTAX.test(code);
  if (!looksLikeC) return null;
  return CPP_WORDS.test(code) ? "cpp" : "c";
}

/** 주석은 지우고 문자열·문자 상수는 빈 따옴표로 남긴다(줄 수는 그대로) */
function stripCommentsAndStrings(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (match) => {
    if (match.startsWith("/*")) return match.replace(/[^\n]/g, " ");
    if (match.startsWith("//")) return "";
    return match[0] === '"' ? '""' : "''";
  });
}
