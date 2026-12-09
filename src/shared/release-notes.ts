/**
 * 릴리스 노트(설계서 13.1절). 이번 판의 것 하나만 release-notes/<버전>/<언어>.md 에 둔다. 앱이 묶어 가져가 업데이트 뒤 새 기능 안내에 보이고,
 * GitHub 릴리스 설명도 같은 파일로 만든다(scripts/release-notes.mjs). 지난 판의 노트는 GitHub 릴리스에 남는다.
 *
 * 형식은 마크다운 목록 하나다.
 *   - **굵은 제목.** 설명            주요 변경. 설명 안에서도 **굵게**·`코드` 를 쓴다
 *   - **Smaller fixes**              굵은 글만 있는 항목 아래 들여 쓴 목록은 작은 수정이다
 *     - 작은 수정 한 줄
 */

export type InlineStyle = "plain" | "bold" | "code";

export interface InlineRun {
  readonly text: string;
  readonly style: InlineStyle;
}

export interface ReleaseHighlight {
  readonly title: string;
  readonly body: readonly InlineRun[];
}

export interface ReleaseNotes {
  readonly highlights: readonly ReleaseHighlight[];
  readonly fixes: readonly (readonly InlineRun[])[];
}

/** 한 버전의 노트 */
export interface VersionNotes {
  readonly version: string;
  readonly notes: ReleaseNotes;
}

/** **굵게** 와 `코드` 만 가린다. 닫히지 않은 표시는 글자 그대로 둔다 */
export function parseInline(source: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    if (match.index > last) runs.push({ text: source.slice(last, match.index), style: "plain" });
    if (match[1] !== undefined) runs.push({ text: match[1], style: "bold" });
    else if (match[2] !== undefined) runs.push({ text: match[2], style: "code" });
    last = match.index + match[0].length;
  }
  if (last < source.length) runs.push({ text: source.slice(last), style: "plain" });
  return runs;
}

interface ListItem {
  text: string;
  readonly children: string[];
}

/** 맨 앞 "- " 항목과 그 아래 들여 쓴 "- " 항목. 줄이 이어지면 앞 항목에 붙인다 */
function listItems(markdown: string): ListItem[] {
  const items: ListItem[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const top = /^- (.*)$/.exec(line);
    const nested = /^\s+- (.*)$/.exec(line);
    const current = items[items.length - 1];
    if (top?.[1] !== undefined) items.push({ text: top[1].trim(), children: [] });
    else if (nested?.[1] !== undefined && current !== undefined) current.children.push(nested[1].trim());
    else if (current !== undefined) {
      const lastChild = current.children.length - 1;
      if (lastChild >= 0) current.children[lastChild] = `${current.children[lastChild] ?? ""} ${line.trim()}`;
      else current.text = `${current.text} ${line.trim()}`;
    }
  }
  return items;
}

export function parseReleaseNotes(markdown: string): ReleaseNotes {
  const highlights: ReleaseHighlight[] = [];
  const fixes: InlineRun[][] = [];
  for (const item of listItems(markdown)) {
    const titled = /^\*\*(.+?)\*\*\s*(.*)$/.exec(item.text);
    if (titled?.[1] !== undefined && titled[2] === "" && item.children.length > 0) {
      for (const child of item.children) fixes.push(parseInline(child));
    } else if (titled?.[1] !== undefined) {
      highlights.push({ title: titled[1], body: parseInline(titled[2] ?? "") });
    } else {
      fixes.push(parseInline(item.text));
    }
  }
  return { highlights, fixes };
}

/** "0.2.3-image-marks" → "0.2.3". 노트 폴더 이름과 맞춘다 */
export function coreVersion(version: string): string {
  return version.split("-")[0] ?? version;
}

export interface LaunchHistory {
  /** 이 PC 의 설정 파일이 이번 실행 전에 있었다. 없으면 처음 설치다 */
  readonly settingsExisted: boolean;
  /** 지난번에 실행한 버전. 0.2.2 까지는 적지 않았다 */
  readonly lastRunVersion: string | null;
  readonly currentVersion: string;
}

/**
 * 업데이트 뒤 첫 실행이면 지금 버전의 노트를 보인다. 처음 설치, 같은 버전, 작은 수정만 있는 판은 보이지 않는다.
 * 앱에 든 노트가 지금 버전의 것이 아니면(릴리스 때 노트를 새로 쓰지 않았다) 지난 판 내용을 새 기능으로 보이지 않게 막는다
 */
export function shouldAnnounce(history: LaunchHistory, notes: VersionNotes | null): boolean {
  return (
    history.settingsExisted &&
    history.lastRunVersion !== history.currentVersion &&
    notes !== null &&
    notes.version === coreVersion(history.currentVersion) &&
    notes.notes.highlights.length > 0
  );
}
