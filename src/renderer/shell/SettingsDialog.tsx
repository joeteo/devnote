import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BODY_FONT_SIZES, SPACING_STEPS, type SpacingStep, type ThemeChoice } from "@shared/app-settings.js";
import { compareText } from "@shared/i18n/index.js";
import { prepareAllToClose } from "../editor/pending-saves.js";
import { reportError } from "./notice-store.js";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu.js";
import { useSettingsStore } from "./settings-store.js";
import { SettingsRow } from "./SettingsRow.js";
import { McpSection } from "./McpSection.js";
import { marginChoices } from "../export/margin-choices.js";
import { AboutSection } from "./AboutSection.js";
import { revealLabel } from "../ui/platform.js";
import { LANGUAGE_OPTIONS, changeLanguage } from "./language.js";
import { shellText } from "./messages/index.js";
import { useDialogDrag } from "../ui/use-dialog-drag.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 설정 분류 */
type Section = "general" | "appearance" | "view" | "mcp" | "about";

/** 분류와 그 이름의 메시지 항목. 이 순서로 보인다 */
const SECTIONS: readonly (readonly [Section, "generalSection" | "appearanceSection" | "viewSection" | "mcpSection" | "aboutSection"])[] = [
  ["general", "generalSection"],
  ["appearance", "appearanceSection"],
  ["view", "viewSection"],
  ["mcp", "mcpSection"],
  ["about", "aboutSection"],
];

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

/** 보기. 이 PC 의 앱 설정이다(AppSettings.pageView·pdfMargin) */
function ViewSection() {
  const text = shellText();
  const pageView = useSettingsStore((state) => state.app.pageView);
  const pdfMargin = useSettingsStore((state) => state.app.pdfMargin);
  const { updateApp } = useSettingsStore.getState();
  return (
    <>
      <SettingsRow name={text.pageView} description={text.pageViewDescription}>
        <button
          type="button"
          role="switch"
          aria-checked={pageView}
          aria-label={text.pageView}
          className={pageView ? "settings-switch on" : "settings-switch"}
          onClick={() => void updateApp({ pageView: !pageView })}
        >
          <span className="settings-switch-knob" />
        </button>
      </SettingsRow>
      <SettingsRow name={text.pageMargin} description={text.pageMarginDescription}>
        <SelectMenu triggerClassName="settings-select" label={text.pageMargin} value={pdfMargin} options={marginChoices()} onChange={(margin) => void updateApp({ pdfMargin: margin })} width={160} />
      </SettingsRow>
    </>
  );
}

/** 설정 창. 왼쪽에 분류, 오른쪽에 그 분류의 항목. */
export function SettingsDialog({ onClose }: { readonly onClose: () => void }) {
  useRestoreFocus();
  const text = shellText();
  const [section, setSection] = useState<Section>("general");
  const dialogRef = useRef<HTMLDivElement>(null);
  const { moved, dialogStyle, handleProps } = useDialogDrag(dialogRef);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const titleMessage = SECTIONS.find(([id]) => id === section)?.[1];
  const title = titleMessage === undefined ? "" : text[titleMessage];

  return (
    <div className={moved ? "settings-backdrop clear" : "settings-backdrop"} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="settings-dialog" style={dialogStyle} role="dialog" aria-label={text.settings} tabIndex={-1}>
        <header className="settings-header" {...handleProps}>
          <h2>{text.settings}</h2>
          <button type="button" className="settings-close" aria-label={text.close} title={text.closeWithEsc} onClick={onClose}>
            <X size={15} aria-hidden />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav" aria-label={text.settingsSections}>
            {SECTIONS.map(([id, message]) => (
              <button key={id} type="button" aria-current={id === section ? "page" : undefined} onClick={() => setSection(id)}>
                {text[message]}
              </button>
            ))}
          </nav>
          <main className="settings-content">
            <h3>{title}</h3>
            {section === "general" ? <GeneralSection /> : section === "appearance" ? <AppearanceSection /> : section === "view" ? <ViewSection /> : section === "mcp" ? <McpSection /> : <AboutSection onClose={onClose} />}
          </main>
        </div>
      </div>
    </div>
  );
}
