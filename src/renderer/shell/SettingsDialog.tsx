import { Check, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BODY_FONT_SIZES, type ThemeChoice } from "@shared/app-settings.js";
import { useSettingsStore } from "./settings-store.js";

const THEMES: readonly (readonly [ThemeChoice, string])[] = [
  ["system", "시스템 설정"],
  ["light", "라이트"],
  ["dark", "다크"],
];

/** 앱에 든 글꼴. 맨 위에 둔다. */
const BUNDLED_FONTS: readonly (readonly [string | null, string])[] = [
  [null, "Pretendard (기본)"],
  ["Noto Serif KR", "Noto Serif KR"],
];

interface LocalFontData {
  readonly family: string;
}

/** 이 PC 에 설치된 글꼴 이름. 읽을 수 없으면 빈 목록. */
async function installedFamilies(): Promise<readonly string[]> {
  const query = (window as unknown as { queryLocalFonts?: () => Promise<readonly LocalFontData[]> }).queryLocalFonts;
  if (query === undefined) return [];
  try {
    const families = new Set((await query()).map((font) => font.family));
    return [...families].sort((a, b) => a.localeCompare(b, "ko"));
  } catch {
    return [];
  }
}

/** 설정 창. 테마와 본문 글꼴·크기. 이 PC 에서 보는 모습만 바꾸고 노트 파일은 건드리지 않는다. */
export function SettingsDialog({ onClose }: { readonly onClose: () => void }) {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  const [families, setFamilies] = useState<readonly string[] | null>(null);
  const [query, setQuery] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void installedFamilies().then(setFamilies);
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fonts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all: (readonly [string | null, string])[] = [...BUNDLED_FONTS, ...(families ?? []).filter((family) => !BUNDLED_FONTS.some(([name]) => name === family)).map((family) => [family, family] as const)];
    return needle === "" ? all : all.filter(([, label]) => label.toLowerCase().includes(needle));
  }, [families, query]);

  return (
    <div className="settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="settings-dialog" role="dialog" aria-label="설정" tabIndex={-1}>
        <header className="settings-header">
          <h2>설정</h2>
          <button type="button" className="settings-close" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}>
            <X size={16} aria-hidden />
          </button>
        </header>

        <section className="settings-row">
          <span className="settings-label">테마</span>
          <div className="settings-segmented" role="radiogroup" aria-label="테마">
            {THEMES.map(([theme, label]) => (
              <button key={theme} type="button" role="radio" aria-checked={settings.theme === theme} onClick={() => void update({ theme })}>
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-row">
          <span className="settings-label">본문 글자 크기</span>
          <div className="settings-segmented" role="radiogroup" aria-label="본문 글자 크기">
            {BODY_FONT_SIZES.map((size) => (
              <button key={size} type="button" role="radio" aria-checked={settings.bodyFontSize === size} onClick={() => void update({ bodyFontSize: size })}>
                {size}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-block">
          <span className="settings-label">본문 글꼴</span>
          <input
            className="settings-search"
            type="search"
            aria-label="글꼴 찾기"
            placeholder="글꼴 이름으로 찾기"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="settings-fonts" role="listbox" aria-label="본문 글꼴">
            {fonts.map(([family, label]) => {
              const selected = settings.bodyFont === family;
              return (
                <button
                  key={label}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  style={{ fontFamily: family === null ? "var(--font-body)" : `"${family}"` }}
                  onClick={() => void update({ bodyFont: family })}
                >
                  <span className="settings-check">{selected && <Check size={13} aria-hidden />}</span>
                  {label}
                </button>
              );
            })}
            {families === null && <p className="settings-empty">설치된 글꼴을 읽는 중입니다…</p>}
            {families !== null && fonts.length === 0 && <p className="settings-empty">맞는 글꼴이 없습니다.</p>}
          </div>
          <p className="settings-hint">이 PC에서 보는 모습만 바뀝니다. 노트 파일과 내보내기에는 기본 글꼴을 씁니다. 코드는 늘 D2Coding으로 보입니다.</p>
        </section>
      </div>
    </div>
  );
}
