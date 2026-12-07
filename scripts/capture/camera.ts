/**
 * 녹화 화면의 카메라. 장면이 녹화 중에 "여기를 크게" 를 남기면 녹화가 끝난 뒤 ffmpeg 로 확대·이동을 입힌다.
 * 녹화는 2배 배율이라 1.5배 안팎으로 키워도 글자가 흐려지지 않는다.
 * 자리는 창 안쪽 좌표(CSS px)로 받는다
 */

/** 창 안쪽의 사각형. 화면 비율에 맞춰 넓혀 보여 주므로 높이는 최소 높이다 */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 카메라가 그 시각부터 duration 동안 옮겨 가는 곳. region 이 없으면 화면 전체 */
interface Move {
  readonly at: number;
  readonly duration: number;
  readonly view: View;
}

/** 확대 배율과 보이는 곳의 가운데(CSS px) */
interface View {
  readonly zoom: number;
  readonly centerX: number;
  readonly centerY: number;
}

/** 이보다 크게는 키우지 않는다. 2배로 찍은 것을 화면에 맞춰 보여 줄 때 글자가 뭉개지지 않는 한계 */
const MAX_ZOOM = 2;
const DEFAULT_DURATION = 0.8;

export class Camera {
  private readonly moves: Move[] = [];

  /** @param window 창 안쪽 크기(CSS px) @param now 녹화 시계(초) */
  constructor(
    private readonly window: { readonly width: number; readonly height: number },
    private readonly now: () => number,
  ) {}

  /** 지금부터 그 곳으로 옮겨 간다. 여백을 조금 두고 화면 비율에 맞춰 넓힌다 */
  focus(region: Region, duration = DEFAULT_DURATION): void {
    this.moves.push({ at: this.now(), duration, view: this.viewOf(region) });
  }

  /** 지금부터 화면 전체로 돌아간다 */
  reset(duration = DEFAULT_DURATION): void {
    this.moves.push({ at: this.now(), duration, view: this.fullView() });
  }

  get moved(): boolean {
    return this.moves.length > 0;
  }

  /**
   * 확대·이동을 입히는 ffmpeg 필터. videoTime 은 녹화 시각을 영상 시각(초)으로 바꾸고, 화면은 scale 배율로 찍혔다.
   * 프레임마다 키운 뒤 같은 크기로 잘라 낸다. 옮겨 가는 동안은 부드럽게 가속·감속한다
   */
  filter(videoTime: (at: number) => number, scale: number): string {
    const width = Math.round(this.window.width * scale);
    const height = Math.round(this.window.height * scale);
    const zoom = this.expression(videoTime, (view) => view.zoom);
    const centerX = this.expression(videoTime, (view) => view.centerX * scale);
    const centerY = this.expression(videoTime, (view) => view.centerY * scale);
    const quote = (value: string) => `'${value}'`;
    return [
      `scale=w=${quote(`ceil(${width}*(${zoom})/2)*2`)}:h=${quote(`ceil(${height}*(${zoom})/2)*2`)}:eval=frame:flags=lanczos`,
      `crop=${width}:${height}:x=${quote(`(${centerX})*(${zoom})-${width / 2}`)}:y=${quote(`(${centerY})*(${zoom})-${height / 2}`)}`,
    ].join(",");
  }

  /** 시각 t 의 값. 앞 움직임이 끝난 값에서 다음 움직임의 값으로 smoothstep 으로 옮겨 간다 */
  private expression(videoTime: (at: number) => number, pick: (view: View) => number): string {
    let previous = pick(this.fullView());
    const steps = this.moves.map((move) => {
      const from = previous;
      const to = pick(move.view);
      previous = to;
      return { begin: Math.max(0, videoTime(move.at)), duration: move.duration, from, to };
    });
    // 마지막 움직임이 끝난 뒤의 값에서 시작해 뒤에서부터 감싼다. 앞 움직임이 바깥 if 가 된다
    let expression = previous.toFixed(4);
    for (let index = steps.length - 1; index >= 0; index -= 1) {
      const step = steps[index];
      if (step === undefined) continue;
      const progress = `clip((t-${step.begin.toFixed(3)})/${step.duration.toFixed(3)},0,1)`;
      const eased = `(${progress})*(${progress})*(3-2*(${progress}))`;
      const moving = `${step.from.toFixed(4)}+(${(step.to - step.from).toFixed(4)})*${eased}`;
      expression = `if(lt(t,${(step.begin + step.duration).toFixed(3)}),${moving},${expression})`;
    }
    return expression;
  }

  private fullView(): View {
    return { zoom: 1, centerX: this.window.width / 2, centerY: this.window.height / 2 };
  }

  /** 여백 6% 를 두고 화면 비율로 넓힌 뒤, 창 밖이 보이지 않게 가운데를 안으로 민다 */
  private viewOf(region: Region): View {
    const { width, height } = this.window;
    const padded = { width: region.width * 1.12, height: region.height * 1.12 };
    const zoom = Math.min(MAX_ZOOM, Math.max(1, Math.min(width / padded.width, height / padded.height)));
    const halfWidth = width / zoom / 2;
    const halfHeight = height / zoom / 2;
    const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
    return {
      zoom,
      centerX: clamp(region.x + region.width / 2, halfWidth, width - halfWidth),
      centerY: clamp(region.y + region.height / 2, halfHeight, height - halfHeight),
    };
  }
}
