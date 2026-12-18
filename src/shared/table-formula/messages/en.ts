import type { FormulaProblem } from "../formula-problem.js";

export const en = {
  /** 값을 못 낸 수식 칸에 보이는 글 */
  errorLabel: "#ERROR",
  problem: (problem: FormulaProblem): string => {
    switch (problem.kind) {
      case "syntax":
        return "The formula can't be read";
      case "divideByZero":
        return "Division by zero";
      case "notNumber":
        return `${problem.address} isn't a number`;
      case "cycle":
        return "The formula refers back to itself";
      case "outside":
        return `${problem.address} is outside the table`;
      case "unknownFunction":
        return `There's no function named ${problem.name}`;
      case "bitwiseNotInteger":
        return "Bitwise operations take whole numbers only";
      case "shiftRange":
        return "Shift by 0 to 53 bits";
      case "deletedReference":
        return "Refers to a deleted cell";
      case "errorIn":
        return `${problem.address} has an error`;
      case "rangeOutsideSum":
        return "Ranges can be used only inside SUM";
      case "hexNotInteger":
        return "Only whole numbers can be shown in hexadecimal";
    }
  },
};
