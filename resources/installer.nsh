; Windows 설치 파일에 더하는 단계(electron-builder NSIS, 일반 설치 창)
; - 설치는 늘 이 사용자 폴더에 한다. "누구에게 설치할까요" 화면을 건너뛴다
; - 제거 첫 화면에서 "설정과 캐시도 지우기" 를 고르게 한다(노트(Vault)는 지우지 않는다). 업데이트나 /S 로 조용히 지울 때는 남긴다
; - 사용자가 지울 때만(업데이트로 옛 판을 지울 때는 하지 않는다) Claude Code 에 남은 DevNote MCP 등록과 "묻지 않기" 허용 규칙을
;   지운다(설계서 11.7절). 파일을 지우기 전에 앱 실행 파일을 Node 모드로 띄워 앱의 정리 코드(out/main/uninstall.js)를 부른다
; - 자동 업데이트가 받아 둔 설치 파일(devnote-updater)은 캐시라 묻지 않고 지운다

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customUnWelcomePage
  Var devnoteDeleteData
  Var devnoteDataCheckbox
  UninstPage custom un.devnoteOptionsShow un.devnoteOptionsLeave

  Function un.devnoteOptionsShow
    StrCpy $devnoteDeleteData "0"
    ${if} ${isUpdated}
      Abort
    ${endIf}
    !insertmacro MUI_HEADER_TEXT "DevNote 제거" "이 컴퓨터에서 DevNote 를 제거합니다."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 24u "[제거] 를 누르면 DevNote 를 지웁니다. 노트(Vault)는 지우지 않습니다."
    Pop $0
    ${NSD_CreateCheckbox} 0 32u 100% 12u "설정과 캐시도 지우기 (다시 설치하면 처음 화면부터 시작합니다)"
    Pop $devnoteDataCheckbox
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:제거"
    nsDialogs::Show
  FunctionEnd

  Function un.devnoteOptionsLeave
    ${NSD_GetState} $devnoteDataCheckbox $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $devnoteDeleteData "1"
    ${else}
      StrCpy $devnoteDeleteData "0"
    ${endIf}
  FunctionEnd
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; 진행 막대 위에 지금 하는 일을 보인다(Claude Code 정리는 몇 초 걸려 막대가 멈춰 보인다)
    SetDetailsPrint textonly
    DetailPrint "Claude Code 연결을 정리하는 중…"
    nsExec::Exec 'cmd /c set "ELECTRON_RUN_AS_NODE=1" && "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar\out\main\uninstall.js"'
    SetShellVarContext current
    ${if} $devnoteDeleteData == "1"
      DetailPrint "설정과 캐시를 지우는 중…"
      RMDir /r "$APPDATA\${APP_FILENAME}"
      !ifdef APP_PRODUCT_FILENAME
        RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
      !endif
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif
    ${endIf}
    ; electron-updater 캐시 폴더(app-update.yml 의 updaterCacheDirName = 패키지 이름-updater)
    RMDir /r "$LOCALAPPDATA\devnote-updater"
    DetailPrint "프로그램 파일을 지우는 중…"
  ${endIf}
!macroend
