param([int]$Runs = 3, [string]$Exe = "$PSScriptRoot\app\LexPen.exe")
$log = "$PSScriptRoot\data\State\stalls.log"
$env:LEXPEN_DATA = "$PSScriptRoot\data"
Set-Content "$PSScriptRoot\work\second.md" "# second"
function Wait-Line($pattern, $before) {
  $deadline = (Get-Date).AddSeconds(40)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 200
    $l = Get-Content $log | Select-Object -Skip $before | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if ($l) { return $l }
  }
  "none"
}
$before = (Get-Content $log).Count
$p = Start-Process $Exe -ArgumentList "`"$PSScriptRoot\work\small.md`"" -PassThru
Write-Output (Wait-Line '  start  ' $before)
Start-Sleep -Seconds 2
for ($i = 1; $i -le $Runs; $i++) {
  $before = (Get-Content $log).Count
  $f = if ($i % 2) { "second.md" } else { "small.md" }
  $q = Start-Process $Exe -ArgumentList "`"$PSScriptRoot\work\$f`"" -PassThru
  Write-Output ("handover {0}: {1}" -f $i, (Wait-Line '  handover  ' $before))
  $null = $q.WaitForExit(5000)
  Start-Sleep -Seconds 1
}
$null = $p.CloseMainWindow()
if (-not $p.WaitForExit(15000)) { Stop-Process -Id $p.Id -Force; Write-Output "stopped by id" }
