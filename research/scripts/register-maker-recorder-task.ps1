# Registers a Windows scheduled task that keeps the read-only maker-study recorder running (src/maker/recorder.ts).
#   powershell -ExecutionPolicy Bypass -File scripts\register-maker-recorder-task.ps1 [-Unregister]
# It records public Kalshi order books to data\hour-end\ and data\longshot-books\ (no orders, no key, no database).
# The task starts at logon and is re-triggered every 5 minutes; a second instance is ignored while one is running, and
# the recorder's own lock file (data\maker-recorder.lock) stops a second copy. Logs: data\logs\maker-recorder-YYYY-MM-DD.log
param(
  [string]$TaskName = 'PredictionMarketMakerStudyRecorder',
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
$nodeArgs = "--headless `"$node`" --import tsx src/maker/recorder.ts --out data --log-dir data/logs"
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument $nodeArgs -WorkingDirectory $research
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -Priority 4  # normal priority: at the scheduler's default (7, below normal) a busy machine starves the recorder
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
$description = 'Read-only recorder of public Kalshi order books for two maker studies (hour-end hedge, long-shot queues). Places no orders. Restarts every 5 minutes if not running.'
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($logon, $repeat) -Settings $settings -Principal $principal -Description $description -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Output "registered and started $TaskName (working directory $research)"
