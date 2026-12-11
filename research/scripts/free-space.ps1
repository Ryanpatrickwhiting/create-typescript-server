param([switch]$Apply)
# Removes raw downloads behind finished tests. Rule: inside each finished-test folder, delete
# subdirectories of 1 MB or more and top-level files of 1 MB or more; keep everything smaller
# (scores, summaries, logs, request inventories). Explicit keeps are listed below.
$root = 'C:\Users\Ryanp\Projects\research-ideas-data'
$finished = @('codex-venues','congress-codex','congress-gemini','gemini-venues','codex','maker-scale',
  'weather-forecast','kalshi-perps-exec','promos-gemini','nowcast-lag','sports-maker',
  'liquidity-rewards','liquidity-rewards-rep','liquidity-rewards-r3','liquidity-rewards-r4',
  'esports-fav','parlay-test','parlay','informed-flow','weather-lag','gemini','futures-angles',
  'game-lag','rule-reading')
$keep = @(
  'rule-reading\retained.jsonl','rule-reading\review-retained.jsonl','rule-reading\refreshed.jsonl',
  'rule-reading\terms-text','kalshi-perps-exec\samples',
  'rule-reading\requests.jsonl','liquidity-rewards\snapshot.json'
)
$limit = 1MB
$targets = @()
foreach ($n in $finished) {
  $d = Join-Path $root $n
  if (-not (Test-Path -LiteralPath $d)) { continue }
  foreach ($e in Get-ChildItem -LiteralPath $d -Force) {
    $rel = $e.FullName.Substring($root.Length + 1)
    if ($keep -contains $rel) { continue }
    if ($e.PSIsContainer) {
      $m = Get-ChildItem -LiteralPath $e.FullName -Recurse -File -Force | Measure-Object -Property Length -Sum
      $size = [double]$m.Sum; $count = $m.Count
    } else { $size = [double]$e.Length; $count = 1 }
    if ($size -ge $limit) {
      $targets += [pscustomobject]@{ Rel = $rel; Path = $e.FullName; Dir = $e.PSIsContainer; MB = [math]::Round($size / 1MB, 1); Files = $count }
    }
  }
}
$total = ($targets | Measure-Object -Property MB -Sum).Sum
$files = ($targets | Measure-Object -Property Files -Sum).Sum
$targets | Sort-Object MB -Descending | ForEach-Object { '{0,8:N1} MB {1,6} files  {2}{3}' -f $_.MB, $_.Files, $_.Rel, $(if ($_.Dir) { '\' } else { '' }) }
"TOTAL {0:N1} MB in {1} files, {2} entries" -f $total, $files, $targets.Count
if (-not $Apply) { 'dry run: nothing deleted'; return }
$before = (Get-PSDrive C).Free
$log = Join-Path $root 'deleted-2026-12-11.txt'
$lines = @("Raw downloads removed on $(Get-Date -Format 'yyyy-MM-dd HH:mm') to free disk space (finished tests only).",
  'Rule: subdirectories and top-level files of 1 MB or more; smaller result files were kept.', '')
$failed = 0
foreach ($t in $targets) {
  if (-not $t.Path.StartsWith($root + '\')) { throw "refusing path outside data root: $($t.Path)" }
  try {
    Remove-Item -LiteralPath $t.Path -Recurse -Force -Confirm:$false -ErrorAction Stop
    $lines += ('{0,8:N1} MB {1,6} files  {2}' -f $t.MB, $t.Files, $t.Rel)
  } catch { $failed++; $lines += ('FAILED  {0}: {1}' -f $t.Rel, $_.Exception.Message); "FAILED $($t.Rel): $($_.Exception.Message)" }
}
$lines += ''
$lines += ('Total listed: {0:N1} MB in {1} files' -f $total, $files)
Set-Content -LiteralPath $log -Value $lines -Encoding utf8
"deleted {0} entries, {1} failed; free before {2:N2} GB, after {3:N2} GB" -f ($targets.Count - $failed), $failed, ($before / 1GB), ((Get-PSDrive C).Free / 1GB)
