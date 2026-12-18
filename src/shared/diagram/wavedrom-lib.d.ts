/** WaveDrom 3.11 과 그 스킨. 타입이 없어 쓰는 것만 적는다 */
declare module "wavedrom" {
  type Onml = readonly unknown[];
  export function renderAny(index: number, source: Record<string, unknown>, waveSkin: Record<string, unknown>, notFirstSignal?: boolean): Onml;
  export const onml: { stringify(tree: Onml): string };
}

declare module "wavedrom/skins/default.js" {
  const skins: Record<string, unknown>;
  export default skins;
}
