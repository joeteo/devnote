/**
 * 화면에 적는 단축키(설계서 13절). 단축키는 앱 안에서 "Ctrl+Shift+F" 처럼 한 가지로 쓰고(키 처리는 Ctrl 과 Cmd 를 함께 받는다),
 * 화면에 적을 때만 OS 에 맞춘다. macOS 는 기호(⌥⇧⌘)를 이 순서로 붙여 쓴다.
 */

export const IS_MAC = navigator.userAgent.includes("Macintosh");

const MAC_MODIFIERS: Readonly<Record<string, string>> = { Alt: "⌥", Shift: "⇧", Ctrl: "⌘" };
const MAC_ORDER = ["Alt", "Shift", "Ctrl"];

/** Ctrl(macOS 는 Cmd) 한 키의 이름. "Ctrl+클릭" 같은 문장에 쓴다 */
export const MOD_KEY_LABEL = IS_MAC ? "⌘" : "Ctrl";

/** "Ctrl+Shift+F" → 키 하나씩. 마지막 키가 "+" 인 "Ctrl++" 도 읽는다 */
function splitShortcut(shortcut: string): string[] {
  if (shortcut.endsWith("++")) return [...shortcut.slice(0, -2).split("+"), "+"];
  return shortcut.split("+");
}

/** 키를 하나씩 따로 그릴 때(kbd 여러 개). Windows·Linux ["Ctrl", "Shift", "F"], macOS ["⇧", "⌘", "F"] */
export function shortcutKeys(shortcut: string): string[] {
  const parts = splitShortcut(shortcut);
  if (!IS_MAC) return parts;
  const key = parts[parts.length - 1] ?? "";
  const modifiers = parts.slice(0, -1).sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b));
  return [...modifiers.map((modifier) => MAC_MODIFIERS[modifier] ?? modifier), key];
}

/** 문장·툴팁에 넣을 때. Windows·Linux "Ctrl+Shift+F", macOS "⇧⌘F" */
export function shortcutLabel(shortcut: string): string {
  return shortcutKeys(shortcut).join(IS_MAC ? "" : "+");
}

/** kbd 하나에 넣을 때. Windows·Linux "Ctrl Shift F", macOS "⇧⌘F" */
export function shortcutHint(shortcut: string): string {
  return shortcutKeys(shortcut).join(IS_MAC ? "" : " ");
}
