import JSON5 from "json5";
import { readWaveJson } from "@shared/diagram/wavedrom-render.js";
import { FieldDocument, type DiagramField } from "./field-document.js";

/**
 * WaveDrom reg 의 필드. 배열 앞이 비트 0(그림 오른쪽)이다. 이름이 없으면 예약 비트다.
 * 고치면 코드를 한 필드 한 줄 모양으로 다시 쓴다(코드의 주석은 남지 않는다). 이름·비트 수 밖의 속성(attr·type 등)은 필드를 따라간다.
 */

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

  protected write(fields: readonly RegisterField[]): string {
    const rest: Record<string, unknown> = { ...this.rest };
    const config = rest["config"];
    // 전체 비트 수를 적어 두었고 그것이 필드 합과 같았으면 새 합으로 맞춘다
    if (typeof config === "object" && config !== null && !Array.isArray(config)) {
      const before = this.fields.reduce((sum, field) => sum + field.size, 0);
      const settings = config as Record<string, unknown>;
      if (settings["bits"] === before) rest["config"] = { ...settings, bits: fields.reduce((sum, field) => sum + field.size, 0) };
    }
    const tail = Object.entries(rest).map(([key, data]) => `, ${key}: ${value(data)}`).join("");
    return `{reg: [\n${fields.map((field) => `  ${fieldText(field)},`).join("\n")}\n]${tail}}`;
  }
}
