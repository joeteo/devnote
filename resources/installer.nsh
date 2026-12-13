; Windows 설치 파일에 더하는 단계(electron-builder NSIS, 일반 설치 창)
; - 설치는 늘 이 사용자 폴더에 한다. "누구에게 설치할까요" 화면을 건너뛴다
; - 제거 첫 화면에서 "설정과 캐시도 지우기" 를 고르게 한다(노트(Vault)는 지우지 않는다). 업데이트나 /S 로 조용히 지울 때는 남긴다
; - 사용자가 지울 때만(업데이트로 옛 판을 지울 때는 하지 않는다) AI 도구(Claude Code·Claude Desktop·Codex)에 남은 DevNote MCP
;   등록과 Claude Code 의 "묻지 않기" 허용 규칙을 지운다(설계서 11.7절). 파일을 지우기 전에 앱 실행 파일을 Node 모드로 띄워 앱의 정리 코드(out/main/uninstall.js)를 부른다
; - 자동 업데이트가 받아 둔 설치 파일(devnote-updater)은 캐시라 묻지 않고 지운다
; - 이 PC 의 앱 설정(settings.json)에 언어가 있으면 그 언어로 설치 창을 띄우고 언어 선택 창을 건너뛴다. 없으면(처음 설치,
;   0.1 판) OS 언어를 미리 고른 언어 선택 창을 띄운다(영어·한국어가 아니면 영어)
; - 설치 폴더의 DevNote.exe 로 떠 있는 프로세스(앱 창, AI 도구가 띄운 MCP 서버)가 있으면 파일을 건드리지 않고 닫아 달라고 한다.
;   강제로 끝내지 않는다(설계서 13절 "설치·제거와 실행 중인 DevNote"). 설치 뒤 DevNote.exe 버전을, 제거 뒤 남은 파일을 확인한다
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

  !ifdef BUILD_UNINSTALLER
    !define DEVNOTE_FN "un."
  !else
    !define DEVNOTE_FN ""
  !endif
  Var /GLOBAL devnoteRunningCount
  Var /GLOBAL devnoteWaitStart
  Var /GLOBAL devnoteWaitElapsed
  Var /GLOBAL devnoteCloseText

  ; 설치 폴더의 DevNote.exe 로 떠 있는 프로세스 수를 $devnoteRunningCount 에 둔다. PowerShell 이 안 되면 tasklist 로 있음(1)·없음(0)만 본다.
  ; 개수는 @() 로 감싸 센다 — Windows PowerShell 5.1 은 하나만 걸리면 배열이 아니라 .Count 가 비어 있다
  Function ${DEVNOTE_FN}devnoteCountRunning
    Push $0
    System::Call 'kernel32::SetEnvironmentVariable(t "DEVNOTE_INSTDIR", t "$INSTDIR\")'
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { $$p = @(Get-CimInstance Win32_Process -Filter 'Name=''${APP_EXECUTABLE_FILENAME}''' -ErrorAction Stop | ? { $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:DEVNOTE_INSTDIR, 'OrdinalIgnoreCase') }); exit $$p.Count } catch { exit 255 }"`
    Pop $0
    ${if} $0 == "error"
    ${orIf} $0 == "timeout"
    ${orIf} $0 == 255
      nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
      Pop $0
      ${if} $0 == 0
        StrCpy $0 1
      ${else}
        StrCpy $0 0
      ${endIf}
    ${endIf}
    StrCpy $devnoteRunningCount $0
    Pop $0
  FunctionEnd

  !ifndef BUILD_UNINSTALLER
    ; 이 설치 프로그램이 끝난 뒤 DEVNOTE_RUN_FILE 을 DEVNOTE_RUN_ARGS 로 실행하는 숨은 PowerShell 을 띄운다.
    ; 설치 프로그램은 한 번에 하나만 뜨므로(ALLOW_ONLY_ONE_INSTALLER_INSTANCE) 끝난 뒤에 띄워야 한다. 부른 쪽은 바로 Quit 한다
    Function devnoteRunAfterExit
      Push $0
      System::Call 'kernel32::GetCurrentProcessId() i.r0'
      ExecShell "" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" `-NoProfile -NonInteractive -WindowStyle Hidden -Command "Wait-Process -Id $0 -ErrorAction SilentlyContinue; if ($$env:DEVNOTE_RUN_ARGS) { Start-Process -FilePath $$env:DEVNOTE_RUN_FILE -ArgumentList $$env:DEVNOTE_RUN_ARGS } else { Start-Process -FilePath $$env:DEVNOTE_RUN_FILE }"` SW_HIDE
      Pop $0
    FunctionEnd
  !endif
!macroend

