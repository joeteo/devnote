/**
 * 녹화 시계를 영상 시각으로 바꾼다. 장면이 기다리기만 하는 구간(내보내는 중 등)을 빨리 돌리면
 * 그 구간을 기억했다가 프레임 길이와 카메라 움직임 시각을 함께 줄인다
 */
export class Timeline {
  private readonly spans: { readonly from: number; readonly to: number; readonly speed: number }[] = [];

  /** @param now 녹화 시계(초) */
  constructor(private readonly now: () => number) {}

  /** action 을 하는 동안을 speed 배로 빨리 돌린다 */
  async fastForward<T>(speed: number, action: () => Promise<T>): Promise<T> {
    const from = this.now();
    try {
      return await action();
    } finally {
      this.spans.push({ from, to: this.now(), speed });
    }
  }

  /** 녹화 시각 at 이 start 에서 시작한 영상의 몇 초인지 */
  videoTime(start: number, at: number): number {
    let saved = 0;
    for (const span of this.spans) {
      const overlap = Math.min(span.to, at) - Math.max(span.from, start);
      if (overlap > 0) saved += overlap * (1 - 1 / span.speed);
    }
    return at - start - saved;
  }
}
