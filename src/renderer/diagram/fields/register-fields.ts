import JSON5 from "json5";
import { readWaveJson } from "@shared/diagram/wavedrom-render.js";
import { FieldDocument, type DiagramField, type FieldEdit } from "./field-document.js";

/**
 * WaveDrom reg 의 필드. 배열 앞이 비트 0(그림 오른쪽)이다. 이름이 없으면 예약 비트다.
 * 데이터시트처럼 비트 자리로 다룬다: 필드를 만들고 넓히고 지우면 빈 자리는 예약 비트가 되고 다른 필드의 자리는 그대로다.
 * 고치면 코드를 한 필드 한 줄 모양으로 다시 쓴다(코드의 주석은 남지 않는다). 이름·비트 수 밖의 속성(attr·type 등)은 필드를 따라간다.
 */

/** 접근 칸이 추천하는 값. 글은 무엇이든 쓸 수 있다 */
export const REGISTER_ACCESS = ["RW", "RO", "WO", "W1C", "RC", "W1S"] as const;

/** 고를 수 있는 레지스터 폭 */
export const REGISTER_WIDTHS = [8, 16, 32] as const;

export interface RegisterField extends DiagramField {
  readonly extra: Readonly<Record<string, unknown>>;
}

/** 필드와 그 비트 자리 */
export interface PlacedRegisterField {
  readonly field: RegisterField;
  readonly lsb: number;
  readonly msb: number;
}

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

function totalBits(fields: readonly DiagramField[]): number {
  return fields.reduce((sum, field) => sum + field.size, 0);
}

function reserved(size: number): RegisterField {
  return { name: "", size, reserved: true, extra: {} };
}