; 템플릿의 확인(CHECK_APP_RUNNING)을 대신한다. 설치는 설치 구간 맨 앞, 제거는 조용한 제거면 un.onInit·사람이 하면 제거 구간 맨 앞에서 불린다
!macro customCheckAppRunning
  ${if} $LANGUAGE == 1042
    StrCpy $devnoteCloseText "DevNote와 DevNote를 쓰는 AI 도구를 모두 닫아 주세요."
  ${else}
    StrCpy $devnoteCloseText "Close DevNote and all AI tools that use DevNote."
  ${endIf}
  Call ${DEVNOTE_FN}devnoteCountRunning
  ${if} ${isUpdated}
    ; 앱이 끝나는 중이고, 설치 중에 다시 켠 앱도 알림 뒤 스스로 끝난다(src/main/update/install-wait.ts). 최대 10초 기다린다.
    ; 세는 데 PowerShell 이 1초쯤 걸려 횟수가 아니라 지난 시간으로 잰다
    System::Call 'kernel32::GetTickCount() i.s'
    Pop $devnoteWaitStart
    ${DoWhile} $devnoteRunningCount > 0
      System::Call 'kernel32::GetTickCount() i.s'
      Pop $devnoteWaitElapsed
      IntOp $devnoteWaitElapsed $devnoteWaitElapsed - $devnoteWaitStart
      ${if} $devnoteWaitElapsed >= 10000
        ${ExitDo}
      ${endIf}
      Sleep 500
      Call ${DEVNOTE_FN}devnoteCountRunning
    ${Loop}
    ${if} $devnoteRunningCount > 0
      !ifndef BUILD_UNINSTALLER
        ; [설치] 단추로 시작한 설치: 조용한 모드여도 묻는다. [취소] 면 옛 판을 다시 띄운다
        ${if} ${isForceRun}
          ${Do}
            ${IfNot} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$devnoteCloseText" IDRETRY`
              System::Call 'kernel32::SetEnvironmentVariable(t "DEVNOTE_RUN_FILE", t "$INSTDIR\${APP_EXECUTABLE_FILENAME}")'
              System::Call 'kernel32::SetEnvironmentVariable(t "DEVNOTE_RUN_ARGS", t "")'
              Call devnoteRunAfterExit
              Quit
            ${EndIf}
            Call devnoteCountRunning
          ${LoopWhile} $devnoteRunningCount > 0
        ${else}
          ; 끌 때 시작한 설치: 아무것도 건드리지 않고 그만둔다. 받아 둔 판은 다음에 끌 때 다시 설치한다
          Quit
        ${endIf}
      !else
        Quit
      !endif
    ${endIf}
  ${else}
    ${DoWhile} $devnoteRunningCount > 0
      ${IfNot} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$devnoteCloseText" /SD IDCANCEL IDRETRY`
        Quit
      ${EndIf}
      Call ${DEVNOTE_FN}devnoteCountRunning
    ${Loop}
  ${endIf}
!macroend

; 언어 선택 창을 띄우기 직전에 불린다. $LANGUAGE 는 NSIS 가 OS 언어로 잡아 두었다(목록에 없는 언어면 영어)
!macro preInit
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

; 파일을 다 푼 뒤 DevNote.exe 의 버전(a.b.c)이 이 설치 파일의 판과 같은지 본다. 잠긴 파일을 덮어쓰지 못하고 "완료" 로 끝나는 일을 막는다.
; prerelease(0.2.3-image-marks)는 숫자 부분만 비교한다
!macro devnoteCheckInstalledVersion
  StrCpy $R6 "mismatch"
  ClearErrors
  GetDllVersion "$INSTDIR\${APP_EXECUTABLE_FILENAME}" $R0 $R1
  ${ifNot} ${Errors}
    IntOp $R2 $R0 >> 16
    IntOp $R3 $R0 & 0xFFFF
    IntOp $R4 $R1 >> 16
    StrCpy $R5 "$R2.$R3.$R4"
    StrLen $R2 $R5
    StrCpy $R7 "${VERSION}" $R2
    StrCpy $R8 "${VERSION}" 1 $R2
    ${if} $R7 == $R5
      ${if} $R8 == ""
      ${orIf} $R8 == "-"
        StrCpy $R6 "match"
      ${endIf}
    ${endIf}
  ${endIf}
  ${if} $R6 != "match"
    ${if} $LANGUAGE == 1042
      StrCpy $R9 "DevNote를 설치하지 못했습니다.$\r$\n$\r$\nDevNote와 DevNote를 쓰는 AI 도구를 모두 닫아 주세요."
    ${else}
      StrCpy $R9 "Couldn't install DevNote.$\r$\n$\r$\nClose DevNote and all AI tools that use DevNote."
    ${endIf}
    ; [다시 시도] 는 같은 설치 파일을 같은 인자로 다시 실행한다
    ${if} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R9" IDRETRY`
      ${GetParameters} $R9
      System::Call 'kernel32::SetEnvironmentVariable(t "DEVNOTE_RUN_FILE", t "$EXEPATH")'
      System::Call 'kernel32::SetEnvironmentVariable(t "DEVNOTE_RUN_ARGS", t "$R9")'
      Call devnoteRunAfterExit
    ${endIf}
    Quit
  ${endIf}
!macroend

!macro customInstall
  !insertmacro devnoteCheckInstalledVersion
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

; 제거 진행 화면과 완료 화면 사이. 제거 뒤 DevNote.exe 가 남았으면 직접 지우게 한다(제거 등록은 이미 지워졌다). 화면은 띄우지 않는다
!macro customUninstallPage
  UninstPage custom un.devnoteCheckLeftover

  Function un.devnoteCheckLeftover
    ${ifNot} ${isUpdated}
    ${andIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${if} $LANGUAGE == 1042
        MessageBox MB_OK|MB_ICONEXCLAMATION "일부 파일을 지우지 못했습니다. 설치 폴더를 직접 지워 주세요.$\r$\n$\r$\n$INSTDIR"
      ${else}
        MessageBox MB_OK|MB_ICONEXCLAMATION "Couldn't remove some files. Delete the installation folder yourself.$\r$\n$\r$\n$INSTDIR"
      ${endIf}
    ${endIf}
    Abort
  FunctionEnd
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; 진행 막대 위에 지금 하는 일을 보인다(AI 도구 정리는 몇 초 걸려 막대가 멈춰 보인다)
    SetDetailsPrint textonly
    ${if} $LANGUAGE == 1042
      DetailPrint "AI 도구 연결을 정리하는 중…"
    ${else}
      DetailPrint "Removing AI tool connections…"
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
