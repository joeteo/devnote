export const en = {
  notInstalled: (tool: string) => `Couldn't find ${tool} on this computer.`,
  addFailed: "claude mcp add failed.",
  removeFailed: "claude mcp remove failed.",
  settingsUnreadable: "Couldn't read the Claude Code settings file.",
  allowListUnreadable: "Couldn't read permissions.allow in the Claude Code settings.",
  settingsNotJson: (file: string) => `The Claude Code settings file isn't valid JSON, so it was left unchanged: ${file}`,
  configNotJson: (file: string) => `The settings file isn't valid JSON, so it was left unchanged: ${file}`,
  mcpServersNotObject: (file: string) => `mcpServers in the settings file isn't an object, so it was left unchanged: ${file}`,
  configNotToml: (file: string) => `The settings file isn't valid TOML, so it was left unchanged: ${file}`,
  codexOtherForm: (file: string) => `devnote is written as dotted keys or an inline table, so it was left unchanged. Edit it by hand: ${file}`,
  codexCheckFailed: (file: string) => `The edited settings didn't read back as expected, so the file was left unchanged: ${file}`,
};
