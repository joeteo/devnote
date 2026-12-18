/**
 * Visimer 는 패킷 필드를 이름 글자로만 찾아 글자를 눌러야 골라진다. 그 글자가 든 필드 칸(rect)에도 같은 항목을 달아
 * 칸 어디를 눌러도 고르게 한다. 그림을 다시 그릴 때마다 단다. 멈추는 함수를 돌려준다.
 */
export function selectPacketFieldsByBlock(canvas: HTMLElement): () => void {
  const tag = (): void => {
    const blocks = Array.from(canvas.querySelectorAll<SVGRectElement>("svg rect.packetBlock"));
    for (const label of Array.from(canvas.querySelectorAll<SVGElement>('svg text[data-mw-entity^="item:"]'))) {
      const entity = label.getAttribute("data-mw-entity");
      const box = label.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const block = blocks.find((rect) => {
        const area = rect.getBoundingClientRect();
        return x >= area.left && x <= area.right && y >= area.top && y <= area.bottom;
      });
      if (block === undefined || entity === null || block.getAttribute("data-mw-entity") === entity) continue;
      block.setAttribute("data-mw-entity", entity);
      block.style.pointerEvents = "auto";
    }
  };
  tag();
  const observer = new MutationObserver(tag);
  observer.observe(canvas, { subtree: true, childList: true });
  return () => observer.disconnect();
}
