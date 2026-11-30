// 이미지 편집 엔진(Excalidraw)이 글꼴을 CDN 대신 앱 안의 excalidraw-assets/ 에서 읽게 한다(설계서 5.6).
// 엔진이 모듈을 읽는 순간 글꼴 주소를 정하므로, 앱 모듈보다 먼저 도는 보통 스크립트로 둔다.
window.EXCALIDRAW_ASSET_PATH = new URL("excalidraw-assets/", document.baseURI).href;
