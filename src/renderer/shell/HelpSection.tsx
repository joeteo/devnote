import { useEffect, useState } from "react";
import { helpPageUrl } from "@shared/app-links.js";
import { shellText } from "./messages/index.js";

/** 사이트 스크립트는 돌되 앱(preload)에는 닿지 못한다. 새 창 링크는 main 이 기본 브라우저로 넘긴다 */
const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

/**
 * 설정 > 사용법. 소개 사이트의 기능 페이지를 앱 안 모드(?app)로 띄운다. page 는 처음 열 기능 페이지(없으면 첫 페이지).
 * 인터넷이 끊겨 있으면 안내와 브라우저 열기 단추
 */
export function HelpSection({ page }: { readonly page: string | null }) {
  const text = shellText();
  const url = helpPageUrl(window.devnote.app.locale, page);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = (): void => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!online) {
    return (
      <div className="settings-help-offline">
        <p>{text.helpNeedsInternet}</p>
        <button type="button" className="settings-button" onClick={() => void window.devnote.app.openExternal(url)}>
          {text.openInBrowser}
        </button>
      </div>
    );
  }
  return <iframe className="settings-help-frame" title={text.helpSection} src={url} sandbox={FRAME_SANDBOX} />;
}
