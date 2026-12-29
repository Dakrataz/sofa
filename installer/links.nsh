; Links such as sofa://room/cozy-otter-7k3f9 open Sofa. Only for this person, like the whole installation.
; Whatever comes after "--" is never an option for the program, and a link can come from anybody.
!macro customInstall
  WriteRegStr HKCU "Software\Classes\sofa" "" "URL:Sofa"
  WriteRegStr HKCU "Software\Classes\sofa" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\sofa\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\sofa\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--" "%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\sofa"
!macroend
