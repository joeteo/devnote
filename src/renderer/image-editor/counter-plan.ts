/** 패널에서 정한 다음 번호와, 그 뒤에 그 번호로 찍은 번호들 */
export interface CounterPlan {
  readonly start: number;
  readonly stamped: readonly { readonly ids: readonly string[]; readonly value: number }[];
}

export function startCounterPlan(start: number): CounterPlan {
  return { start, stamped: [] };
}

export function withStamp(plan: CounterPlan, ids: readonly string[], value: number): CounterPlan {
  return { start: plan.start, stamped: [...plan.stamped, { ids, value }] };
}

/** 다음 번호 = 그림에 남은, 정한 뒤 찍은 마지막 번호 + 1. 하나도 안 남았으면 정한 번호. 되돌리기·다시 하기를 따라간다 */
export function plannedCounterNext(plan: CounterPlan, liveIds: ReadonlySet<string>): number {
  for (let index = plan.stamped.length - 1; index >= 0; index -= 1) {
    const stamp = plan.stamped[index];
    if (stamp !== undefined && stamp.ids.some((id) => liveIds.has(id))) return stamp.value + 1;
  }
  return plan.start;
}
