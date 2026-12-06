import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { imageEditorText } from "./messages/index.js";

interface ColorSpectrumProps {
  readonly label: string;
  readonly value: string | null;
  /** 끌기를 마치면 한 번 부른다(끄는 동안은 미리보기만) */
  readonly onPick: (color: string) => void;
}

interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

function hexToHsv(hex: string): Hsv {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : delta / max, v: max };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number): string => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** 다른 색: 채도·밝기 사각형과 색상 막대. 코드는 보이지 않는다 */
export function ColorSpectrum({ label, value, onPick }: ColorSpectrumProps) {
  const text = imageEditorText();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value !== null && HEX.test(value) ? value : "#f03e3e"));
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;
  useEffect(() => {
    if (value !== null && HEX.test(value) && value.toLowerCase() !== hsvToHex(hsvRef.current)) setHsv(hexToHsv(value));
  }, [value]);

  const drag = (update: (x: number, y: number) => Hsv) => (event: ReactPointerEvent<HTMLDivElement>) => {
    const area = event.currentTarget;
    area.setPointerCapture(event.pointerId);
    const move = (x: number, y: number): void => {
      const box = area.getBoundingClientRect();
      setHsv(update(clamp((x - box.left) / box.width), clamp((y - box.top) / box.height)));
    };
    move(event.clientX, event.clientY);
    const onMove = (next: PointerEvent): void => move(next.clientX, next.clientY);
    const onUp = (): void => {
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerup", onUp);
      onPick(hsvToHex(hsvRef.current));
    };
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerup", onUp);
  };

  return (
    <div className="image-spectrum">
      <div
        className="image-spectrum-sv"
        role="slider"
        aria-label={text.saturationBrightness(label)}
        aria-valuenow={Math.round(hsv.s * 100)}
        style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
        onPointerDown={drag((x, y) => ({ ...hsvRef.current, s: x, v: 1 - y }))}
      >
        <span className="image-spectrum-thumb" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hsvToHex(hsv) }} />
      </div>
      <div className="image-spectrum-hue" role="slider" aria-label={text.hue(label)} aria-valuenow={Math.round(hsv.h)} onPointerDown={drag((x) => ({ ...hsvRef.current, h: Math.min(359.9, x * 360) }))}>
        <span className="image-spectrum-thumb" style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
    </div>
  );
}
