import { ArrowLeft, ChevronDown, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { LicenseBundle } from "@shared/third-party-notices.js";
import { shellText } from "./messages/index.js";
import { reportError } from "./notice-store.js";

interface Row {
  readonly key: string;
  readonly name: string;
  readonly version?: string;
  readonly license: string;
  readonly text: string;
}

function LicenseRow({ row, expanded, onToggle }: { readonly row: Row; readonly expanded: boolean; readonly onToggle: () => void }) {
  return (
    <li>
      <button type="button" className="licenses-row" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
        <span className="licenses-name">{row.name}</span>
        {row.version !== undefined && <span className="licenses-version">{row.version}</span>}
        <span className="licenses-kind">{row.license}</span>
      </button>
      {expanded && <pre className="licenses-text">{row.text}</pre>}
    </li>
  );
}

/** 설정 "정보" 의 하위 화면: DevNote 와 함께 쓴 오픈소스의 라이선스. 줄을 누르면 전문이 펼쳐진다 */
export function LicensesView({ onBack }: { readonly onBack: () => void }) {
  const text = shellText();
  const [bundle, setBundle] = useState<LicenseBundle | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    void window.devnote.app.licenses().then(setBundle, (cause: unknown) => {
      reportError(shellText().couldNotReadLicenses, cause);
      setBundle(null);
    });
    // Esc 는 설정 창을 닫기 전에 정보로 돌아간다
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onBack();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onBack]);

  const rows = useMemo<readonly Row[]>(() => {
    if (bundle === null || bundle === undefined) return [];
    const words = query.trim().toLowerCase();
    return bundle.thirdParty.entries
      .filter((entry) => words === "" || entry.name.toLowerCase().includes(words) || entry.license.toLowerCase().includes(words))
      .map((entry) => ({
        key: `${entry.name}@${entry.version ?? ""}`,
        name: entry.name,
        ...(entry.version === undefined ? {} : { version: entry.version }),
        license: entry.license,
        text: bundle.thirdParty.texts[entry.text] ?? "",
      }));
  }, [bundle, query]);

  const toggle = (key: string): void => setOpenKey((current) => (current === key ? null : key));

  return (
    <>
      <button type="button" className="settings-back" onClick={onBack}>
        <ArrowLeft size={14} aria-hidden />
        {text.aboutSection}
      </button>
      <h3>{text.licenses}</h3>
      {bundle === null && <p className="licenses-empty">{text.licensesOnlyInBuild}</p>}
      {bundle !== null && bundle !== undefined && (
        <>
          <ul className="licenses-list">
            <LicenseRow
              row={{ key: "devnote", name: "DevNote", license: "MIT", text: bundle.app.trim() }}
              expanded={openKey === "devnote"}
              onToggle={() => toggle("devnote")}
            />
          </ul>
          <div className="licenses-list-head">
            <h4>
              {text.openSourceSoftware} <span className="licenses-count">{bundle.thirdParty.entries.length}</span>
            </h4>
            <label className="licenses-search">
              <Search size={13} aria-hidden />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.searchLicensesPlaceholder} aria-label={text.searchOpenSource} />
            </label>
          </div>
          <ul className="licenses-list">
            {rows.map((row) => (
              <LicenseRow key={row.key} row={row} expanded={openKey === row.key} onToggle={() => toggle(row.key)} />
            ))}
            {rows.length === 0 && <li className="licenses-empty">{text.noMatchingOpenSource}</li>}
          </ul>
        </>
      )}
    </>
  );
}
