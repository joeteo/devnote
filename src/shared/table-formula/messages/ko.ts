import type { Translation } from "../../i18n/index.js";
import { withSubjectParticle } from "../../i18n/korean.js";
import type { en } from "./en.js";

export const ko: Translation<typeof en> = {
  errorLabel: "#오류",
  problem: (problem) => {
    switch (problem.kind) {
      case "syntax":
        return "식을 읽을 수 없습니다";
      case "divideByZero":
        return "0으로 나눌 수 없습니다";
      case "notNumber":
        return `${withSubjectParticle(problem.address)} 숫자가 아닙니다`;
      case "cycle":
        return "식이 자기 칸을 다시 가리킵니다";
      case "outside":
        return `${withSubjectParticle(problem.address)} 표 밖에 있습니다`;
      case "unknownFunction":
        return `${problem.name} 함수는 쓸 수 없습니다`;
      case "bitwiseNotInteger":
        return "비트 연산은 정수만 됩니다";
      case "shiftRange":
        return "시프트는 0~53비트까지 됩니다";
      case "deletedReference":
        return "지운 칸을 가리킵니다";
      case "errorIn":
        return `${problem.address}에 오류가 있습니다`;
      case "rangeOutsideSum":
        return "범위는 SUM 안에서만 씁니다";
      case "hexNotInteger":
        return "정수가 아니라 16진수로 보일 수 없습니다";
    }
  },
};
