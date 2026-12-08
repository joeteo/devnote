/**
 * 나란히 놓은 이미지의 폭 비중. 묶음 안 이미지는 높이를 맞추고 폭을 가로세로 비율대로 나눈다(설계서 4.3절).
 * 화면은 --figure-ratio 로 받는다. 크기를 모르면 null(같은 비중)
 */
export function figureRatio(width: unknown, height: unknown): string | null {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && h > 0)) return null;
  return String(Math.round((w / h) * 10_000) / 10_000);
}
