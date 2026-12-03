import { reportError, reportNotice } from "./notice-store.js";

/** 앱 안 ID(노트 n_…·다이어그램 dg_…·이미지 img_…)를 복사한다. AI 에게 "이것" 을 가리킬 때 붙여 넣는다(설계서 11.1절) */
export function copyId(id: string): void {
  void navigator.clipboard
    .writeText(id)
    .then(() => reportNotice({ level: "info", text: `ID를 복사했습니다(${id}). Claude Code에 붙여 넣어 가리킬 수 있습니다.` }))
    .catch((cause: unknown) => reportError("복사하지 못했습니다", cause));
}
