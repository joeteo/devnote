import { describe, expect, it } from "vitest";
import { PacketFields } from "../../src/renderer/diagram/fields/packet-fields.js";
import { RegisterFields, registerFieldSpans } from "../../src/renderer/diagram/fields/register-fields.js";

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

  it("접근은 글이면 고치고 비우면 뺀다. 목록 같은 값은 고치지 않는다", () => {
    const doc = RegisterFields.read("{reg: [{name: 'EN', bits: 1, attr: 'RW'}, {name: 'X', bits: 1, attr: ['RW', 1]}, {name: 'Y', bits: 6}]}")!;
    expect(doc.access(0)).toEqual({ value: "RW", editable: true });
    expect(doc.access(1)).toEqual({ value: null, editable: false });
    expect(doc.access(2)).toEqual({ value: null, editable: true });
    expect(doc.setAccess(2, "W1C").source).toContain("{name: 'Y', bits: 6, attr: 'W1C'}");
    expect(doc.setAccess(0, null).source).toContain("{name: 'EN', bits: 1},");
  });

  it("끈 자리를 이름 없는 칸으로 떼어 고르고, 덮인 필드는 없애고 걸친 필드는 줄인다", () => {
    const doc = RegisterFields.read("{reg: [{name: 'EN', bits: 1}, {bits: 15}], config: {hspace: 480}}")!;
    expect(doc.width).toBe(16);
    const made = doc.createField(8, 15)!;
    expect(made.source).toBe("{reg: [\n  {name: 'EN', bits: 1},\n  {bits: 7},\n  {bits: 8},\n], config: {hspace: 480}}");
    expect(made.selected).toBe(2);
    expect(RegisterFields.read(made.source)!.rename(2, "DIV").source).toContain("{name: 'DIV', bits: 8},");
    const spread = RegisterFields.read("{reg: [{name: 'EN', bits: 1}, {bits: 7}, {name: 'DIV', bits: 8}]}")!;
    const over = spread.createField(6, 9)!;
    expect(RegisterFields.read(over.source)!.placed.map((placed) => [placed.field.name, placed.msb, placed.lsb])).toEqual([["EN", 0, 0], ["", 5, 1], ["", 9, 6], ["DIV", 15, 10]]);
    expect(over.selected).toBe(2);
    expect(RegisterFields.read(spread.createField(0, 3)!.source)!.placed.map((placed) => [placed.field.name, placed.msb, placed.lsb])).toEqual([["", 3, 0], ["", 7, 4], ["DIV", 15, 8]]);
  });

  it("비트 자리를 바꾸면 다른 필드 자리는 그대로이고, 겹치면 바꾸지 않는다. 지우면 그 자리가 고른 채 예약 비트가 되고 이름을 치면 돌아온다", () => {
    const doc = RegisterFields.read("{reg: [{name: 'EN', bits: 1, attr: 'RW'}, {bits: 7}, {name: 'DIV', bits: 8}]}")!;
    expect(doc.placed.map((placed) => [placed.field.name, placed.msb, placed.lsb])).toEqual([["EN", 0, 0], ["", 7, 1], ["DIV", 15, 8]]);
    expect(RegisterFields.read(doc.setRange(2, 11, 4)!.source)!.placed.map((placed) => [placed.field.name, placed.msb, placed.lsb])).toEqual([
      ["EN", 0, 0],
      ["", 3, 1],
      ["DIV", 11, 4],
      ["", 15, 12],
    ]);
    expect(doc.setRange(2, 8, 0)).toBeNull();
    const removed = doc.remove(0);
    expect(removed.selected).toBe(0);
    expect(removed.source).toBe("{reg: [\n  {bits: 1},\n  {bits: 7},\n  {name: 'DIV', bits: 8},\n]}");
    expect(RegisterFields.read(removed.source)!.rename(0, "EN").source).toContain("{name: 'EN', bits: 1},\n  {bits: 7},");
  });

  it("코드에서 필드마다 글 자리를 찾는다(글 안의 괄호·주석은 건너뛴다)", () => {
    const source = "{reg: [\n  {name: 'A}', bits: 1}, // {x}\n  {bits: 7, attr: ['R', {v: 1}]},\n], config: {bits: 8}}";
    expect(registerFieldSpans(source)!.map((span) => source.slice(span.start, span.end))).toEqual(["{name: 'A}', bits: 1}", "{bits: 7, attr: ['R', {v: 1}]}"]);
  });

  it("폭을 늘리면 맨 위가 예약 비트, 줄이면 폭 밖 필드는 없어지고 걸친 필드는 폭까지 준다", () => {
    const doc = RegisterFields.read("{reg: [{name: 'EN', bits: 1}, {bits: 7}]}")!;
    expect(doc.setWidth(32).source).toBe("{reg: [\n  {name: 'EN', bits: 1},\n  {bits: 31},\n]}");
    const wide = RegisterFields.read("{reg: [{name: 'LO', bits: 6}, {name: 'MID', bits: 4}, {bits: 6}, {name: 'HI', bits: 16}]}")!;
    expect(wide.setWidth(8).source).toBe("{reg: [\n  {name: 'LO', bits: 6},\n  {name: 'MID', bits: 2},\n]}");
  });
});
