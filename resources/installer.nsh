; Windows 설치 파일에 더하는 단계(electron-builder NSIS)
; 지울 때 Claude Code 에 등록한 DevNote MCP 연결도 지운다(설계서 11.7절). 업데이트로 옛 판을 지울 때는 하지 않는다.
; Claude Code 가 없거나 연결하지 않았으면 명령이 실패할 뿐 지우기는 계속된다
!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::Exec 'cmd /c claude mcp remove --scope user devnote'
  ${endIf}
!macroend
