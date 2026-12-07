import type { Locale } from "../../../src/shared/i18n/index.js";
import { en } from "./en.js";
import { ko } from "./ko.js";

/**
 * 녹화 장면이 치거나 붙여 넣는 글. 언어마다 한 벌이다.
 * 앱 화면 문구(단추·메뉴 이름)는 여기 두지 않고 앱의 메시지 묶음에서 읽는다
 */
export interface SceneText {
  /** / 메뉴에서 블록을 거를 때 치는 말 */
  readonly blockQuery: { readonly table: string; readonly codeBlock: string; readonly callout: string };
  /** 샘플 흐름도 코드 끝에 차례로 이어 치는 조각 */
  readonly diagram: { readonly codeParts: readonly string[] };
  /** 모든 노트에서 찾기. hits 는 차례로 누를 결과에 든 글 */
  readonly search: { readonly query: string; readonly hits: readonly [string, string] };
  /** / 메뉴로 넣은 표에 채우는 칸(머리글 행부터) */
  readonly slashMenu: { readonly cells: readonly string[] };
  readonly markdownInput: {
    readonly title: string;
    readonly heading: string;
    readonly boldItem: string;
    readonly nextItem: string;
    readonly todo: string;
    /** 형광(==…==)과 글 속 수식($…$)이 든 줄 */
    readonly inlineLine: string;
    readonly code: string;
  };
  readonly markdownPaste: { readonly title: string; readonly markdown: string };
  readonly table: {
    readonly title: string;
    /** 3열 표를 앞에서부터 채운다. 빈 글은 건너뛴다 */
    readonly cells: readonly string[];
    readonly mergedCell: string;
  };
  readonly codeBlock: { readonly title: string; readonly lines: readonly string[] };
  readonly math: {
    readonly title: string;
    readonly before: string;
    readonly inline: string;
    readonly after: string;
    readonly block: string;
    /** 블록 수식을 다시 열어 끝에 덧붙이는 것 */
    readonly blockAppend: string;
  };
  readonly callout: { readonly title: string; readonly tip: string; readonly next: string };
  /** lead + subscript + middle + superscript + tail 을 차례로 친다. colored·highlighted 는 그 글 안에서 고를 곳 */
  readonly textFormat: {
    readonly title: string;
    readonly lead: string;
    readonly subscript: string;
    readonly middle: string;
    readonly superscript: string;
    readonly tail: string;
    readonly colored: string;
    readonly highlighted: string;
    readonly footnote: string;
  };
  /** 빠른 열기로 찾을 노트. query 로 찾아 notes[0] 을 연다 */
  readonly quickOpen: {
    readonly notes: readonly { readonly folder: string; readonly title: string; readonly body: string }[];
    readonly query: string;
    readonly commandQuery: string;
    readonly calloutText: string;
  };
  /** lead 를 치고 [[linkQuery 로 링크를 건 뒤 tail */
  readonly links: { readonly title: string; readonly lead: string; readonly linkQuery: string; readonly tail: string };
  /** 버전 본문(제목 아래 HTML). 처음 쓴 판, AI 가 정리한 판, 그 정리를 지운 지금 상태 */
  readonly history: { readonly title: string; readonly userVersion: string; readonly aiVersion: string; readonly current: string };
  readonly figures: { readonly title: string; readonly captions: readonly string[] };
  readonly annotate: { readonly title: string; readonly note: string };
  /** 샘플 흐름도를 그림 위에서 고친다. rename 은 도형 글자를 바꾸고, accent 는 강조 색을 칠할 도형의 글자다 */
  readonly diagramEdit: { readonly rename: { readonly from: string; readonly to: string }; readonly accent: string };
  /**
   * Claude Code 에 노트를 부탁하는 장면. 복사한 노트 ID 를 붙여 넣고 request 를 친다.
   * note 는 AI 가 만드는 노트(본문은 DevNote 형식 HTML), reply 는 다 만든 뒤 AI 의 말
   */
  readonly ai: {
    readonly folder: string;
    readonly request: string;
    readonly thinking: string;
    readonly writing: string;
    readonly note: { readonly title: string; readonly body: string };
    readonly reply: string;
  };
}

export const SCENE_TEXT: Readonly<Record<Locale, SceneText>> = { en, ko };
