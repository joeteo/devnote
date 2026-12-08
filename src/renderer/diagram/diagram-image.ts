/**
 * 다이어그램을 그림(PNG)으로 바꾼다. 노트 밖(문서·슬라이드·메신저)에 붙여 넣을 그림이다(설계서 9.5절).
 * 흰 바탕에 여백을 두고, 붙인 곳에서 키워도 선명하게 2배로 그린다.
 * SVG 를 그림으로 그리면 앱에 든 글꼴을 쓰지 못하므로 쓴 글자만 담은 글꼴을 SVG 안에 넣는다.
 */

const SCALE = 2;
const MARGIN = 16;
const BACKGROUND = "#FFFFFF";

export async function diagramPng(svgMarkup: string): Promise<Uint8Array> {
  const svg = new DOMParser().parseFromString(svgMarkup, "image/svg+xml").documentElement;
  if (!(svg instanceof SVGSVGElement)) throw new Error("not an SVG");
  const box = svg.viewBox.baseVal;
  const width = box.width > 0 ? box.width : Number(svg.getAttribute("width")) || 0;
  const height = box.height > 0 ? box.height : Number(svg.getAttribute("height")) || 0;
  if (width <= 0 || height <= 0) throw new Error("diagram has no size");

  const fonts = document.createElementNS("http://www.w3.org/2000/svg", "style");
  fonts.textContent = await window.devnote.clipboard.diagramFontCss(svg.textContent ?? "");
  svg.insertBefore(fonts, svg.firstChild);
  // Mermaid 는 폭을 100% 로 두고 최대 폭을 style 로 준다. 그림으로 그릴 때는 제 크기로 고정한다
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.removeAttribute("style");

  // 화면 CSP 가 그림에 허용하는 것은 data: 주소다(blob: 은 막는다)
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((width + MARGIN * 2) * SCALE);
  canvas.height = Math.ceil((height + MARGIN * 2) * SCALE);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no canvas");
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, MARGIN * SCALE, MARGIN * SCALE, width * SCALE, height * SCALE);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (blob === null) throw new Error("PNG encoding failed");
  return new Uint8Array(await blob.arrayBuffer());
}
