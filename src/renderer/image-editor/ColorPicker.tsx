import { useState } from "react";
import { PALETTE_ROWS } from "@shared/scene/index.js";

interface ColorPickerProps {
  readonly label: string;
  /** null 은 없음 */
  readonly value: string | null;
  readonly onPick: (color: string | null) => void;
  readonly recent: readonly string[];
  /** 없음(투명)을 고를 수 있는가 */
  readonly allowNone?: boolean;
  /** 팔레트 대신 쓸 색 목록 */
  readonly colors?: readonly { readonly name: string; readonly hex: string }[];
}

const HEX = /^#[0-9a-f]{6}$/i;

/** 색 고르기: 팔레트 24색 · 최근 쓴 색 · 다른 색(색상판과 #코드). 모든 색 옵션이 이 하나를 쓴다(설계서 5.3) */
export function ColorPicker({ label, value, onPick, recent, allowNone = false, colors }: ColorPickerProps) {
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState(value ?? "#");
  const current = value?.toLowerCase() ?? null;
  const swatch = (hex: string, name: string) => (
    <button key={name + hex} type="button" role="radio" aria-checked={current === hex.toLowerCase()} aria-label={name} title={name} style={{ background: hex }} onClick={() => onPick(hex.toLowerCase())} />
  );
  const known = new Set((colors ?? PALETTE_ROWS.flat()).map((color) => color.hex.toLowerCase()));
  const extras = recent.filter((hex) => !known.has(hex)).slice(0, 8);

  return (
    <div className="image-color" role="radiogroup" aria-label={label}>
      <div className="image-palette">{(colors ?? PALETTE_ROWS.flat()).map((color) => swatch(color.hex, color.name))}</div>
      {colors === undefined && (
        <div className="image-palette-extra">
          {allowNone && (
            <button type="button" role="radio" aria-checked={current === null} aria-label={`${label} 없음`} title="없음" className="none" onClick={() => onPick(null)} />
          )}
          {extras.map((hex) => swatch(hex, hex))}
          <button type="button" className="image-color-more" aria-expanded={custom} onClick={() => setCustom((open) => !open)}>
            다른 색
          </button>
        </div>
      )}
      {colors === undefined && custom && (
        <div className="image-color-custom">
          <input type="color" aria-label={`${label} 색상판`} value={current !== null && HEX.test(current) ? current : "#f03e3e"} onChange={(event) => onPick(event.target.value.toLowerCase())} />
          <input
            type="text"
            aria-label={`${label} 색 코드`}
            spellCheck={false}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (HEX.test(event.target.value)) onPick(event.target.value.toLowerCase());
            }}
          />
        </div>
      )}
    </div>
  );
}
