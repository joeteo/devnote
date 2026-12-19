/** 샘플 노트 한 벌. main·linked 는 노트 본문 HTML 이고 __FIGURE__ · __LINKED_ID__ · __MAIN_ID__ 자리를 채워 쓴다. canvas 는 main 의 <p>__CANVAS__</p> 를 MCP 로 바꿔 넣는다 */
export interface SampleContent {
  readonly folder: string;
  readonly mainTitle: string;
  readonly linkedTitle: string;
  readonly figureCaption: string;
  readonly canvas: string;
  readonly main: string;
  readonly linked: string;
}
