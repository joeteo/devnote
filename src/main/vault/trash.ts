/**
 * 파일이나 폴더를 휴지통으로 보낸다. 앱은 Windows 휴지통(shell.trashItem)을 넘긴다.
 * 복원은 OS 휴지통의 "복원" 으로 하고, 제자리로 돌아오면 워처가 트리에 다시 올린다.
 * 휴지통을 비운 뒤에도 내용은 되돌리기 기록에 남는다.
 */
/** absolutePath 는 보통 절대 경로다(\\?\ 긴 경로 접두사를 붙이지 않는다). */
export type TrashItem = (absolutePath: string) => Promise<void>;

/** 휴지통을 넘기지 않은 Vault. 지우기를 거부해 실수로 영구 삭제되는 일을 막는다. */
export const refuseTrash: TrashItem = () => Promise.reject(new Error("휴지통이 연결되지 않았다"));
