; Lets phones on the same network, and nothing further away, reach the game.
!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Big Red quiz"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Big Red quiz" dir=in action=allow program="$INSTDIR\${APP_EXECUTABLE_FILENAME}" protocol=TCP localport=8420-8430 remoteip=localsubnet profile=any enable=yes'
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Big Red quiz"'
!macroend
