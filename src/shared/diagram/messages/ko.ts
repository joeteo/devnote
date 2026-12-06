import type { Translation } from "../../i18n/index.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  flowchartName: "흐름도",
  flowchartDescription: "처리 순서와 분기, 묶음으로 그리는 구조도",
  sequenceName: "시퀀스",
  sequenceDescription: "장치 사이에 주고받는 메시지의 순서",
  sampleStart: "시작",
  sampleProcess: "처리",
  sampleCondition: "조건?",
  sampleYes: "예",
  sampleNo: "아니요",
  sampleProcessA: "처리 A",
  sampleProcessB: "처리 B",
  sampleRequest: "요청",
  sampleResponse: "응답",
};
