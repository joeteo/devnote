; Windows 설치 파일에 더하는 단계(electron-builder NSIS, 일반 설치 창)
; - 설치는 늘 이 사용자 폴더에 한다. "누구에게 설치할까요" 화면을 건너뛴다
; - 제거 첫 화면에서 "설정과 캐시도 지우기" 를 고르게 한다(노트(Vault)는 지우지 않는다). 업데이트나 /S 로 조용히 지울 때는 남긴다
; - 사용자가 지울 때만(업데이트로 옛 판을 지울 때는 하지 않는다) Claude Code 에 남은 DevNote MCP 등록과 "묻지 않기" 허용 규칙을
;   지운다(설계서 11.7절). 파일을 지우기 전에 앱 실행 파일을 Node 모드로 띄워 앱의 정리 코드(out/main/uninstall.js)를 부른다
; - 자동 업데이트가 받아 둔 설치 파일(devnote-updater)은 캐시라 묻지 않고 지운다
; - 이 PC 의 앱 설정(settings.json)에 언어가 있으면 그 언어로 설치 창을 띄우고 언어 선택 창을 건너뛴다. 없으면(처음 설치,
;   0.1 판) 영어를 미리 고른 언어 선택 창을 띄운다
; - 설치 창의 언어(영어 1033 · 한국어 1042)를 설치 폴더의 installer-language 에 적는다. 앱은 설정에 언어가 없을 때
;   이것으로 화면 언어를 정한다(src/main/locale.ts). 업데이트로 설치할 때는 적지 않는다
; - 이 파일에서 더한 화면 문구는 $LANGUAGE 로 언어를 골라 쓴다

; 앱 설정 폴더(Electron 의 userData)
!ifdef APP_PRODUCT_FILENAME
  !define DEVNOTE_SETTINGS_FILE "$APPDATA\${APP_PRODUCT_FILENAME}\settings.json"
!else
  !define DEVNOTE_SETTINGS_FILE "$APPDATA\${APP_FILENAME}\settings.json"
!endif
!define DEVNOTE_LANGUAGE_KEY "Software\${APP_FILENAME}"
!define DEVNOTE_LANGUAGE_VALUE "Installer Language"

; NSIS 언어 선택 창은 이 값이 있으면 그 언어로 정하고 창을 건너뛴다. preInit 이 앱 설정의 언어로 채우거나 비운다
!macro customHeader
  !define MUI_LANGDLL_REGISTRY_ROOT HKCU
  !define MUI_LANGDLL_REGISTRY_KEY "${DEVNOTE_LANGUAGE_KEY}"
  !define MUI_LANGDLL_REGISTRY_VALUENAME "${DEVNOTE_LANGUAGE_VALUE}"
!macroend

; 언어 선택 창을 띄우기 직전에 불린다. 기본은 OS 언어가 아니라 영어다
!macro preInit
  StrCpy $LANGUAGE 1033
  !ifndef BUILD_UNINSTALLER
    DeleteRegValue HKCU "${DEVNOTE_LANGUAGE_KEY}" "${DEVNOTE_LANGUAGE_VALUE}"
    ClearErrors
    FileOpen $0 "${DEVNOTE_SETTINGS_FILE}" r
    ${ifNot} ${Errors}
      ${do}
        FileRead $0 $1
        ${if} ${Errors}
          ${exitDo}
        ${endIf}
        ; 앱은 설정을 두 칸 들여 한 줄에 한 항목씩 쓴다(src/main/app-settings.ts)
        StrCpy $2 $1 16 2
        ${if} $2 == '"language": "en"'
          WriteRegStr HKCU "${DEVNOTE_LANGUAGE_KEY}" "${DEVNOTE_LANGUAGE_VALUE}" 1033
        ${elseIf} $2 == '"language": "ko"'
          WriteRegStr HKCU "${DEVNOTE_LANGUAGE_KEY}" "${DEVNOTE_LANGUAGE_VALUE}" 1042
        ${endIf}
      ${loop}
      FileClose $0
    ${endIf}
  !endif
!macroend

!macro customInstall
  ${ifNot} ${isUpdated}
    ${if} $LANGUAGE == 1042
      FileOpen $0 "$INSTDIR\installer-language" w
      FileWrite $0 "ko"
      FileClose $0
    ${else}
      FileOpen $0 "$INSTDIR\installer-language" w
      FileWrite $0 "en"
      FileClose $0
    ${endIf}
  ${endIf}
!macroend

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
    ${if} $LANGUAGE == 1042
      !insertmacro MUI_HEADER_TEXT "DevNote 제거" "이 컴퓨터에서 DevNote 를 제거합니다."
      StrCpy $1 "[제거] 를 누르면 DevNote 를 지웁니다. 노트(Vault)는 지우지 않습니다."
      StrCpy $2 "설정과 캐시도 지우기 (다시 설치하면 처음 화면부터 시작합니다)"
      StrCpy $3 "제거"
    ${else}
      !insertmacro MUI_HEADER_TEXT "Uninstall DevNote" "Remove DevNote from this computer."
      StrCpy $1 "Click Uninstall to remove DevNote. Your notes (vault) are not deleted."
      StrCpy $2 "Also delete settings and cache (DevNote starts from the welcome screen if reinstalled)"
      StrCpy $3 "Uninstall"
    ${endIf}
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0 0 100% 24u $1
    Pop $0
    ${NSD_CreateCheckbox} 0 32u 100% 12u $2
    Pop $devnoteDataCheckbox
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$3"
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
    ${if} $LANGUAGE == 1042
      DetailPrint "Claude Code 연결을 정리하는 중…"
    ${else}
      DetailPrint "Removing the Claude Code connection…"
    ${endIf}
    nsExec::Exec 'cmd /c set "ELECTRON_RUN_AS_NODE=1" && "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\app.asar\out\main\uninstall.js"'
    SetShellVarContext current
    ${if} $devnoteDeleteData == "1"
      ${if} $LANGUAGE == 1042
        DetailPrint "설정과 캐시를 지우는 중…"
      ${else}
        DetailPrint "Deleting settings and cache…"
      ${endIf}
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
    DeleteRegKey HKCU "${DEVNOTE_LANGUAGE_KEY}"
    ${if} $LANGUAGE == 1042
      DetailPrint "프로그램 파일을 지우는 중…"
    ${else}
      DetailPrint "Removing program files…"
    ${endIf}
  ${endIf}
!macroend
