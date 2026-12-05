import { ReactRenderer } from "@tiptap/react";
import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import type { ComponentType, RefAttributes } from "react";

/** 제안 메뉴 컴포넌트가 편집기에 내놓는 손잡이 */
export interface SuggestionMenuHandle<Item> {
  /** 편집기에서 온 키. 메뉴가 처리했으면 true */
  onKeyDown(event: KeyboardEvent): boolean;
  /** 지금 그려진 항목. 편집기가 보낸 최신 항목과 다르면 아직 그리는 중이다 */
  readonly items: readonly Item[];
}

/** 제안 메뉴 컴포넌트가 받는 props */
export interface SuggestionMenuProps<Item> {
  readonly items: readonly Item[];
  readonly command: (item: Item) => void;
}

/**
 * 제안 메뉴(/ 삽입 메뉴, [[ 노트 링크)를 React 로 그린다.
 * 빨리 치면 메뉴가 그려지기 전이나 앞 글자 기준 목록이 남아 있을 때 고르기 키가 온다. 그때는 최신 목록의
 * 첫 항목을 고른다. 메뉴가 없다고 편집기가 줄을 바꾸거나, 이전 목록의 항목을 고르지 않게 한다.
 */
export function renderSuggestionMenu<Item, Props extends SuggestionMenuProps<Item>>(
  component: ComponentType<Props & RefAttributes<SuggestionMenuHandle<Item>>>,
  pickKeys: readonly string[],
): NonNullable<SuggestionOptions<Item, Item>["render"]> {
  return () => {
    let renderer: ReactRenderer<SuggestionMenuHandle<Item>, Props> | null = null;
    let unmount: (() => void) | null = null;
    let latest: SuggestionProps<Item, Item> | null = null;
    return {
      onStart: (props) => {
        latest = props;
        renderer = new ReactRenderer(component, { editor: props.editor, props: props as unknown as Props });
        unmount = props.mount(renderer.element);
      },
      onUpdate: (props) => {
        latest = props;
        renderer?.updateProps(props);
      },
      onKeyDown: ({ event }) => {
        const menu = renderer?.ref ?? null;
        if (!pickKeys.includes(event.key)) return menu?.onKeyDown(event) ?? false;
        if (menu !== null && latest !== null && menu.items === latest.items) return menu.onKeyDown(event);
        const first = latest?.items[0];
        if (latest === null || first === undefined) return menu?.onKeyDown(event) ?? false;
        latest.command(first);
        return true;
      },
      onExit: () => {
        unmount?.();
        renderer?.destroy();
        renderer = null;
        unmount = null;
        latest = null;
      },
    };
  };
}
