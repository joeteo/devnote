import { useState } from "react";
import { PALETTE_ROWS } from "@shared/scene/index.js";
import { ColorSpectrum } from "./ColorSpectrum.js";

interface ColorPickerProps {
  readonly label: string;
  /** null 은 없음 */
  readonly value: string | null;
  readonly onPick: (color: string | null) => void;
  readonly recent: readonly string[];
  /** 없음(투명)을 고를 수 있는가 */
  readonly allowNone?: boolean;
  /** 팔레트 대신 쓸 색 목록. 주면 그 안에서만 고른다(최근 색·다른 색 없음) */
  readonly colors?: readonly { readonly name: string; readonly hex: string }[];
}


/** 색 고르기: 팔레트 24색 · 최근 쓴 색 한 줄 · [없음] · [다른 색](색상판). 모든 색 옵션이 이 하나를 쓴다(설계서 5.3) */
export function ColorPicker({ label, value, onPick, recent, allowNone = false, colors }: ColorPickerProps) {
  const [custom, setCustom] = useState(false);
  const current = value?.toLowerCase() ?? null;
  const swatch = (hex: string, name: string) => (
    <button key={name + hex} type="button" role="radio" aria-checked={current === hex.toLowerCase()} aria-label={name} title={name} style={{ background: hex }} onClick={() => onPick(hex.toLowerCase())} />
  );
  const known = new Set((colors ?? PALETTE_ROWS.flat()).map((color) => color.hex.toLowerCase()));
  const extras = recent.filter((hex) => !known.has(hex)).slice(0, 8);

  return (
    <div className="image-color" role="radiogroup" aria-label={label}>
      <div className="image-palette">{(colors ?? PALETTE_ROWS.flat()).map((color) => swatch(color.hex, color.name))}</div>
      {/* 최근 색은 팔레트와 같은 8칸 격자에 한 줄 */}
      {colors === undefined && extras.length > 0 && <div className="image-palette image-palette-recent">{extras.map((hex) => swatch(hex, hex))}</div>}
      {colors === undefined && (
      <div className="image-palette-actions">
        {allowNone && (
          <button type="button" role="radio" aria-checked={current === null} aria-label={`${label} 없음`} className="image-color-none" onClick={() => onPick(null)}>
            <span aria-hidden />
            없음
          </button>
        )}
        <button type="button" className="image-color-more" aria-expanded={custom} onClick={() => setCustom((open) => !open)}>
          다른 색
        </button>
      </div>
      )}
      {custom && <ColorSpectrum label={label} value={value} onPick={onPick} />}
    </div>
  );
}
