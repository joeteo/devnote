/**
 * OS 휴지통으로 보낸다. 앱 휴지통(설계서 7.3절)에서 보관 기간이 지난 것을 넘길 때 쓴다. 앱은 shell.trashItem 을 넘긴다.
 * absolutePath 는 보통 절대 경로다(\\?\ 긴 경로 접두사를 붙이지 않는다).
 */
export type TrashItem = (absolutePath: string) => Promise<void>;
