# Registers a Windows scheduled task that keeps the read-only pre-signal recorder running (src/presignal/recorder.ts).
#   powershell -ExecutionPolicy Bypass -File scripts\register-presignal-recorder-task.ps1 [-Unregister]
# It records public Kalshi order books for the executive-order and discharge-petition markets, the White House
# presidential-actions feed, the President's public schedule, a news search feed and the House Clerk's petition page
# to data\presignal\ (no orders, no key, no database). The task starts at logon and is re-triggered every 5 minutes;
# a second instance is ignored while one is running, and the recorder's own lock file (data\presignal-recorder.lock)
# stops a second copy. Logs: data\logs\presignal-recorder-YYYY-MM-DD.log
param(
  [string]$TaskName = 'PredictionMarketPresignalRecorder',
  [switch]$Unregister
)
$ErrorActionPreference = 'Stop'
if ($Unregister) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Output "removed $TaskName"
  return
}
$research = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node).Source
$nodeArgs = "--headless `"$node`" --import tsx src/presignal/recorder.ts --out data --log-dir data/logs"
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument $nodeArgs -WorkingDirectory $research
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -Priority 4  # normal priority: at the scheduler's default (7, below normal) a busy machine starves the recorder
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
$description = 'Read-only recorder of public order books and public government and news feeds for two forward tests (executive-order pre-signals, petition signature counts). Places no orders. Restarts every 5 minutes if not running.'
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($logon, $repeat) -Settings $settings -Principal $principal -Description $description -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Output "registered and started $TaskName (working directory $research)"
