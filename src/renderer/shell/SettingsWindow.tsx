import { useEffect, useMemo, useState } from "react";
import { BODY_FONT_SIZES, SPACING_STEPS, type SpacingStep, type ThemeChoice } from "@shared/app-settings.js";
import { compareText } from "@shared/i18n/index.js";
import { reportError } from "./notice-store.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { followSettingsChanges, useSettingsStore } from "./settings-store.js";
import { SettingsRow } from "./SettingsRow.js";
import { McpSection } from "./McpSection.js";
import { AboutSection } from "./AboutSection.js";
import { HelpSection } from "./HelpSection.js";
import { SETTINGS_SECTIONS, isSettingsSection, type SettingsSection } from "@shared/ipc/contract.js";
import { revealLabel } from "../ui/platform.js";
import { LANGUAGE_OPTIONS, changeLanguage } from "./language.js";
import { shellText } from "./messages/index.js";
import { followUpdateState } from "./update-store.js";

/** 분류 이름의 메시지 항목 */
const SECTION_NAMES = {
  general: "generalSection",
  appearance: "appearanceSection",
  mcp: "mcpSection",
  help: "helpSection",
  about: "aboutSection",
} as const satisfies Record<SettingsSection, string>;

/** 설정 > MCP 의 [자세히] 가 여는 사이트 기능 페이지 */
const MCP_HELP_PAGE = "mcp-connect";

/** 창을 열 때 보일 분류. 노트 창의 F1·? 단추는 주소에 section=help 를 붙여 연다 */
function initialSection(): SettingsSection {
  const requested = new URLSearchParams(window.location.search).get("section");
  return isSettingsSection(requested) ? requested : "general";
}

const THEMES: readonly (readonly [ThemeChoice, "themeSystem" | "themeLight" | "themeDark"])[] = [
  ["system", "themeSystem"],
  ["light", "themeLight"],
  ["dark", "themeDark"],
];

const SIZES: readonly SelectOption<number>[] = BODY_FONT_SIZES.map((size) => ({ value: size, label: String(size) }));

const SPACING_LABELS = { extraNarrow: "spacingExtraNarrow", narrow: "spacingNarrow", normal: "spacingNormal", wide: "spacingWide", extraWide: "spacingExtraWide" } as const satisfies Record<SpacingStep, string>;

interface LocalFontData {
  readonly family: string;
}

/** 이 PC 에 설치된 글꼴 이름. 읽을 수 없으면 빈 목록. */
async function installedFamilies(): Promise<readonly string[]> {
  const query = (window as unknown as { queryLocalFonts?: () => Promise<readonly LocalFontData[]> }).queryLocalFonts;
  if (query === undefined) return [];
  try {
    const families = new Set((await query()).map((font) => font.family));
    return [...families].sort(compareText);
  } catch {
    return [];
  }
}

