/**
 * 패킷·레지스터 그림의 필드 목록(설계서 9.5절). 필드 고치기 창이 이 틀로 코드를 고친다.
 * 범위 번호(패킷)와 비트 자리(레지스터)는 앱이 다시 매긴다. 고친 결과는 늘 새 코드 전체다.
 */

export interface DiagramField {
  readonly name: string;
  /** 칸 수. 패킷은 적은 단위(비트·바이트) 그대로, 레지스터는 비트 */
  readonly size: number;
  /** 예약 비트(레지스터만). 이름 없이 회색 칸으로 그린다 */
  readonly reserved: boolean;
}

/** 목록이 바뀐 모양. 줄을 그대로 둘지·넣을지·뺄지를 코드 쓰는 쪽에 알린다 */
export type FieldListChange = { readonly kind: "same" } | { readonly kind: "insert"; readonly at: number } | { readonly kind: "remove"; readonly at: number };

export interface FieldEdit {
  readonly source: string;
  /** 고친 뒤 고른 채로 둘 필드. 지워서 남은 것이 없으면 null */
  readonly selected: number | null;
}

export abstract class FieldDocument<Field extends DiagramField = DiagramField> {
  /** 예약 비트를 둘 수 있는가(레지스터) */
  abstract readonly reservable: boolean;

  constructor(readonly fields: readonly Field[]) {}

  /** 바뀐 목록으로 코드를 다시 쓴다 */
  protected abstract write(fields: readonly Field[], change: FieldListChange): string;

  /** 새 필드. size 는 바로 앞 필드와 같게 */
  protected abstract created(name: string, size: number): Field;

  protected abstract changed(field: Field, patch: Partial<DiagramField>): Field;

  private replaced(index: number, patch: Partial<DiagramField>): FieldEdit {
    const fields = this.fields.map((field, at) => (at === index ? this.changed(field, patch) : field));
    return { source: this.write(fields, { kind: "same" }), selected: index };
  }

  rename(index: number, name: string): FieldEdit {
    return this.replaced(index, { name: name.replace(/["\n]/g, "").trim() });
  }

  resize(index: number, size: number): FieldEdit {
    return this.replaced(index, { size: Math.max(1, Math.round(size)) });
  }

  setReserved(index: number, reserved: boolean, nameWhenUsed: string): FieldEdit {
    const field = this.fields[index];
    return this.replaced(index, reserved ? { reserved: true, name: "" } : { reserved: false, name: field?.name === "" ? nameWhenUsed : (field?.name ?? nameWhenUsed) });
  }

  /** 앞(-1)이나 뒤(1) 필드와 자리를 바꾼다. 끝이면 그대로 */
  move(index: number, delta: -1 | 1): FieldEdit | null {
    const other = index + delta;
    const field = this.fields[index];
    const neighbor = this.fields[other];
    if (field === undefined || neighbor === undefined) return null;
    const fields = [...this.fields];
    fields[index] = neighbor;
    fields[other] = field;
    return { source: this.write(fields, { kind: "same" }), selected: other };
  }

  /** index 뒤에 새 필드. index 가 -1 이면 맨 앞 */
  insertAfter(index: number, name: string, defaultSize: number): FieldEdit {
    const at = index + 1;
    const fields = [...this.fields];
    fields.splice(at, 0, this.created(name, this.fields[index]?.size ?? defaultSize));
    return { source: this.write(fields, { kind: "insert", at }), selected: at };
  }

  remove(index: number): FieldEdit {
    const fields = this.fields.filter((_field, at) => at !== index);
    return { source: this.write(fields, { kind: "remove", at: index }), selected: fields.length === 0 ? null : Math.min(index, fields.length - 1) };
  }
}
