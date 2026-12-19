import { app, shell } from "electron";

/**
 * 화면이 새 창을 띄우려 하면(target=_blank·window.open, 사용법 칸의 사이트 링크) 앱 창을 만들지 않는다.
 * http(s) 주소는 기본 브라우저로 넘긴다
 */
export function openNewWindowsInBrowser(): void {
  app.on("web-contents-created", (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      const parsed = URL.parse(url);
      if (parsed !== null && (parsed.protocol === "https:" || parsed.protocol === "http:")) void shell.openExternal(parsed.href);
      return { action: "deny" };
    });
  });
}
