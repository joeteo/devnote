import { defineMessages } from "@shared/i18n/index.js";
import { en } from "./en.js";
import { ko } from "./ko.js";

export const diagramEditorText = defineMessages({ en, ko });

/** 글자 하나로 된 항목의 이름. 문구 대신 항목 이름을 들고 있는 표가 쓴다 */
export type DiagramEditorLabel = { [Key in keyof typeof en]: (typeof en)[Key] extends string ? Key : never }[keyof typeof en];
