import type { Locale } from "../../../src/shared/i18n/index.js";
import { en } from "./en.js";
import { ko } from "./ko.js";

/**
 * 녹화 장면이 치거나 붙여 넣는 글. 언어마다 한 벌이다.
 * 앱 화면 문구(단추·메뉴 이름)는 여기 두지 않고 앱의 메시지 묶음에서 읽는다
 */
export interface SceneText {
  /** / 메뉴에서 블록을 거를 때 치는 말 */
  readonly blockQuery: { readonly table: string; readonly codeBlock: string; readonly callout: string; readonly canvas: string; readonly diagram: string };
  /** 샘플 흐름도 코드 끝에 차례로 이어 치는 조각 */
  readonly diagram: { readonly codeParts: readonly string[] };
  /** 모든 노트에서 찾기. hits 는 차례로 누를 결과에 든 글 */
  readonly search: { readonly query: string; readonly hits: readonly [string, string] };
  /** / 메뉴로 넣은 표에 채우는 칸(머리글 행부터) */
  readonly slashMenu: { readonly cells: readonly string[] };
  /** 노트 정리. 폴더 안에 이 차례로 만든다(참고 폴더가 먼저). first 를 맨 위로 끌고, memos 를 참고 폴더로 옮긴다 */
  readonly organize: {
    readonly folder: string;
    readonly reference: string;
    readonly notes: readonly string[];
    readonly first: string;
    readonly memos: readonly [string, string];
  };
  /** 시퀀스. 예시의 참여자 A·B 와 새 참여자, 예시의 두 메시지와 + 로 끌어 넣는 메시지 */
  /** 표 수식. 주소 열에 base+오프셋 식을 넣어 16진수로 보이고 아래로 채운 뒤, 크기 열을 SUM 으로 더한다 */
  readonly tableFormula: {
    readonly title: string;
    readonly header: readonly [string, string, string, string];
    readonly rows: readonly (readonly [string, string, string])[];
    readonly total: string;
  };
  /** AI에게 숨기기. folder 안의 notes 중 secret 을 숨기고 터미널에서 query 로 찾게 한다 */
  readonly hideFromAi: {
    readonly folder: string;
    readonly notes: readonly string[];
    readonly secret: string;
    readonly terminalFolder: string;
    readonly request: string;
    readonly thinking: string;
    readonly query: string;
    readonly reply: string;
  };
  readonly sequence: {
    readonly title: string;
    readonly participants: readonly [string, string, string];
    readonly messages: readonly [string, string, string];
  };
  /** 패킷. 예시 프레임의 두 번째 필드 크기를 바꾸고 그 뒤에 넣는 필드 이름 */
  readonly packet: { readonly title: string; readonly size: string; readonly newField: string };
  /** 레지스터. 폭을 늘린 뒤 끌어 만드는 필드의 비트 범위·이름·접근 */
  readonly register: { readonly title: string; readonly bits: readonly [number, number]; readonly newField: string; readonly access: string };
  /** 타이밍. 예시 코드 끝에 치는 신호 줄과 그림에서 고치는 신호 이름·데이터 글자 [원래, 바꿀 것] */
  readonly timing: { readonly title: string; readonly newSignal: string; readonly rename: readonly [string, string]; readonly data: readonly [string, string] };
  /** 캔버스 블록도의 도형과 연결선 글 */
  readonly canvas: {
    readonly title: string;
    readonly temperature: string;
    readonly humidity: string;
    readonly radio: string;
    readonly battery: string;
    /** 센서로 가는 선, 무선 모듈로 가는 선, 배터리에서 오는 선의 글 */
    readonly bus: string;
    readonly serial: string;
    readonly power: string;
  };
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
  /**
   * 버전 기록 장면의 판 본문(제목 아래 HTML). 처음 쓴 메모 → AI 정리 → 사람이 고침 → AI 가 더함 차례이고, 판마다 지운 것·더한 것·고친 것이 섞인다.
   * current 는 사람이 해결 절을 실수로 지운 지금 상태
   */
  readonly history: { readonly title: string; readonly versions: readonly [string, string, string, string]; readonly current: string };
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
  /**
   * AI 가 저장소를 보고 아키텍처 블록도(캔버스)를 그리는 장면. 블록 글자는 "이름\n부품·사양" 두 줄이다.
   * edit 은 그린 뒤 고쳐 달라는 말과 바뀌는 무선 모듈·연결 이름
   */
  readonly aiDiagram: {
    readonly folder: string;
    readonly request: string;
    readonly reading: string;
    readonly drawing: string;
    readonly title: string;
    readonly caption: string;
    readonly groups: { readonly board: string; readonly server: string };
    readonly power: { readonly usb: string; readonly charger: string; readonly battery: string; readonly regulator: string };
    readonly sensors: readonly [string, string, string, string];
    readonly mcu: string;
    readonly tasks: readonly [string, string, string];
    readonly display: string;
    readonly radioModule: string;
    readonly collector: string;
    readonly database: string;
    readonly web: string;
    readonly mobile: string;
    readonly link: string;
    readonly reply: string;
    readonly edit: { readonly request: string; readonly radioModule: string; readonly link: string; readonly reply: string };
  };
  /**
   * 클럭 설정을 정리해 달라고만 하면 AI 가 코드를 읽고 클럭 트리 그림을 넣어, 쓰는 경로를 박스·번호·설정값으로 짚는 장면.
   * steps 는 번호마다 그림 아래 목록에 적는 말(그림의 번호와 같은 차례)
   */
  readonly aiMarks: {
    readonly folder: string;
    readonly request: string;
    readonly finding: string;
    readonly marking: string;
    readonly title: string;
    readonly caption: string;
    readonly steps: readonly string[];
    readonly reply: string;
    /** 사람이 그림 위에 더하는 짧은 메모 글자 */
    readonly memo: string;
  };
}

export const SCENE_TEXT: Readonly<Record<Locale, SceneText>> = { en, ko };
