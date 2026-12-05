!macro NSIS_HOOK_PREINSTALL
  IfFileExists "$LOCALAPPDATA\SmartBILL\uninstall.exe" smartbill_legacy_run smartbill_legacy_reg

smartbill_legacy_run:
  ClearErrors
  DetailPrint "Removing old per-user SmartBILL installation (one-time upgrade cleanup)..."
  ExecWait '"$LOCALAPPDATA\SmartBILL\uninstall.exe" /S _?=$LOCALAPPDATA\SmartBILL' $0

smartbill_legacy_reg:
  RMDir /r "$LOCALAPPDATA\SmartBILL"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SmartBILL"
!macroend
