import { ToolError } from "./protocol.js";

/** 도구 인자 읽기. 형식이 틀리면 AI 가 고칠 수 있게 어느 인자인지 알린다. */

type Args = Readonly<Record<string, unknown>>;

export function requiredString(args: Args, name: string): string {
  const value = args[name];
  if (typeof value !== "string") throw new ToolError(`${name} 인자(문자열)가 필요합니다.`);
  return value;
}

export function optionalString(args: Args, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ToolError(`${name} 인자는 문자열이어야 합니다.`);
  return value;
}

export function optionalBoolean(args: Args, name: string, fallback: boolean): boolean {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw new ToolError(`${name} 인자는 true 나 false 여야 합니다.`);
  return value;
}

export function optionalNumber(args: Args, name: string, fallback: number): number {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new ToolError(`${name} 인자는 숫자여야 합니다.`);
  return value;
}

export function requiredStringList(args: Args, name: string): readonly string[] {
  const value = args[name];
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string")) {
    throw new ToolError(`${name} 인자(문자열 목록, 하나 이상)가 필요합니다.`);
  }
  return value as string[];
}

export function oneOf<T extends string>(value: string, allowed: readonly T[], name: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new ToolError(`${name} 인자는 ${allowed.join(", ")} 중 하나여야 합니다.`);
  return value as T;
}
