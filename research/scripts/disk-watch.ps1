# Logs free space on C: and, when it falls quickly, which processes wrote the most in that interval.
# Read-only: it touches nothing but its own log. Run as an ordinary process; it stops at reboot.
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\disk-watch.ps1 -Log data\logs\disk-watch.log
param([string]$Log = "data\logs\disk-watch.log", [int]$Seconds = 30, [double]$DropGb = 0.5)
function Read-Writes {
  $m = @{}
  foreach ($p in Get-CimInstance Win32_Process -Property ProcessId, Name, WriteTransferCount) {
    $m["$($p.ProcessId)|$($p.Name)"] = [double]$p.WriteTransferCount
  }
  $m
}
function Write-Line([string]$text) {
  Add-Content -LiteralPath $Log -Value ("{0} {1}" -f (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"), $text) -Encoding utf8
}
$prevFree = (Get-PSDrive C).Free
$prevWrites = Read-Writes
$tick = 0
Write-Line ("start free {0:N2} GB" -f ($prevFree / 1e9))
while ($true) {
  Start-Sleep -Seconds $Seconds
  $free = (Get-PSDrive C).Free
  $writes = Read-Writes
  $delta = ($free - $prevFree) / 1e9
  if ($delta -le -$DropGb -or $delta -ge $DropGb) {
    $top = foreach ($k in $writes.Keys) {
      $before = if ($prevWrites.ContainsKey($k)) { $prevWrites[$k] } else { 0 }
      [pscustomobject]@{ Key = $k; Gb = ($writes[$k] - $before) / 1e9 }
    }
    $names = ($top | Sort-Object Gb -Descending | Select-Object -First 6 | ForEach-Object { "{0}={1:N2}" -f $_.Key, $_.Gb }) -join " "
    Write-Line ("change {0:N2} GB in {1}s, free {2:N2} GB; wrote (GB): {3}" -f $delta, $Seconds, ($free / 1e9), $names)
  } elseif ($tick % 10 -eq 0) {
    Write-Line ("free {0:N2} GB" -f ($free / 1e9))
  }
  $prevFree = $free; $prevWrites = $writes; $tick++
}
