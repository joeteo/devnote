import { ALLOWED_STYLE_PROPERTIES } from "./whitelist.js";

export interface StyleParseResult {
  readonly declarations: ReadonlyMap<string, string>;
  readonly disallowedProperties: readonly string[];
  readonly invalidValues: readonly string[];
}

const FORBIDDEN_VALUE_PATTERN = /url\s*\(|expression\s*\(|javascript:|[<>]/i;

export function parseStyleAttribute(raw: string): StyleParseResult {
  const declarations = new Map<string, string>();
  const disallowedProperties: string[] = [];
  const invalidValues: string[] = [];

  for (const chunk of raw.split(";")) {
    const trimmed = chunk.trim();
    if ("" === trimmed) continue;

    const separator = trimmed.indexOf(":");
    if (-1 === separator) {
      invalidValues.push(trimmed);
      continue;
    }

    const property = trimmed.slice(0, separator).trim().toLowerCase();
    const value = trimmed.slice(separator + 1).trim();

    if (!(ALLOWED_STYLE_PROPERTIES as readonly string[]).includes(property)) {
      disallowedProperties.push(property);
      continue;
    }
    if ("" === value || FORBIDDEN_VALUE_PATTERN.test(value)) {
      invalidValues.push(`${property}: ${value}`);
      continue;
    }
    declarations.set(property, value);
  }

  return { declarations, disallowedProperties, invalidValues };
}

/** 선언을 화이트리스트 순서로 정렬해 고정 형태로 만든다. */
export function serializeStyleAttribute(
  declarations: ReadonlyMap<string, string>,
): string {
  return ALLOWED_STYLE_PROPERTIES.filter((property) => declarations.has(property))
    .map((property) => `${property}: ${declarations.get(property) ?? ""}`)
    .join("; ");
}

export function normalizeStyleAttribute(raw: string): string {
  return serializeStyleAttribute(parseStyleAttribute(raw).declarations);
}
