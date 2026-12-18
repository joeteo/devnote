import { FieldDocument, type DiagramField, type FieldListChange } from "./field-document.js";

/**
 * Mermaid packet 의 필드 줄: `0-7: "이름"`·`8: "이름"`(한 칸)·`+8: "이름"`(앞 필드에 이어 칸 수만).
 * 필드 줄이 아닌 줄(머리·제목·설정)은 그 자리에 둔다. 범위는 첫 필드의 시작 번호부터 이어서 다시 매긴다.
 */

interface PacketField extends DiagramField {
  /** +칸 수로 적은 줄인가. 다시 쓸 때 그 모양을 지킨다 */
  readonly relative: boolean;
}

interface FieldLine {
  readonly line: number;
  readonly indent: string;
}

const ABSOLUTE = /^(\s*)(\d+)(?:\s*-\s*(\d+))?\s*:\s*"([^"]*)"\s*$/;
const RELATIVE = /^(\s*)\+(\d+)\s*:\s*"([^"]*)"\s*$/;

export class PacketFields extends FieldDocument<PacketField> {
  readonly reservable = false;

  private constructor(
    private readonly lines: readonly string[],
    private readonly fieldLines: readonly FieldLine[],
    private readonly firstBit: number,
    fields: readonly PacketField[],
  ) {
    super(fields);
  }

  static read(source: string): PacketFields {
    const lines = source.split("\n");
    const fieldLines: FieldLine[] = [];
    const fields: PacketField[] = [];
    let firstBit: number | null = null;
    lines.forEach((text, line) => {
      const absolute = ABSOLUTE.exec(text);
      if (absolute !== null) {
        const start = Number(absolute[2]);
        const end = absolute[3] === undefined ? start : Number(absolute[3]);
        firstBit ??= start;
        fieldLines.push({ line, indent: absolute[1] ?? "" });
        fields.push({ name: absolute[4] ?? "", size: Math.max(1, end - start + 1), reserved: false, relative: false });
        return;
      }
      const relative = RELATIVE.exec(text);
      if (relative === null) return;
      firstBit ??= 0;
      fieldLines.push({ line, indent: relative[1] ?? "" });
      fields.push({ name: relative[3] ?? "", size: Math.max(1, Number(relative[2])), reserved: false, relative: true });
    });
    return new PacketFields(lines, fieldLines, firstBit ?? 0, fields);
  }

  /** 필드가 적힌 줄 번호(Visimer 의 item:줄 번호) */
  lineOf(index: number): number | null {
    return this.fieldLines[index]?.line ?? null;
  }

  indexOfLine(line: number): number | null {
    const index = this.fieldLines.findIndex((fieldLine) => fieldLine.line === line);
    return index < 0 ? null : index;
  }

  protected created(name: string, size: number): PacketField {
    return { name, size, reserved: false, relative: this.fields.length > 0 && this.fields.every((field) => field.relative) };
  }

  protected changed(field: PacketField, patch: Partial<DiagramField>): PacketField {
    return { ...field, ...patch, reserved: false };
  }

  protected write(fields: readonly PacketField[], change: FieldListChange): string {
    let bit = this.firstBit;
    const texts = fields.map((field) => {
      const start = bit;
      bit += field.size;
      const name = `"${field.name}"`;
      if (field.relative) return `+${field.size}: ${name}`;
      return field.size === 1 ? `${start}: ${name}` : `${start}-${bit - 1}: ${name}`;
    });
    const indent = this.fieldLines[0]?.indent ?? "  ";
    const lines = [...this.lines];
    const slots = this.fieldLines.map((fieldLine) => fieldLine.line);
    if (change.kind === "remove") {
      const removed = slots[change.at];
      if (removed !== undefined) {
        lines.splice(removed, 1);
        slots.splice(change.at, 1);
        for (let at = change.at; at < slots.length; at += 1) slots[at] = (slots[at] ?? 0) - 1;
      }
    } else if (change.kind === "insert") {
      // 앞 필드 줄 바로 아래(맨 앞이면 첫 필드 줄 자리, 필드가 없으면 끝)
      const line = change.at === 0 ? (slots[0] ?? lines.length) : (slots[change.at - 1] ?? lines.length - 1) + 1;
      lines.splice(line, 0, "");
      slots.splice(change.at, 0, line);
      for (let at = change.at + 1; at < slots.length; at += 1) slots[at] = (slots[at] ?? 0) + 1;
    }
    slots.forEach((line, at) => {
      lines[line] = `${indent}${texts[at] ?? ""}`;
    });
    return lines.join("\n");
  }
}
