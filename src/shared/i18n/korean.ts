/** 한국어 문법 도우미. 한국어 메시지(messages/ko.ts) 안에서만 쓴다. */
/** 숫자를 한국어로 읽었을 때 받침이 있는가. 0(영) 1(일) 3(삼) 6(육) 7(칠) 8(팔). */
const DIGIT_HAS_FINAL = new Set(["0", "1", "3", "6", "7", "8"]);

/** 마지막 글자에 받침이 있으면 true, 없으면 false, 알 수 없으면(영문 등) null. */
function hasFinalConsonant(word: string): boolean | null {
  // 따옴표·괄호 같은 끝 문장부호는 건너뛰고 읽히는 마지막 글자를 본다.
  const last = word.replace(/[^0-9A-Za-z가-힣]+$/, "").slice(-1);
  if (last === "") return null;
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(last)) return DIGIT_HAS_FINAL.has(last);
  return null;
}

/** 보조사 은/는을 붙인다. "밑줄" → "밑줄은", "글자색" → "글자색은", 판단할 수 없으면 "은(는)". */
export function withTopicParticle(word: string): string {
  const final = hasFinalConsonant(word);
  if (final === null) return `${word}은(는)`;
  return `${word}${final ? "은" : "는"}`;
}

/** 주격 조사를 붙인다. "0.2.0" → "0.2.0이", "0.1.5" → "0.1.5가", 판단할 수 없으면 "이(가)". */
export function withSubjectParticle(word: string): string {
  const final = hasFinalConsonant(word);
  if (final === null) return `${word}이(가)`;
  return `${word}${final ? "이" : "가"}`;
}

/** 목적격 조사를 붙인다. "출발" → "출발을", "노트" → "노트를", 판단할 수 없으면 "을(를)". */
export function withObjectParticle(word: string): string {
  const final = hasFinalConsonant(word);
  if (final === null) return `${word}을(를)`;
  return `${word}${final ? "을" : "를"}`;
}
