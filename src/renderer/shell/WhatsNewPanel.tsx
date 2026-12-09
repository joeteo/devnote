import { X } from "lucide-react";
import { RELEASES_URL } from "@shared/app-links.js";
import type { InlineRun, VersionNotes } from "@shared/release-notes.js";
import { shellText } from "./messages/index.js";
import { useWhatsNewStore } from "./whats-new-store.js";

function Inline({ runs }: { readonly runs: readonly InlineRun[] }) {
  return (
    <>
      {runs.map((run, index) =>
        run.style === "bold" ? <strong key={index}>{run.text}</strong> : run.style === "code" ? <code key={index}>{run.text}</code> : <span key={index}>{run.text}</span>,
      )}
    </>
  );
}

/** 제목 끝 마침표는 목록에서 빼고 보인다 */
const headline = (title: string): string => title.replace(/\.$/, "");

/** 오른쪽 패널의 새 기능 안내. 목차 자리에 지금 버전의 노트를 보이고, 지난 판은 GitHub 릴리스 목록으로 넘긴다 */
export function WhatsNewPanel({ release }: { readonly release: VersionNotes }) {
  const text = shellText();
  const { version, notes } = release;
  return (
    <aside className="side-panel whats-new" aria-label={text.whatsNew}>
      <div className="side-panel-header">
        <span className="side-panel-title">{text.whatsNew}</span>
        <button type="button" className="icon-button" aria-label={text.close} title={text.close} onClick={() => useWhatsNewStore.getState().hide()}>
          <X size={15} aria-hidden />
        </button>
      </div>
      <section className="whats-new-body" aria-label={text.whatsNewVersion(version)}>
        <h2 className="whats-new-version-name">{text.whatsNewVersion(version)}</h2>
        <ul className="whats-new-highlights">
          {notes.highlights.map((highlight, index) => (
            <li key={index}>
              <div className="whats-new-title">{headline(highlight.title)}</div>
              {highlight.body.length > 0 && (
                <p className="whats-new-text">
                  <Inline runs={highlight.body} />
                </p>
              )}
            </li>
          ))}
        </ul>
        {notes.fixes.length > 0 && (
          <>
            <h3 className="whats-new-fixes-name">{text.smallerFixes}</h3>
            <ul className="whats-new-fixes">
              {notes.fixes.map((fix, index) => (
                <li key={index}>
                  <Inline runs={fix} />
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="whats-new-link" onClick={() => void window.devnote.app.openExternal(RELEASES_URL)}>
          {text.allChangesOnGitHub}
        </button>
      </section>
    </aside>
  );
}
