export const en = {
  notInstalled: "Claude Code isn't installed.",
  addFailed: "claude mcp add failed.",
  removeFailed: "claude mcp remove failed.",
  settingsUnreadable: "Couldn't read the Claude Code settings file.",
  allowListUnreadable: "Couldn't read permissions.allow in the Claude Code settings.",
  settingsNotJson: (file: string) => `The Claude Code settings file isn't valid JSON, so it was left unchanged: ${file}`,
};
