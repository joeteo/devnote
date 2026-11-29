export interface AutosaveTimers {
  setTimeout(handler: () => void, ms: number): number;
  clearTimeout(id: number): void;
  now(): number;
}

export interface AutosaveOptions {
  /** 입력이 이만큼 멈추면 저장한다. */
  readonly debounceMs: number;
  /** 쉬지 않고 입력해도 첫 변경 후 이 시간 안에는 저장한다. */
  readonly maxWaitMs: number;
}

const browserTimers: AutosaveTimers = {
  setTimeout: (handler, ms) => window.setTimeout(handler, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  now: () => Date.now(),
};

/**
 * 디바운스 자동 저장. 저장은 한 번에 하나만 돈다.
 * save 는 호출되는 순간 내용을 떠 가야 한다. flush 는 그 시점까지의 변경이 모두 저장된 뒤 끝난다.
 */
export class AutosaveScheduler {
  private timer: number | null = null;
  private firstDirtyAt: number | null = null;
  private dirty = false;
  private running: Promise<void> | null = null;
  private suspensions = 0;

  constructor(
    private readonly save: () => Promise<void>,
    private readonly options: AutosaveOptions,
    private readonly timers: AutosaveTimers = browserTimers,
  ) {}

  get hasPendingChanges(): boolean {
    return this.dirty || this.running !== null;
  }

  get isSuspended(): boolean {
    return this.suspensions > 0;
  }

  markDirty(): void {
    this.dirty = true;
    this.firstDirtyAt ??= this.timers.now();
    this.schedule();
  }

  /**
   * 저장을 멈춘다. 변경은 쌓아 두고, flush 해도 쓰지 않는다.
   * 이름 바꾸기처럼 파일 위치가 바뀌는 동안과, 바깥 변경과 부딪혀 사용자가 고르는 동안 쓴다.
   * 겹쳐 부를 수 있다. 부른 만큼 resume 해야 풀린다.
   */
  suspend(): void {
    this.suspensions += 1;
    this.clearTimer();
  }

  /** 멈춘 동안 쌓인 변경이 있으면 다시 예약한다. */
  resume(): void {
    this.suspensions = Math.max(0, this.suspensions - 1);
    if (this.dirty) this.schedule();
  }

  /** 쌓인 변경을 버린다. 편집 중인 내용을 바깥 내용으로 바꿀 때 쓴다. */
  discard(): void {
    this.dirty = false;
    this.firstDirtyAt = null;
    this.clearTimer();
  }

  async flush(): Promise<void> {
    this.clearTimer();
    for (;;) {
      if (this.running !== null) {
        await this.running;
        continue;
      }
      if (!this.dirty || this.isSuspended) return;
      this.dirty = false;
      this.firstDirtyAt = null;
      this.running = this.save().finally(() => {
        this.running = null;
      });
    }
  }

  dispose(): void {
    this.clearTimer();
  }

  private schedule(): void {
    this.clearTimer();
    if (this.isSuspended || this.firstDirtyAt === null) return;
    const now = this.timers.now();
    const untilMaxWait = this.firstDirtyAt + this.options.maxWaitMs - now;
    const wait = Math.max(0, Math.min(this.options.debounceMs, untilMaxWait));
    this.timer = this.timers.setTimeout(() => void this.flush(), wait);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
  }
}
