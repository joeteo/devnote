/**
 * Visimer 는 패킷 필드를 이름 글자로만 찾아 글자를 눌러야 골라진다. 그 글자가 든 필드 칸(rect)에도 같은 항목을 달아
 * 칸 어디를 눌러도 고르게 한다. 그림을 다시 그릴 때마다 단다.
 * Visimer 는 더블클릭한 요소 자리에 글자 고치기 칸을 띄우므로, 칸을 더블클릭하면 그 칸의 이름 글자에 넘겨 늘 가운데에서 고친다.
 * 멈추는 함수를 돌려준다.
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
  const toLabel = (event: MouseEvent): void => {
    const block = event.target instanceof Element ? event.target.closest("rect.packetBlock[data-mw-entity]") : null;
    const entity = block?.getAttribute("data-mw-entity");
    if (entity === null || entity === undefined) return;
    const label = canvas.querySelector(`svg text[data-mw-entity="${CSS.escape(entity)}"]`);
    if (label === null) return;
    event.stopPropagation();
    label.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY, button: 0 }));
  };
  tag();
  const observer = new MutationObserver(tag);
  observer.observe(canvas, { subtree: true, childList: true });
  canvas.addEventListener("dblclick", toLabel, true);
  return () => {
    observer.disconnect();
    canvas.removeEventListener("dblclick", toLabel, true);
  };
}
