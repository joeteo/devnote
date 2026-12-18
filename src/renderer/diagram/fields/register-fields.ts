import JSON5 from "json5";
import { readWaveJson } from "@shared/diagram/wavedrom-render.js";
import { FieldDocument, type DiagramField, type FieldEdit } from "./field-document.js";

/**
 * WaveDrom reg 의 필드. 배열 앞이 비트 0(그림 오른쪽)이다. 이름이 없으면 예약 비트다.
 * 고치면 코드를 한 필드 한 줄 모양으로 다시 쓴다(코드의 주석은 남지 않는다). 이름·비트 수 밖의 속성(attr·type 등)은 필드를 따라간다.
 * 줄을 나눴으면(config.lanes) 필드를 고쳐도 한 줄 비트 수를 지킨다. 합이 줄에 맞지 않으면 맨 위 줄 남는 칸은 비워 그린다.
 */

/** 필드 창이 고르게 하는 접근 */
export const REGISTER_ACCESS = ["RW", "RO", "WO", "W1C"] as const;

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

function totalBits(fields: readonly DiagramField[]): number {
  return fields.reduce((sum, field) => sum + field.size, 0);
}

interface RegisterField extends DiagramField {
  readonly extra: Readonly<Record<string, unknown>>;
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

  protected created(name: string, size: number): RegisterField {
    return { name, size, reserved: false, extra: {} };
  }

  protected changed(field: RegisterField, patch: Partial<DiagramField>): RegisterField {
    const next = { ...field, ...patch };
    // 이름을 비우면 예약 비트가 된다(bit-field 가 이름 없는 필드를 예약으로 그린다)
    return { ...next, reserved: next.name === "" };
  }

  /** 줄을 나눴으면 한 줄 비트 수, 한 줄이면 null */
  get rowBits(): number | null {
    const config = this.rest["config"];
    if (!isRecord(config) || typeof config["lanes"] !== "number" || config["lanes"] <= 1) return null;
    const bits = typeof config["bits"] === "number" ? config["bits"] : totalBits(this.fields);
    const width = bits / config["lanes"];
    return Number.isInteger(width) ? width : null;
  }

  /** 한 줄 비트 수를 바꾼다(null 은 한 줄). 합이 줄에 맞지 않으면 맨 위에 예약 비트를 더해 채운다 */
  setRowBits(width: number | null): FieldEdit {
    const config: Record<string, unknown> = isRecord(this.rest["config"]) ? { ...this.rest["config"] } : {};
    const total = totalBits(this.fields);
    let fields = this.fields;
    if (width === null || width >= total) {
      delete config["lanes"];
      if (typeof config["bits"] === "number") config["bits"] = total;
    } else {
      const fill = (width - (total % width)) % width;
      if (fill > 0) fields = [...fields, { name: "", size: fill, reserved: true, extra: {} }];
      config["lanes"] = (total + fill) / width;
      if (typeof config["bits"] === "number") config["bits"] = total + fill;
    }
    const rest: Record<string, unknown> = { ...this.rest };
    if (Object.keys(config).length === 0) delete rest["config"];
    else rest["config"] = config;
    return { source: compose(fields, rest), selected: null };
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

  protected write(fields: readonly RegisterField[]): string {
    const rest: Record<string, unknown> = { ...this.rest };
    const config = rest["config"];
    if (isRecord(config)) {
      const before = totalBits(this.fields);
      const after = totalBits(fields);
      const width = this.rowBits;
      if (width !== null) {
        // 한 줄 비트 수를 지킨다. 합이 줄에 맞지 않으면 bits 로 줄을 채워 그린다
        const lanes = Math.max(1, Math.ceil(after / width));
        const settings: Record<string, unknown> = { ...config, lanes };
        if (after % width !== 0 || typeof config["bits"] === "number") settings["bits"] = lanes * width;
        rest["config"] = settings;
      } else if (config["bits"] === before) {
        // 전체 비트 수를 적어 두었고 그것이 필드 합과 같았으면 새 합으로 맞춘다
        rest["config"] = { ...config, bits: after };
      }
    }
    return compose(fields, rest);
  }
}
