/** 샘플 노트의 캔버스: 센서 노드 구성도. MCP 의 data-canvas 형식으로 쓰고 author.spec.ts 가 edit_note 로 넣는다 */
export interface CanvasLabels {
  readonly mcu: string;
  readonly sensor: string;
  readonly radio: string;
  readonly battery: string;
  readonly flash: string;
}

export function sampleCanvas(caption: string, labels: CanvasLabels): string {
  const part = (id: keyof CanvasLabels, x: number, y: number, color: string) => ({ type: "rect", id, x, y, w: 180, h: 80, label: labels[id], color, rounded: true });
  // MCU 쪽 끝은 옆면의 위(0.3)·아래(0.7)로 나눠 선이 겹치지 않게 한다
  const link = (from: keyof CanvasLabels, to: keyof CanvasLabels, at: number, label: string, color: string) => ({
    type: "arrow",
    from: from === "mcu" ? { id: from, side: "right", at } : { id: from, side: "right" },
    to: to === "mcu" ? { id: to, side: "left", at } : { id: to, side: "left" },
    kind: "elbow",
    label,
    color,
  });
  const marks = [
    { ...part("mcu", 330, 120, "blue"), h: 120, rounded: false },
    part("sensor", 40, 40, "green"),
    part("battery", 40, 240, "orange"),
    part("radio", 620, 40, "purple"),
    part("flash", 620, 240, "gray"),
    link("sensor", "mcu", 0.3, "I²C", "green"),
    link("battery", "mcu", 0.7, "3.7 V", "orange"),
    link("mcu", "radio", 0.3, "UART", "purple"),
    link("mcu", "flash", 0.7, "SPI", "gray"),
  ];
  return `<figure data-canvas="840x360" data-marks='${JSON.stringify(marks).replace(/'/g, "&#39;")}'><figcaption>${caption}</figcaption></figure>`;
}
