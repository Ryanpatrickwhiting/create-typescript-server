# Registers two Windows scheduled tasks that keep the read-only forward-test recorders running:
#   PredictionMarketRewardBookRecorder     src/lip/recorder.ts         Kalshi reward-pool books (Tests L3, L3x, L5)
#   PredictionMarketGeminiRewardRecorder   src/gemrewards/recorder.ts  Gemini Predictions reward-pool books (Test G)
#   powershell -ExecutionPolicy Bypass -File scripts\register-forward-recorder-tasks.ps1 [-NoStart] [-Unregister]
# Both read public endpoints only (no orders, no key, no database). Each task starts at logon and is re-triggered
# every 5 minutes; a second instance is ignored while one is running, and each recorder's own lock file stops a
# second copy. The Kalshi recorder writes to data\lip-books\ (log: data\logs\lip-recorder-YYYY-MM-DD.log). The Gemini
# recorder writes outside the repository to -GeminiOut, stops itself below 9 GB free and at 2 GB of output.
param(
  [string]$GeminiOut = 'C:\Users\Ryanp\Projects\research-ideas-data\gemini-rewards\test-g',
  [switch]$NoStart,
  [switch]$Unregister
)
$ErrorActionPreference = 'Stop'
$research = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node).Source
$tasks = @(
  @{ Name = 'PredictionMarketRewardBookRecorder'
     Args = '--import tsx src/lip/recorder.ts --out data --log-dir data/logs --sample 1600'
     Description = 'Read-only recorder of public Kalshi order books in 1,600 reward-pool markets for forward tests L3, L3x and L5. Places no orders. Restarts every 5 minutes if not running.' },
  @{ Name = 'PredictionMarketGeminiRewardRecorder'
     Args = "--import tsx src/gemrewards/recorder.ts --out `"$GeminiOut`" --duration 0 --min-free-gb 9 --max-gb 2"
     Description = 'Read-only recorder of public Gemini Predictions reward pools, books and trades for forward test G. Places no orders. Restarts every 5 minutes if not running.' }
)
foreach ($t in $tasks) {
  if ($Unregister) {
    Unregister-ScheduledTask -TaskName $t.Name -Confirm:$false
    Write-Output "removed $($t.Name)"
    continue
  }
  $action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument "--headless `"$node`" $($t.Args)" -WorkingDirectory $research
  $logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  $repeat = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
    -Priority 4  # normal priority, as for the other recorders
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
  Register-ScheduledTask -TaskName $t.Name -Action $action -Trigger @($logon, $repeat) -Settings $settings -Principal $principal -Description $t.Description -Force | Out-Null
  if ($NoStart) { Write-Output "registered $($t.Name) (not started)" }
  else { Start-ScheduledTask -TaskName $t.Name; Write-Output "registered and started $($t.Name)" }
}
