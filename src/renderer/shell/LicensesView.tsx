import { ArrowLeft, ChevronDown, ChevronRight, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { LicenseBundle } from "@shared/third-party-notices.js";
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
  const [bundle, setBundle] = useState<LicenseBundle | null | undefined>(undefined);
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    void window.devnote.app.licenses().then(setBundle, (cause: unknown) => {
      reportError("라이선스를 읽지 못했습니다", cause);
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
        정보
      </button>
      <h3>라이선스</h3>
      {bundle === null && <p className="licenses-empty">라이선스 고지는 빌드한 앱에서 볼 수 있습니다.</p>}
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
              함께 쓴 오픈소스 <span className="licenses-count">{bundle.thirdParty.entries.length}</span>
            </h4>
            <label className="licenses-search">
              <Search size={13} aria-hidden />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="이름이나 라이선스로 찾기" aria-label="오픈소스 찾기" />
            </label>
          </div>
          <ul className="licenses-list">
            {rows.map((row) => (
              <LicenseRow key={row.key} row={row} expanded={openKey === row.key} onToggle={() => toggle(row.key)} />
            ))}
            {rows.length === 0 && <li className="licenses-empty">찾는 오픈소스가 없습니다.</li>}
          </ul>
        </>
      )}
    </>
  );
}
