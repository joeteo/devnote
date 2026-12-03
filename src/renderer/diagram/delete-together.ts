import { MermaidWysiwygEditor } from "@visimer/core";

/**
 * 여러 개를 고르고 지울 때 되돌리기 한 번에 모두 돌아오게 한다. Visimer 는 하나씩 지우며 기록도 하나씩 남긴다.
 * 보이지 않는 Visimer 사본에서 같은 지우기 동작으로 지운 뒤, 결과 코드를 한 번에 넣는다.
 * 여러 개를 골랐을 때만 맡고 지웠으면 true.
 */
export function deleteTogether(editor: MermaidWysiwygEditor): boolean {
  const picked = editor.selection;
  if (picked.length < 2) return false;
  const scratch = new MermaidWysiwygEditor({ code: editor.code });
  scratch.deleteEntities([...picked], "canvas");
  if (scratch.code === editor.code) return false;
  editor.clearSelection("canvas");
  editor.setCode(scratch.code, "canvas");
  return true;
}
