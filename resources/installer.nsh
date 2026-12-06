; Windows 설치 파일에 더하는 단계(electron-builder NSIS)
; 사용자가 지울 때만(업데이트로 옛 판을 지울 때는 하지 않는다):
; 1. Claude Code 에 남은 DevNote MCP 등록과 "묻지 않기" 허용 규칙을 지운다(설계서 11.7절). 파일을 지우기 전에 앱 실행 파일을
;    Node 모드로 띄워 앱의 정리 코드(out/main/uninstall.js)를 부른다. Claude Code 가 없으면 할 일이 없을 뿐 지우기는 계속된다
; 2. 설정과 캐시도 지울지 묻는다. 노트(Vault)는 사용자가 고른 폴더라 지우지 않는다. 조용히 지울 때(/S)는 남긴다
!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::Exec 'cmd /c set "ELECTRON_RUN_AS_NODE=1" && "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar\out\main\uninstall.js"'
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "DevNote 설정과 캐시도 지울까요?$\r$\n노트(Vault)는 지우지 않습니다." /SD IDNO IDNO devnoteKeepData
      SetShellVarContext current
      RMDir /r "$APPDATA\${APP_FILENAME}"
      !ifdef APP_PRODUCT_FILENAME
        RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
      !endif
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif
    devnoteKeepData:
  ${endIf}
!macroend
