/** 샘플 노트 한 벌. main·linked 는 노트 본문 HTML 이고 __FIGURE__ · __LINKED_ID__ · __MAIN_ID__ 자리를 채워 쓴다 */
export interface SampleContent {
  readonly folder: string;
  readonly mainTitle: string;
  readonly linkedTitle: string;
  readonly figureCaption: string;
  readonly main: string;
  readonly linked: string;
}
