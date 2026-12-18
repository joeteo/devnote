/**
 * 다이어그램 모양(설계서 9.5절). Mermaid base 테마에 앱 색을 입힌다.
 * 노트 안 그림·편집 화면·내보내기가 모두 이 설정으로 그린다.
 */

const FONT = '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif';
/** 다이어그램 글꼴. WaveDrom 그림도 같은 글꼴로 그린다 */
export const DIAGRAM_FONT = FONT;
const FILL = "#ECFEFF";
const BORDER = "#06B6D4";
const TEXT = "#0F172A";
const LINE = "#334155";

export const MERMAID_CONFIG = {
  startOnLoad: false,
  securityLevel: "strict",
  theme: "base",
  fontFamily: FONT,
  /** 참여자 상자는 위에만 둔다(아래에 같은 상자를 또 그리지 않는다) */
  sequence: { mirrorActors: false },
  themeVariables: {
    fontFamily: FONT,
    fontSize: "14px",
    primaryColor: FILL,
    primaryBorderColor: BORDER,
    primaryTextColor: TEXT,
    secondaryColor: FILL,
    secondaryBorderColor: BORDER,
    tertiaryColor: FILL,
    tertiaryBorderColor: BORDER,
    lineColor: LINE,
    textColor: TEXT,
    edgeLabelBackground: "#FFFFFF",
    clusterBkg: "#F8FAFC",
    clusterBorder: "#CBD5E1",
    actorBkg: FILL,
    actorBorder: BORDER,
    actorTextColor: TEXT,
    actorLineColor: LINE,
    signalColor: LINE,
    signalTextColor: TEXT,
    labelBoxBkgColor: FILL,
    labelBoxBorderColor: BORDER,
    labelTextColor: TEXT,
    loopTextColor: TEXT,
    noteBkgColor: "#FEF9C3",
    noteBorderColor: "#EAB308",
    noteTextColor: TEXT,
  },
} as const;

/**
 * 편집 화면용. Visimer 는 참여자 상자가 아래에도 있는 그림을 전제로 한다. 위에만 두면 세로선이 끝없이 늘어지고
 * 마지막 메시지 아래에 넣을 자리(생명선 +)가 없다. 편집 화면에서만 아래 상자를 그린다.
 */
export const DIAGRAM_EDITOR_CONFIG = {
  ...MERMAID_CONFIG,
  sequence: { ...MERMAID_CONFIG.sequence, mirrorActors: true },
} as const;

/** 강조 색. 옅은 채우기와 진한 테두리의 짝으로만 칠한다. 이름은 AccentPicker 가 메시지로 붙인다 */
export const DIAGRAM_ACCENTS = [
  { id: "yellow", fill: "#FEF9C3", stroke: "#EAB308" },
  { id: "green", fill: "#DCFCE7", stroke: "#22C55E" },
  { id: "red", fill: "#FEE2E2", stroke: "#EF4444" },
  { id: "orange", fill: "#FFEDD5", stroke: "#F97316" },
  { id: "purple", fill: "#F3E8FF", stroke: "#A855F7" },
  { id: "gray", fill: "#F1F5F9", stroke: "#94A3B8" },
] as const;

export type AccentId = (typeof DIAGRAM_ACCENTS)[number]["id"];
