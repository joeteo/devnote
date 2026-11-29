import { _electron as electron, test } from "@playwright/test";
test("dev probe", async () => {
  test.setTimeout(60000);
  const app = await electron.launch({ args: ["."], env: { ...process.env, ELECTRON_RENDERER_URL: "http://localhost:5174", DEVNOTE_VAULT: process.env["PROBE_VAULT"] ?? "" } as Record<string, string> });
  const page = await app.firstWindow();
  await page.waitForTimeout(8000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Debugger.enable");
  const paused = new Promise<any>((resolve) => cdp.on("Debugger.paused", resolve));
  await cdp.send("Debugger.pause");
  const event = await Promise.race([paused, new Promise((r) => setTimeout(() => r(null), 5000))]);
  if (event === null) console.log("PAUSE: 멈추지 않음(유휴)");
  else console.log("STACK:\n" + event.callFrames.slice(0, 25).map((f: any) => `${f.functionName || "(anon)"} @ ${f.url.split("/").slice(-2).join("/")}:${f.location.lineNumber + 1}`).join("\n"));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible())).then((v) => console.log("VISIBLE", v));
  await app.close().catch(() => undefined);
});
