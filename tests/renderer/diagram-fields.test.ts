import { describe, expect, it } from "vitest";
import { PacketFields } from "../../src/renderer/diagram/fields/packet-fields.js";
import { RegisterFields } from "../../src/renderer/diagram/fields/register-fields.js";

const FRAME = ["packet", "  title Frame", '  0: "STX"', '  1-2: "LEN"', '  3-10: "DATA"', '  11: "ETX"'].join("\n");

describe("패킷 필드", () => {
  it("범위를 읽어 칸 수로 보고, 필드 아닌 줄은 건너뛴다", () => {
    const doc = PacketFields.read(FRAME);
    expect(doc.fields.map((field) => [field.name, field.size])).toEqual([["STX", 1], ["LEN", 2], ["DATA", 8], ["ETX", 1]]);
    expect(doc.lineOf(0)).toBe(2);
    expect(doc.indexOfLine(4)).toBe(2);
  });

  it("크기를 바꾸면 뒤 범위를 이어서 다시 매긴다", () => {
    const edit = PacketFields.read(FRAME).resize(1, 4);
    expect(edit.source.split("\n").slice(2)).toEqual(['  0: "STX"', '  1-4: "LEN"', '  5-12: "DATA"', '  13: "ETX"']);
  });

  it("뒤에 넣기·지우기·옮기기는 범위를 다시 매기고 고른 필드를 따라간다", () => {
    const doc = PacketFields.read(FRAME);
    const inserted = doc.insertAfter(1, "SEQ", 8);
    expect(inserted.selected).toBe(2);
    expect(inserted.source.split("\n").slice(2)).toEqual(['  0: "STX"', '  1-2: "LEN"', '  3-4: "SEQ"', '  5-12: "DATA"', '  13: "ETX"']);
    const removed = doc.remove(0);
    expect(removed.source.split("\n")).toEqual(["packet", "  title Frame", '  0-1: "LEN"', '  2-9: "DATA"', '  10: "ETX"']);
    const moved = doc.move(3, -1);
    expect(moved?.selected).toBe(2);
    expect(moved?.source.split("\n").slice(4)).toEqual(['  3: "ETX"', '  4-11: "DATA"']);
    expect(doc.move(3, 1)).toBeNull();
  });

  it("+칸 수 모양은 그대로 지키고, 이름의 따옴표는 뺀다", () => {
    const doc = PacketFields.read('packet\n+8: "A"\n+16: "B"');
    expect(doc.rename(1, 'x"y').source).toBe('packet\n+8: "A"\n+16: "xy"');
    expect(doc.insertAfter(1, "C", 8).source).toBe('packet\n+8: "A"\n+16: "B"\n+16: "C"');
  });
});

describe("레지스터 필드", () => {
  const SOURCE = "{reg: [{name: 'EN', bits: 1, attr: 'RW'}, {bits: 3}, {name: 'MODE', bits: 4}], config: {bits: 8, hspace: 640}}";

  it("이름 없는 필드는 예약 비트다", () => {
    const doc = RegisterFields.read(SOURCE);
    expect(doc?.fields.map((field) => [field.name, field.size, field.reserved])).toEqual([["EN", 1, false], ["", 3, true], ["MODE", 4, false]]);
    expect(RegisterFields.read("{signal: []}")).toBeNull();
  });

  it("고치면 한 필드 한 줄로 다시 쓰고, 다른 속성과 설정은 지킨다. 적어 둔 전체 비트 수는 새 합으로", () => {
    const edit = RegisterFields.read(SOURCE)!.resize(2, 6);
    expect(edit.source).toBe("{reg: [\n  {name: 'EN', bits: 1, attr: 'RW'},\n  {bits: 3},\n  {name: 'MODE', bits: 6},\n], config: {bits: 10, hspace: 640}}");
  });

  it("예약으로 바꾸면 이름을 빼고, 되돌리면 이름을 준다. 옮기면 속성이 따라간다", () => {
    const doc = RegisterFields.read(SOURCE)!;
    expect(RegisterFields.read(doc.setReserved(0, true, "New").source)?.fields[0]).toMatchObject({ reserved: true, name: "" });
    expect(RegisterFields.read(doc.setReserved(1, false, "New").source)?.fields[1]).toMatchObject({ reserved: false, name: "New" });
    const moved = RegisterFields.read(doc.move(0, 1)!.source)!;
    expect(moved.fields.map((field) => field.name)).toEqual(["", "EN", "MODE"]);
    expect(doc.move(0, 1)!.source).toContain("{name: 'EN', bits: 1, attr: 'RW'}");
  });
});