function GeneralSection() {
  const text = shellText();
  const [root, setRoot] = useState("");
  const confirmSingle = useSettingsStore((state) => state.app.confirmSingleDelete);
  // 노트 창이 Vault 를 바꾸면 설정이 바뀌었다는 알림으로 다시 읽는다
  const vaultPath = useSettingsStore((state) => state.app.vaultPath);
  useEffect(() => {
    void window.devnote.vault.info().then((info) => setRoot(info.root));
  }, [vaultPath]);

  // 편집 중인 노트가 노트 창에 있으니 저장을 거쳐 바꾸는 일은 노트 창에 맡긴다(note-window-requests)
  const switchVault = async (): Promise<void> => {
    try {
      const folder = await window.devnote.app.pickVaultFolder();
      if (folder !== null) await window.devnote.app.askNoteWindow({ kind: "switchVault", folder });
    } catch (cause) {
      reportError(text.couldNotOpenVault, cause);
    }
  };

  return (
    <>
      {/* 이름 아래 경로 전체, 그 아래 단추. 경로가 길어도 단추를 밀어내지 않고 줄을 바꾼다 */}
      <div className="settings-item stacked">
        <div className="settings-item-text">
          <div className="settings-item-name" title={text.vaultLocationHint}>
            {text.vaultLocation}
          </div>
          <div className="settings-item-path" title={root}>
            {root}
          </div>
        </div>
        <div className="settings-item-control">
          <button type="button" className="settings-button" onClick={() => void window.devnote.app.revealVault()}>
            {revealLabel()}
          </button>
          <button type="button" className="settings-button" onClick={() => void switchVault()}>
            {text.openAnotherVault}
          </button>
        </div>
      </div>
      <SettingsRow name={text.confirmSingleDelete} description={text.confirmSingleDeleteDescription}>
        <button
          type="button"
          role="switch"
          aria-checked={confirmSingle}
          aria-label={text.confirmSingleDelete}
          className={confirmSingle ? "settings-switch on" : "settings-switch"}
          onClick={() => void useSettingsStore.getState().updateApp({ confirmSingleDelete: !confirmSingle })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
      <SettingsRow name={text.language} description={text.languageDescription}>
        <SelectMenu
          triggerClassName="settings-select"
          label={text.language}
          value={window.devnote.app.locale}
          options={LANGUAGE_OPTIONS}
          onChange={(locale) => void changeLanguage(locale)}
          width={160}
        />
      </SettingsRow>
    </>
  );
}

function AppearanceSection() {
  const text = shellText();
  const app = useSettingsStore((state) => state.app);
  const appearance = useSettingsStore((state) => state.appearance);
  const { updateApp, updateAppearance } = useSettingsStore.getState();
  const [families, setFamilies] = useState<readonly string[]>([]);

  useEffect(() => {
    void installedFamilies().then(setFamilies);
  }, []);

  const themes = THEMES.map(([value, message]): SelectOption<ThemeChoice> => ({ value, label: text[message] }));
  const spacings = SPACING_STEPS.map((step): SelectOption<SpacingStep> => ({ value: step, label: text[SPACING_LABELS[step]] }));
  const fonts = useMemo<readonly SelectOption<string | null>[]>(
    () => [
      { value: null, label: shellText().defaultBodyFont, fontFamily: "var(--font-body)" },
      ...families.map((family) => ({ value: family, label: family, fontFamily: `"${family}"` })),
    ],
    [families],
  );

  return (
    <>
      <SettingsRow name={text.theme} description={text.themeDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.theme} value={app.theme} options={themes} onChange={(theme) => void updateApp({ theme })} width={160} />
      </SettingsRow>
      <SettingsRow name={text.bodyFont} description={text.bodyFontDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.bodyFont} value={appearance.bodyFont} options={fonts} onChange={(bodyFont) => void updateAppearance({ bodyFont })} searchable width={220} />
      </SettingsRow>
      <SettingsRow name={text.fontSize} description={text.fontSizeDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.fontSize} value={appearance.bodyFontSize} options={SIZES} onChange={(bodyFontSize) => void updateAppearance({ bodyFontSize })} width={90} />
      </SettingsRow>
      <SettingsRow name={text.lineSpacing} description={text.lineSpacingDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.lineSpacing} value={appearance.lineSpacing} options={spacings} onChange={(lineSpacing) => void updateAppearance({ lineSpacing })} width={120} />
      </SettingsRow>
      <SettingsRow name={text.headingSpacing} description={text.headingSpacingDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.headingSpacing} value={appearance.headingSpacing} options={spacings} onChange={(headingSpacing) => void updateAppearance({ headingSpacing })} width={120} />
      </SettingsRow>
    </>
  );
}

/** 설정 창(별도 창). 위에 제목 막대, 왼쪽에 분류, 오른쪽에 그 분류의 항목. Esc 로 닫는다 */
export function SettingsWindow() {
  const text = shellText();
  const [section, setSection] = useState<SettingsSection>(initialSection);
  // 사용법에서 처음 열 기능 페이지. 분류 단추·F1 로 열면 첫 페이지다
  const [helpPage, setHelpPage] = useState<string | null>(null);
  const showSection = (next: SettingsSection): void => {
    setHelpPage(null);
    setSection(next);
  };
  const [vaultName, setVaultName] = useState("");
  const vaultPath = useSettingsStore((state) => state.app.vaultPath);

  useEffect(() => {
    void window.devnote.vault.info().then((info) => setVaultName(lastPathSegment(info.root)));
  }, [vaultPath]);

  const windowTitle = vaultName === "" ? text.settings : text.settingsWindowTitle(vaultName);
  useEffect(() => {
    document.title = windowTitle;
  }, [windowTitle]);

  useEffect(() => {
    void useSettingsStore.getState().load();
    const stopFollowing = followSettingsChanges();
    const stopUpdates = followUpdateState();
    const stopSectionRequests = window.devnote.app.onShowSettingsSection(showSection);
    const onKey = (event: KeyboardEvent): void => {
      // 열린 고르기 목록이 먼저 Esc 를 받는다
      if (event.key === "Escape" && !event.defaultPrevented) window.close();
      else if (event.key === "F1") {
        event.preventDefault();
        showSection("help");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stopFollowing();
      stopUpdates();
      stopSectionRequests();
      window.removeEventListener("keydown", onKey);
    };
  }, []);


  return (
    <div className="settings-window" aria-label={text.settings}>
      <header className="top-bar settings-title-bar">
        <span className="settings-window-title">{windowTitle}</span>
      </header>
      <div className="settings-body">
        <nav className="settings-nav" aria-label={text.settingsSections}>
          {SETTINGS_SECTIONS.map((id) => (
            <button key={id} type="button" aria-current={id === section ? "page" : undefined} onClick={() => showSection(id)}>
              {text[SECTION_NAMES[id]]}
            </button>
          ))}
        </nav>
        {/* 사용법은 사이트 페이지가 칸을 꽉 채운다. 제목은 사이트 페이지가 갖는다 */}
        {section === "help" ? (
          <main className="settings-content help">
            <HelpSection key={helpPage ?? ""} page={helpPage} />
          </main>
        ) : (
          <main className="settings-content">
            <h3>{text[SECTION_NAMES[section]]}</h3>
            {section === "general" ? <GeneralSection /> : section === "appearance" ? <AppearanceSection /> : section === "mcp" ? (
              <McpSection
                onShowHelp={() => {
                  setHelpPage(MCP_HELP_PAGE);
                  setSection("help");
                }}
              />
            ) : <AboutSection />}
          </main>
        )}
      </div>
    </div>
  );
}

function lastPathSegment(path: string): string {
  const segments = path.split(/[\\/]/).filter((segment) => segment !== "");
  return segments[segments.length - 1] ?? path;
}
