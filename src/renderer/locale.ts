import { setActiveLocale } from "@shared/i18n/index.js";

/**
 * 화면 언어를 정한다. main.tsx 가 가장 먼저 읽는 모듈이라, 다른 모듈이 문구를 읽기 전에 언어가 정해진다.
 * 언어를 바꾸면 창을 다시 읽는다(shell/language.ts)
 */
setActiveLocale(window.devnote.app.locale);
document.documentElement.lang = window.devnote.app.locale;
