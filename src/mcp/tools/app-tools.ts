import type { ToolSpec } from "../protocol.js";
import { requiredString } from "../tool-args.js";
import { NOTE_ID_SCHEMA, type ToolContext } from "../tool-context.js";
import { describeNote, loadTree, requireNote } from "../vault-notes.js";

/** 앱 화면에 보이기(설계서 11.6절) */
export function appTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "open_in_app",
      title: "Open a note in the app",
      description: "Opens the note in the DevNote app and brings the window forward, starting the app if it's closed. Use it after creating or editing a note when the user wants to see it.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        await context.jobs.openNote(note.id);
        return `Asked DevNote to open ${describeNote(tree, note)}.`;
      },
    },
  ];
}
