# Registers a Windows scheduled task that keeps the read-only order-book collector running.
#   powershell -ExecutionPolicy Bypass -File scripts\register-collector-task.ps1 [-Interval 20] [-Unregister]
# The task starts at logon and is re-triggered every 5 minutes; a second instance is ignored while one is running,
# and the collector's own lock file stops a second writer on the same database. Logs: data\logs\collector-YYYY-MM-DD.log
param(
  [int]$Interval = 20,
  [string]$TaskName = 'PredictionMarketResearchCollector',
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
$nodeArgs = "--headless `"$node`" --import tsx src/collector.ts --interval $Interval --duration 0 --log-dir data/logs"
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument $nodeArgs -WorkingDirectory $research
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -Priority 4  # normal priority: at the scheduler's default (7, below normal) a busy machine starved the collector for 13 minutes on 2026-12-08
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
$description = 'Read-only order-book snapshot collector for Kalshi / Polymarket research (public market data only; places no orders). Restarts every 5 minutes if not running.'
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($logon, $repeat) -Settings $settings -Principal $principal -Description $description -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Output "registered and started $TaskName (interval ${Interval}s, working directory $research)"