/** JSON5 값. 객체·목록은 쉼표 뒤를 띄워 사람이 쓴 모양에 가깝게 */
function value(data: unknown): string {
  if (Array.isArray(data)) return `[${data.map(value).join(", ")}]`;
  if (typeof data === "object" && data !== null) {
    const entries = Object.entries(data).map(([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON5.stringify(key, { quote: "'" })}: ${value(item)}`);
    return `{${entries.join(", ")}}`;
  }
  return JSON5.stringify(data, { quote: "'" });
}

function fieldText(field: RegisterField): string {
  const entries: [string, unknown][] = [...(field.reserved ? [] : [["name", field.name] as [string, unknown]]), ["bits", field.size], ...Object.entries(field.extra)];
  return `{${entries.map(([key, data]) => `${key}: ${value(data)}`).join(", ")}}`;
}


function compose(fields: readonly RegisterField[], rest: Readonly<Record<string, unknown>>): string {
  const tail = Object.entries(rest).map(([key, data]) => `, ${key}: ${value(data)}`).join("");
  return `{reg: [\n${fields.map((field) => `  ${fieldText(field)},`).join("\n")}\n]${tail}}`;
}

/** 이름 있는 필드를 비트 자리 차례로 놓고 빈 곳을 예약 비트로 채운다. 맨 위는 width 까지 */
function laidOut(named: readonly PlacedRegisterField[], width: number): RegisterField[] {
  const fields: RegisterField[] = [];
  let next = 0;
  for (const placed of [...named].sort((a, b) => a.lsb - b.lsb)) {
    if (placed.lsb > next) fields.push(reserved(placed.lsb - next));
    fields.push({ ...placed.field, size: placed.msb - placed.lsb + 1, reserved: false });
    next = placed.msb + 1;
  }
  if (width > next) fields.push(reserved(width - next));
  return fields;
}

function overlaps(a: { readonly lsb: number; readonly msb: number }, b: { readonly lsb: number; readonly msb: number }): boolean {
  return a.lsb <= b.msb && b.lsb <= a.msb;
}

export class RegisterFields extends FieldDocument<RegisterField> {
  readonly reservable = true;

  private constructor(
    private readonly rest: Readonly<Record<string, unknown>>,
    fields: readonly RegisterField[],
  ) {
    super(fields);
  }

  /** 레지스터 코드가 아니면 null */
  static read(source: string): RegisterFields | null {
    const read = readWaveJson(source);
    if (!read.ok || read.kind !== "register") return null;
    const { reg, ...rest } = read.value;
    const fields = (reg as Record<string, unknown>[]).map((raw): RegisterField => {
      const { name, bits, ...extra } = raw;
      return { name: name === undefined ? "" : String(name), size: bits as number, reserved: name === undefined, extra };
    });
    return new RegisterFields(rest, fields);
  }

  /** 필드마다 비트 자리 */
  get placed(): PlacedRegisterField[] {
    let lsb = 0;
    return this.fields.map((field) => {
      const placed = { field, lsb, msb: lsb + field.size - 1 };
      lsb += field.size;
      return placed;
    });
  }

  /** 레지스터 폭: 적어 둔 config.bits, 없으면 필드 합 */
  get width(): number {
    const config = this.rest["config"];
    const bits = isRecord(config) ? config["bits"] : undefined;
    return typeof bits === "number" ? Math.max(bits, totalBits(this.fields)) : totalBits(this.fields);
  }

  /** 이름 있는 필드가 차지한 가장 높은 비트 + 1. 폭은 이보다 줄일 수 없다 */
  get usedWidth(): number {
    return this.placed.filter((placed) => !placed.field.reserved).reduce((top, placed) => Math.max(top, placed.msb + 1), 0);
  }

  private named(): PlacedRegisterField[] {
    return this.placed.filter((placed) => !placed.field.reserved);
  }

  /** 이름 있는 필드 목록을 비트 자리대로 다시 쓰고, selectedLsb 에서 시작하는 필드를 고른다 */
  private relaid(named: readonly PlacedRegisterField[], width: number, selectedLsb: number | null): FieldEdit {
    const fields = laidOut(named, width);
    const rest: Record<string, unknown> = { ...this.rest };
    const config = rest["config"];
    if (isRecord(config) && typeof config["bits"] === "number") rest["config"] = { ...config, bits: totalBits(fields) };
    let lsb = 0;
    let selected: number | null = null;
    fields.forEach((field, index) => {
      if (lsb === selectedLsb) selected = index;
      lsb += field.size;
    });
    return { source: compose(fields, rest), selected };
  }

  /** lsb~msb 에 새 필드. 이름 있는 필드와 겹치면 null. 폭을 넘으면 8비트 단위로 넓힌다 */
  createField(lsb: number, msb: number, name: string): FieldEdit | null {
    const range = { lsb: Math.min(lsb, msb), msb: Math.max(lsb, msb) };
    if (range.lsb < 0) return null;
    const named = this.named();
    if (named.some((placed) => overlaps(placed, range))) return null;
    const field: RegisterField = { name, size: range.msb - range.lsb + 1, reserved: false, extra: {} };
    return this.relaid([...named, { field, ...range }], Math.max(this.width, Math.ceil((range.msb + 1) / 8) * 8), range.lsb);
  }

  /** 필드의 비트 자리를 바꾼다. 다른 이름 있는 필드와 겹치거나 예약 비트면 null */
  setRange(index: number, msb: number, lsb: number): FieldEdit | null {
    const target = this.placed[index];
    if (target === undefined || target.field.reserved) return null;
    const range = { lsb: Math.min(lsb, msb), msb: Math.max(lsb, msb) };
    if (range.lsb < 0) return null;
    const others = this.named().filter((placed) => placed.lsb !== target.lsb);
    if (others.some((placed) => overlaps(placed, range))) return null;
    return this.relaid([...others, { field: target.field, ...range }], Math.max(this.width, Math.ceil((range.msb + 1) / 8) * 8), range.lsb);
  }

  /** 필드를 지우면 그 자리는 예약 비트가 된다. 예약 비트는 지울 것이 없어 null */
  override remove(index: number): FieldEdit {
    const target = this.placed[index];
    if (target === undefined || target.field.reserved) return { source: compose(this.fields, this.rest), selected: index };
    const edit = this.relaid(this.named().filter((placed) => placed.lsb !== target.lsb), this.width, null);
    return { source: edit.source, selected: null };
  }

  /** 폭을 바꾼다. 늘리면 맨 위가 예약 비트, 이름 있는 필드가 있는 자리보다 줄이면 null */
  setWidth(width: number): FieldEdit | null {
    if (width < this.usedWidth) return null;
    return this.relaid(this.named(), width, null);
  }

  /** 접근(attr). 글이 아닌 값(목록·숫자)은 필드 창에서 고치지 않는다 */
  access(index: number): { readonly value: string | null; readonly editable: boolean } {
    const attr = this.fields[index]?.extra["attr"];
    if (attr === undefined) return { value: null, editable: true };
    return typeof attr === "string" ? { value: attr, editable: true } : { value: null, editable: false };
  }

  setAccess(index: number, access: string | null): FieldEdit {
    const fields = this.fields.map((field, at) => {
      if (at !== index) return field;
      const { attr: _attr, ...extra } = field.extra;
      return { ...field, extra: access === null ? extra : { ...extra, attr: access } };
    });
    return { source: this.write(fields), selected: index };
  }

  protected created(name: string, size: number): RegisterField {
    return { name, size, reserved: false, extra: {} };
  }

  protected changed(field: RegisterField, patch: Partial<DiagramField>): RegisterField {
    const next = { ...field, ...patch };
    // 이름을 비우면 예약 비트가 된다(bit-field 가 이름 없는 필드를 예약으로 그린다)
    return { ...next, reserved: next.name === "" };
  }

  protected write(fields: readonly RegisterField[]): string {
    const rest: Record<string, unknown> = { ...this.rest };
    const config = rest["config"];
    // 전체 비트 수를 적어 두었고 그것이 필드 합과 같았으면 새 합으로 맞춘다
    if (isRecord(config) && config["bits"] === totalBits(this.fields)) rest["config"] = { ...config, bits: totalBits(fields) };
    return compose(fields, rest);
  }
}
