import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BODY_FONT_SIZES, type ThemeChoice } from "@shared/app-settings.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { reportError } from "./notice-store.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { useSettingsStore } from "./settings-store.js";
import { SettingsRow } from "./SettingsRow.js";
import { McpSection } from "./McpSection.js";
import { AboutSection } from "./AboutSection.js";

/** 설정 분류 */
type Section = "general" | "appearance" | "mcp" | "about";

const SECTIONS: readonly (readonly [Section, string])[] = [
  ["general", "일반"],
  ["appearance", "모양"],
  ["mcp", "MCP"],
  ["about", "정보"],
];

const THEMES: readonly SelectOption<ThemeChoice>[] = [
  { value: "system", label: "시스템 설정" },
  { value: "light", label: "라이트" },
  { value: "dark", label: "다크" },
];

const SIZES: readonly SelectOption<number>[] = BODY_FONT_SIZES.map((size) => ({ value: size, label: String(size) }));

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

function GeneralSection() {
  const [root, setRoot] = useState("");
  const confirmSingle = useSettingsStore((state) => state.app.confirmSingleDelete);
  useEffect(() => {
    void window.devnote.vault.info().then((info) => setRoot(info.root));
  }, []);

  const switchVault = async (): Promise<void> => {
    try {
      const folder = await window.devnote.app.pickVaultFolder();
      if (folder === null) return;
      // 열린 노트의 저장할 것을 먼저 흘려보낸다
      if (!(await prepareAllToClose())) return;
      await window.devnote.app.switchVault(folder);
    } catch (cause) {
      reportError("Vault를 열지 못했습니다", cause);
    }
  };

  return (
    <>
      {/* 이름 아래 경로 전체, 그 아래 단추. 경로가 길어도 단추를 밀어내지 않고 줄을 바꾼다 */}
      <div className="settings-item stacked">
        <div className="settings-item-text">
          <div className="settings-item-name" title="노트와 이미지가 저장되는 폴더입니다">
            Vault 위치
          </div>
          <div className="settings-item-path" title={root}>
            {root}
          </div>
        </div>
        <div className="settings-item-control">
          <button type="button" className="settings-button" onClick={() => void window.devnote.app.revealVault()}>
            탐색기에서 보기
          </button>
          <button type="button" className="settings-button" onClick={() => void switchVault()}>
            다른 Vault 열기…
          </button>
        </div>
      </div>
      <SettingsRow name="노트 하나를 지울 때도 묻기" description="여러 항목이나 노트가 든 폴더를 지울 때는 항상 묻습니다. 지운 것은 휴지통에서 30일 동안 되살릴 수 있습니다.">
        <button
          type="button"
          role="switch"
          aria-checked={confirmSingle}
          aria-label="노트 하나를 지울 때도 묻기"
          className={confirmSingle ? "settings-switch on" : "settings-switch"}
          onClick={() => void useSettingsStore.getState().updateApp({ confirmSingleDelete: !confirmSingle })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
    </>
  );
}

function AppearanceSection() {
  const app = useSettingsStore((state) => state.app);
  const appearance = useSettingsStore((state) => state.appearance);
  const { updateApp, updateAppearance } = useSettingsStore.getState();
  const [families, setFamilies] = useState<readonly string[]>([]);

  useEffect(() => {
    void installedFamilies().then(setFamilies);
  }, []);

  const fonts = useMemo<readonly SelectOption<string | null>[]>(
    () => [
      { value: null, label: "Pretendard (기본)", fontFamily: "var(--font-body)" },
      { value: "Noto Serif KR", label: "Noto Serif KR", fontFamily: '"Noto Serif KR"' },
      ...families.filter((family) => family !== "Noto Serif KR").map((family) => ({ value: family, label: family, fontFamily: `"${family}"` })),
    ],
    [families],
  );

  return (
    <>
      <SettingsRow name="테마" description="앱 전체의 밝기입니다. 이 PC에만 적용됩니다.">
        <SelectMenu triggerClassName="settings-select" label="테마" value={app.theme} options={THEMES} onChange={(theme) => void updateApp({ theme })} width={160} />
      </SettingsRow>
      <SettingsRow name="본문 글꼴" description="노트 본문과 제목에 씁니다. 그 글꼴이 없는 PC에서는 Pretendard로 보입니다.">
        <SelectMenu triggerClassName="settings-select" label="본문 글꼴" value={appearance.bodyFont} options={fonts} onChange={(bodyFont) => void updateAppearance({ bodyFont })} searchable width={220} />
      </SettingsRow>
      <SettingsRow name="본문 글자 크기" description="제목 1·2·3도 같은 비율로 바뀝니다.">
        <SelectMenu triggerClassName="settings-select" label="본문 글자 크기" value={appearance.bodyFontSize} options={SIZES} onChange={(bodyFontSize) => void updateAppearance({ bodyFontSize })} width={90} />
      </SettingsRow>
    </>
  );
}

/** 설정 창. 왼쪽에 분류, 오른쪽에 그 분류의 항목. */
export function SettingsDialog({ onClose }: { readonly onClose: () => void }) {
  const [section, setSection] = useState<Section>("general");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = SECTIONS.find(([id]) => id === section)?.[1] ?? "";

  return (
    <div className="settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="settings-dialog" role="dialog" aria-label="설정" tabIndex={-1}>
        <header className="settings-header">
          <h2>설정</h2>
          <button type="button" className="settings-close" aria-label="닫기" title="닫기 (Esc)" onClick={onClose}>
            <X size={15} aria-hidden />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav" aria-label="설정 분류">
            {SECTIONS.map(([id, name]) => (
              <button key={id} type="button" aria-current={id === section ? "page" : undefined} onClick={() => setSection(id)}>
                {name}
              </button>
            ))}
          </nav>
          <main className="settings-content">
            <h3>{title}</h3>
            {section === "general" ? <GeneralSection /> : section === "appearance" ? <AppearanceSection /> : section === "mcp" ? <McpSection /> : <AboutSection />}
          </main>
        </div>
      </div>
    </div>
  );
}
