import { activeLocale } from "./active-locale.js";
import type { Locale } from "./locales.js";

/** 메시지 하나. 글자이거나, 인자를 받아 글자를 만드는 함수(개수·이름이 들어가는 문장) */
export type Message = string | ((...args: never[]) => string);

export type Messages = Readonly<Record<string, Message>>;

/** 원본(영어) 묶음과 항목·인자가 같은 다른 언어의 묶음 */
export type Translation<Source extends Messages> = {
  readonly [Key in keyof Source]: Source[Key] extends string ? string : Source[Key];
};

/** 언어마다 하나씩, 모든 언어의 묶음 */
export type Catalog<Source extends Messages> = { readonly en: Source } & { readonly [L in Exclude<Locale, "en">]: Translation<Source> };

/**
 * 부르면 지금 언어의 묶음을 돌려준다. 문구는 쓰는 자리에서 읽는다(`const text = editorText(); text.bold`).
 * in(locale) 은 화면 언어와 다른 언어가 필요할 때(첫 화면의 언어 고르기 미리보기 등) 쓴다.
 */
export interface MessageBook<Source extends Messages> {
  (): Translation<Source>;
  in(locale: Locale): Translation<Source>;
}

export function defineMessages<Source extends Messages>(catalog: Catalog<Source>): MessageBook<Source> {
  const pick = (locale: Locale): Translation<Source> => catalog[locale] as Translation<Source>;
  const book = (): Translation<Source> => pick(activeLocale());
  book.in = pick;
  return book;
}
