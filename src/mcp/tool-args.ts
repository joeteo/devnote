import { ToolError } from "./protocol.js";

/** 도구 인자 읽기. 형식이 틀리면 AI 가 고칠 수 있게 어느 인자인지 알린다. */

type Args = Readonly<Record<string, unknown>>;

/** owner 는 배열 안 항목의 인자일 때 그 자리(예: edits[0]). 오류에 붙인다 */
const nameOf = (name: string, owner?: string): string => (owner === undefined ? name : `${owner}.${name}`);

export function requiredString(args: Args, name: string, owner?: string): string {
  const value = args[name];
  if (typeof value !== "string") throw new ToolError(`${nameOf(name, owner)} is required (a string).`);
  return value;
}

export function optionalString(args: Args, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ToolError(`${name} must be a string.`);
  return value;
}

export function optionalBoolean(args: Args, name: string, fallback: boolean, owner?: string): boolean {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw new ToolError(`${nameOf(name, owner)} must be true or false.`);
  return value;
}

export function optionalNumber(args: Args, name: string, fallback: number): number {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new ToolError(`${name} must be a number.`);
  return value;
}

export function requiredStringList(args: Args, name: string): readonly string[] {
  const value = args[name];
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string")) {
    throw new ToolError(`${name} is required (a list of one or more strings).`);
  }
  return value as string[];
}

export function requiredObjectList(args: Args, name: string): readonly Args[] {
  const value = args[name];
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "object" || item === null || Array.isArray(item))) {
    throw new ToolError(`${name} is required (a list of one or more objects).`);
  }
  return value as Args[];
}

export function oneOf<T extends string>(value: string, allowed: readonly T[], name: string): T {
  if (!(allowed as readonly string[]).includes(value)) throw new ToolError(`${name} must be one of: ${allowed.join(", ")}.`);
  return value as T;
}
