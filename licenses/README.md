# licenses

앱에 들어가는 것 중 라이선스 전문을 스스로 담고 있지 않은 것의 전문이다. `scripts/third-party-notices.ts` 가 읽는다.

- `index.json` 의 `packages`: npm 패키지 이름(끝 `*` 는 범위 전체) → 전문 파일. 패키지 안에 전문 파일이 없을 때만 쓴다
- `bundled`: npm 의존성으로 잡히지 않고 앱에 들어가는 것(Electron, 이미지 편집기 글꼴)
- 저자가 전문 파일을 두지 않은 MIT 패키지(fastdom·strictdom·woff2sfnt-sfnt2woff·lazy-val)는 package.json 의 저자로 MIT 전문을 채웠다
- Excalifont 는 Virgil 을 바탕으로 한 글꼴이라 Virgil 의 OFL 전문을 쓴다
