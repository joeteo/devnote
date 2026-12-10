import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { allCommands, type AppCommand } from "./commands.js";
import { shortcutKeys } from "../ui/shortcut-label.js";
import { shellText } from "./messages/index.js";
import { useRestoreFocus } from "../ui/use-restore-focus.js";

/** 명령 id 의 앞부분으로 묶는다. 묶음 순서가 곧 보이는 순서다 */
type GroupName = "navigationGroup" | "notesAndSidebarGroup" | "formattingGroup" | "insertAndEditGroup";

const GROUPS: readonly { readonly name: GroupName; readonly prefixes: readonly string[] }[] = [
  { name: "navigationGroup", prefixes: ["palette.", "search.", "note.find", "nav.", "app."] },
  { name: "notesAndSidebarGroup", prefixes: ["note.", "category.", "tree."] },
  { name: "formattingGroup", prefixes: ["format.", "list."] },
  { name: "insertAndEditGroup", prefixes: ["insert.", "edit."] },
];

function groupOf(command: AppCommand): number {
  const index = GROUPS.findIndex((group) => group.prefixes.some((prefix) => command.id.startsWith(prefix)));
  return index < 0 ? GROUPS.length - 1 : index;
}

/** Ctrl+/ 단축키 목록. 명령 목록에서 단축키가 있는 것만 보인다(새 기능은 저절로 들어온다). */
export function ShortcutSheet({ onClose }: { readonly onClose: () => void }) {
  useRestoreFocus();
  const text = shellText();
  const dialogRef = useRef<HTMLDivElement>(null);
  const commands = allCommands().filter((command) => command.shortcut !== undefined);

  useEffect(() => dialogRef.current?.focus(), []);

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="shortcut-sheet"
        role="dialog"
        aria-label={text.keyboardShortcuts}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          onClose();
        }}
      >
        <header className="shortcut-sheet-head">
          <h2>{text.keyboardShortcuts}</h2>
          <button type="button" className="icon-button" aria-label={text.close} onClick={onClose}>
            <X size={15} aria-hidden />
          </button>
        </header>
        <div className="shortcut-sheet-body">
          {GROUPS.map((group, groupIndex) => {
            const members = commands.filter((command) => groupOf(command) === groupIndex);
            if (members.length === 0) return null;
            return (
              <section key={group.name} className="shortcut-group">
                <h3>{text[group.name]}</h3>
                <dl>
                  {members.map((command) => (
                    <div key={command.id} className="shortcut-row">
                      <dt>{command.title}</dt>
                      <dd>
                        {command.shortcut !== undefined && shortcutKeys(command.shortcut).map((key) => (
                          <kbd key={key}>{key}</kbd>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
